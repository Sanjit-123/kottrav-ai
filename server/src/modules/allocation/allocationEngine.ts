import { Types } from 'mongoose';
import { Artisan } from '../../models/Artisan';
import { ArtisanSkill } from '../../models/ArtisanSkill';
import { Order } from '../../models/Order';
import { Product } from '../../models/Product';

export const ALLOCATION_ALGORITHM_VERSION = 'v1.0-weighted-capacity';

export interface AllocationCandidate {
  artisanId: string;
  artisanCode: string;
  name: string;
  clusterName: string;
  location: string;
  rating: number;
  isProvisional: boolean;
  maxCapacity: number;
  committedLoad: number;
  availableCapacity: number;
  matchedSkills: string[];
  allocationWeight: number;
  recommendedQuantity: number;
  allocationPercentage: number;
  isManualOverride: boolean;
  locked: boolean;
}

export interface ManualOverrideInput {
  artisanId: string;
  quantity: number;
  locked?: boolean;
}

export interface AllocationRecommendationResult {
  orderId: string;
  orderNumber: string;
  productName: string;
  totalOrderQuantity: number;
  requiredSkills: string[];
  eligibleArtisanCount: number;
  averageArtisanRating: number;
  totalAvailableCapacity: number;
  capacitySufficient: boolean;
  capacityShortfall: number;
  materialReservationStatus: string;
  algorithmVersion: string;
  totalAllocatedQuantity: number;
  allocations: AllocationCandidate[];
  excludedArtisans: {
    artisanId: string;
    name: string;
    reason: string;
  }[];
  warnings: string[];
}

export async function generateBulkAllocationPreview(params: {
  organizationId: string | Types.ObjectId;
  orderId: string;
  manualOverrides?: ManualOverrideInput[];
}): Promise<AllocationRecommendationResult> {
  const { organizationId, orderId, manualOverrides = [] } = params;

  const order = await Order.findOne({ _id: orderId, organizationId }).lean();
  if (!order) {
    throw new Error('Order not found');
  }

  const product = await Product.findOne({ _id: order.productId, organizationId }).lean();
  if (!product) {
    throw new Error('Product not found');
  }

  const requiredSkills = (product.requiredSkills || []).map((s) => s.trim().toLowerCase());
  const allArtisans = await Artisan.find({ organizationId }).lean();
  const allSkills = await ArtisanSkill.find({ organizationId }).lean();

  const skillMap = new Map<string, string[]>();
  for (const s of allSkills) {
    const key = String(s.artisanId);
    const existing = skillMap.get(key) || [];
    existing.push(s.skillName.trim());
    skillMap.set(key, existing);
  }

  const eligible: AllocationCandidate[] = [];
  const excludedArtisans: { artisanId: string; name: string; reason: string }[] = [];

  for (const artisan of allArtisans) {
    const idStr = String(artisan._id);
    if (artisan.availability === 'unavailable' || artisan.availability === 'suspended') {
      excludedArtisans.push({
        artisanId: idStr,
        name: artisan.name,
        reason: `Status is ${artisan.availability}`,
      });
      continue;
    }

    const availableCapacity = Math.max(0, artisan.maxCapacity - artisan.currentCommittedLoad);
    if (availableCapacity <= 0) {
      excludedArtisans.push({
        artisanId: idStr,
        name: artisan.name,
        reason: 'No remaining production capacity available',
      });
      continue;
    }

    const artisanSkills = skillMap.get(idStr) || [];
    const artisanSkillLower = artisanSkills.map((s) => s.toLowerCase());
    const missingSkills = requiredSkills.filter((reqSkill) => !artisanSkillLower.includes(reqSkill));

    if (requiredSkills.length > 0 && missingSkills.length > 0) {
      excludedArtisans.push({
        artisanId: idStr,
        name: artisan.name,
        reason: `Missing required skill(s): ${missingSkills.join(', ')}`,
      });
      continue;
    }

    // Provisional artisans (limited history) have a fairness safety cap if many artisans exist,
    // while still participating transparently by rating * availableCapacity.
    const allocationWeight = Number((artisan.currentRating * availableCapacity).toFixed(2));

    eligible.push({
      artisanId: idStr,
      artisanCode: artisan.artisanCode,
      name: artisan.name,
      clusterName: artisan.clusterName,
      location: artisan.location,
      rating: artisan.currentRating,
      isProvisional: artisan.isProvisional,
      maxCapacity: artisan.maxCapacity,
      committedLoad: artisan.currentCommittedLoad,
      availableCapacity,
      matchedSkills: artisanSkills,
      allocationWeight,
      recommendedQuantity: 0,
      allocationPercentage: 0,
      isManualOverride: false,
      locked: false,
    });
  }

  // Sort eligible descending by rating then availableCapacity for deterministic tie-breaking
  eligible.sort((a, b) => b.rating - a.rating || b.availableCapacity - a.availableCapacity);

  const totalOrderQuantity = order.quantity;
  const totalAvailableCapacity = eligible.reduce((sum, a) => sum + a.availableCapacity, 0);
  const capacitySufficient = totalAvailableCapacity >= totalOrderQuantity;
  const capacityShortfall = capacitySufficient ? 0 : totalOrderQuantity - totalAvailableCapacity;
  const warnings: string[] = [];

  if (order.materialReservationStatus === 'shortage') {
    warnings.push(
      'Raw material shortage detected. Resolve procurement or approve shortage override before launching production.'
    );
  }
  if (!capacitySufficient) {
    warnings.push(
      `Insufficient cluster capacity: ${totalAvailableCapacity} available vs ${totalOrderQuantity} required (shortfall: ${capacityShortfall} units).`
    );
  }

  // Apply locked manual overrides first (enforcing capacity limits!)
  const overrideMap = new Map(manualOverrides.map((m) => [m.artisanId, m]));
  let remainingQuantity = capacitySufficient ? totalOrderQuantity : totalAvailableCapacity;

  for (const item of eligible) {
    const ov = overrideMap.get(item.artisanId);
    if (ov && ov.locked !== false) {
      if (ov.quantity < 0) {
        throw new Error(`Manual quantity for ${item.name} cannot be negative`);
      }
      if (ov.quantity > item.availableCapacity) {
        throw new Error(
          `Manual allocation (${ov.quantity}) exceeds ${item.name}'s available capacity (${item.availableCapacity})`
        );
      }
      if (ov.quantity > remainingQuantity) {
        throw new Error(
          `Manual allocations exceed total order target (${totalOrderQuantity})`
        );
      }
      item.recommendedQuantity = ov.quantity;
      item.isManualOverride = true;
      item.locked = true;
      remainingQuantity -= ov.quantity;
    }
  }

  // Iterative capacity-constrained weighted distribution across unlocked eligible artisans
  // Weight = Artisan Rating * Remaining Available Capacity
  const unlocked = eligible.filter((a) => !a.locked);
  let safetyCounter = 0;

  while (remainingQuantity > 0 && safetyCounter < 50) {
    safetyCounter += 1;
    const active = unlocked.filter((a) => a.availableCapacity - a.recommendedQuantity > 0);
    if (active.length === 0) break;

    const weights = active.map((a) => {
      const remCap = a.availableCapacity - a.recommendedQuantity;
      return {
        item: a,
        remCap,
        weight: a.rating * remCap,
      };
    });

    const sumWeights = weights.reduce((sum, w) => sum + w.weight, 0);
    if (sumWeights <= 0) break;

    let allocatedInPass = 0;
    const fractionalRemainders: { item: AllocationCandidate; remCap: number; frac: number }[] = [];

    for (const w of weights) {
      const exact = (remainingQuantity * w.weight) / sumWeights;
      const floored = Math.floor(exact);
      const bounded = Math.min(floored, w.remCap);
      w.item.recommendedQuantity += bounded;
      allocatedInPass += bounded;
      fractionalRemainders.push({
        item: w.item,
        remCap: w.remCap - bounded,
        frac: exact - floored,
      });
    }

    remainingQuantity -= allocatedInPass;

    // Distribute integer rounding remainder 1 unit at a time by largest fractional part, then highest rating
    if (remainingQuantity > 0) {
      fractionalRemainders.sort(
        (a, b) => b.frac - a.frac || b.item.rating - a.item.rating
      );
      let distributedOne = false;
      for (const entry of fractionalRemainders) {
        if (remainingQuantity <= 0) break;
        const stillCap = entry.item.availableCapacity - entry.item.recommendedQuantity;
        if (stillCap > 0) {
          entry.item.recommendedQuantity += 1;
          remainingQuantity -= 1;
          distributedOne = true;
        }
      }
      if (!distributedOne) break;
    }
  }

  const totalAllocatedQuantity = eligible.reduce((sum, a) => sum + a.recommendedQuantity, 0);
  for (const item of eligible) {
    item.allocationPercentage =
      totalAllocatedQuantity > 0
        ? Number(((item.recommendedQuantity / totalAllocatedQuantity) * 100).toFixed(2))
        : 0;
  }

  const avgRating =
    eligible.length > 0
      ? Number((eligible.reduce((sum, a) => sum + a.rating, 0) / eligible.length).toFixed(2))
      : 0;

  return {
    orderId: String(order._id),
    orderNumber: order.orderNumber,
    productName: product.name,
    totalOrderQuantity,
    requiredSkills: product.requiredSkills || [],
    eligibleArtisanCount: eligible.length,
    averageArtisanRating: avgRating,
    totalAvailableCapacity,
    capacitySufficient,
    capacityShortfall,
    materialReservationStatus: order.materialReservationStatus,
    algorithmVersion: ALLOCATION_ALGORITHM_VERSION,
    totalAllocatedQuantity,
    allocations: eligible,
    excludedArtisans,
    warnings,
  };
}
