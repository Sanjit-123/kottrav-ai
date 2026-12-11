import { ClientSession, Types } from 'mongoose';
import { Artisan, IRatingComponents } from '../../models/Artisan';
import { ArtisanRatingHistory } from '../../models/ArtisanRatingHistory';
import { ProductionBatch } from '../../models/ProductionBatch';
import { QualityInspection } from '../../models/QualityInspection';
import { recordAuditLog } from '../../utils/audit';
import { createNotification } from '../../utils/notify';

export function clampScore(val: number): number {
  return Math.max(0, Math.min(100, Math.round(val * 100) / 100));
}

export function computeWeightedRating(components: IRatingComponents): number {
  const score =
    components.quality * 0.3 +
    components.delivery * 0.25 +
    components.efficiency * 0.2 +
    components.completion * 0.15 +
    components.feedback * 0.1;
  return clampScore(score);
}

/**
 * Recalculates an artisan's rating strictly from verified production batches and
 * finalized quality inspections. Excludes delays caused by material_shortage or customer_change.
 */
export async function recalculateArtisanRating(params: {
  organizationId: Types.ObjectId | string;
  artisanId: Types.ObjectId | string;
  triggerBatchId?: Types.ObjectId | string;
  actorId: Types.ObjectId | string;
  actorName: string;
  actorRole: string;
  reason?: string;
  session?: ClientSession | null;
}): Promise<{ previousRating: number; overallRating: number; components: IRatingComponents }> {
  const { organizationId, artisanId, triggerBatchId, actorId, actorName, actorRole, reason, session } = params;

  const artisanQuery = Artisan.findOne({ _id: artisanId, organizationId });
  if (session) artisanQuery.session(session);
  const artisan = await artisanQuery;
  if (!artisan) {
    throw new Error('Artisan not found for rating recalculation');
  }

  const batchesQuery = ProductionBatch.find({
    organizationId,
    artisanId,
    status: { $in: ['verified', 'quality_checked', 'completed'] },
  }).sort({ createdAt: -1 });
  if (session) batchesQuery.session(session);
  const verifiedBatches = await batchesQuery.lean();

  const inspQuery = QualityInspection.find({
    organizationId,
    artisanId,
  }).sort({ createdAt: -1 });
  if (session) inspQuery.session(session);
  const inspections = await inspQuery.lean();

  if (verifiedBatches.length === 0 && inspections.length === 0) {
    return {
      previousRating: artisan.currentRating,
      overallRating: artisan.currentRating,
      components: artisan.ratingComponents,
    };
  }

  // 1. Product Quality (30%): verified approved / inspected
  let totalInspected = 0;
  let totalApproved = 0;
  let totalFeedback = 0;
  for (const insp of inspections) {
    totalInspected += insp.inspectedQuantity;
    totalApproved += insp.approvedQuantity;
    totalFeedback += insp.supervisorFeedbackScore ?? 85;
  }
  const qualityScore =
    totalInspected > 0 ? clampScore((totalApproved / totalInspected) * 100) : artisan.ratingComponents.quality;

  // 2. On-Time Delivery (25%): excludes delays caused by material_shortage or customer_change
  let eligibleDeliveryBatches = 0;
  let onTimeBatches = 0;
  let totalAllocated = 0;
  let totalVerified = 0;

  for (const batch of verifiedBatches) {
    totalAllocated += batch.allocatedQuantity;
    totalVerified += batch.verifiedQuantity || batch.completedQuantity;

    const excusedDelay =
      batch.delayReason === 'material_shortage' || batch.delayReason === 'customer_change';
    if (!excusedDelay) {
      eligibleDeliveryBatches += 1;
      const actual = batch.actualCompletionDate || batch.verifiedAt || batch.updatedAt;
      if (actual && new Date(actual).getTime() <= new Date(batch.expectedCompletionDate).getTime()) {
        onTimeBatches += 1;
      }
    }
  }

  const deliveryScore =
    eligibleDeliveryBatches > 0
      ? clampScore((onTimeBatches / eligibleDeliveryBatches) * 100)
      : artisan.ratingComponents.delivery;

  // 3. Production Efficiency (20%): verified output vs allocated target, plus recent weighting
  const efficiencyRatio = totalAllocated > 0 ? (totalVerified / totalAllocated) * 100 : 85;
  const recentBatches = verifiedBatches.slice(0, 3);
  const recentEfficiency =
    recentBatches.length > 0
      ? recentBatches.reduce((sum, b) => {
          const ratio = b.allocatedQuantity > 0 ? (b.verifiedQuantity || b.completedQuantity) / b.allocatedQuantity : 1;
          return sum + Math.min(100, ratio * 100);
        }, 0) / recentBatches.length
      : efficiencyRatio;
  const efficiencyScore = clampScore(efficiencyRatio * 0.6 + recentEfficiency * 0.4);

  // 4. Order Completion Rate (15%): batches completed cleanly without rejection failure
  const completedCount = verifiedBatches.filter(
    (b) => b.qualityStatus !== 'failed' && b.verifiedQuantity > 0
  ).length;
  const completionScore =
    verifiedBatches.length > 0
      ? clampScore((completedCount / verifiedBatches.length) * 100)
      : artisan.ratingComponents.completion;

  // 5. Customer / Supervisor Feedback (10%)
  const feedbackScore =
    inspections.length > 0
      ? clampScore(totalFeedback / inspections.length)
      : artisan.ratingComponents.feedback;

  const components: IRatingComponents = {
    quality: qualityScore,
    delivery: deliveryScore,
    efficiency: efficiencyScore,
    completion: completionScore,
    feedback: feedbackScore,
  };

  const previousRating = artisan.currentRating;
  const overallRating = computeWeightedRating(components);

  artisan.ratingComponents = components;
  artisan.currentRating = overallRating;
  artisan.completedOrdersCount = completedCount;
  artisan.totalApprovedUnits = totalApproved;
  artisan.totalRejectedUnits = Math.max(0, totalInspected - totalApproved);
  artisan.onTimeDeliveriesCount = onTimeBatches;
  artisan.totalDeliveriesCount = eligibleDeliveryBatches;
  artisan.isProvisional = verifiedBatches.length < 3;

  await artisan.save(session ? { session } : undefined);

  const historyDoc = {
    organizationId,
    artisanId,
    batchId: triggerBatchId || null,
    previousRating,
    overallRating,
    components,
    reason: reason || 'Recalculated from verified production and quality inspection',
    isManualAdjustment: false,
    adjustedBy: null,
    disputeStatus: 'none' as const,
  };

  if (session) {
    await ArtisanRatingHistory.create([historyDoc], { session });
  } else {
    await ArtisanRatingHistory.create(historyDoc);
  }

  await recordAuditLog({
    organizationId,
    actorId,
    actorName,
    actorRole,
    action: 'RATING_RECALCULATED',
    entityType: 'Artisan',
    entityId: String(artisanId),
    summary: `Artisan ${artisan.name} rating updated from ${previousRating} to ${overallRating}`,
    previousState: { currentRating: previousRating },
    newState: { currentRating: overallRating, components },
    session,
  });

  await createNotification({
    organizationId,
    userId: artisan.userId,
    targetRoles: ['owner', 'artisan'],
    type: 'rating',
    title: 'Artisan Rating Updated',
    message: `${artisan.name}'s performance rating updated to ${overallRating}/100.`,
    link: `/artisans/${artisan._id}`,
    session,
  });

  return { previousRating, overallRating, components };
}
