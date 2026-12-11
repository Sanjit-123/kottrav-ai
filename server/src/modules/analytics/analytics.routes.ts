import { Router } from 'express';
import { Order } from '../../models/Order';
import { ProductionBatch } from '../../models/ProductionBatch';
import { Artisan } from '../../models/Artisan';
import { RawMaterial } from '../../models/RawMaterial';
import { PurchaseOrder } from '../../models/PurchaseOrder';
import { Payment } from '../../models/Payment';
import { QualityInspection } from '../../models/QualityInspection';
import { InventoryTransaction } from '../../models/InventoryTransaction';
import { AuditLog } from '../../models/AuditLog';
import { authenticate, requireRole, requireTenant } from '../../middleware/auth';
import { z } from 'zod';
import { recordAuditLog } from '../../utils/audit';
import { createNotification } from '../../utils/notify';
import {
  ClusterFilterParams,
  getClusterWorkforceAnalytics,
  getOwnerBusinessAnalytics,
} from './centralAnalyticsEngine';

const router = Router();

// Main Dashboard: 100% database-driven KPIs, analytics, alerts, AI insights & recent activities (Owner & Super Admin only)
router.get('/dashboard', authenticate, requireTenant, requireRole('owner', 'super_admin'), async (req, res, next) => {
  try {
    const orgId = req.user!.organizationId!;
    const [orders, batches, artisans, materials, purchaseOrders, payments, recentLogs] =
      await Promise.all([
        Order.find({ organizationId: orgId }).populate('customerId', 'name').sort({ createdAt: -1 }).lean(),
        ProductionBatch.find({ organizationId: orgId }).populate('artisanId', 'name').lean(),
        Artisan.find({ organizationId: orgId }).sort({ currentRating: -1 }).lean(),
        RawMaterial.find({ organizationId: orgId }).lean(),
        PurchaseOrder.find({ organizationId: orgId, status: { $nin: ['delivered', 'cancelled'] } }).lean(),
        Payment.find({ organizationId: orgId }).lean(),
        AuditLog.find({ organizationId: orgId }).sort({ createdAt: -1 }).limit(12).lean(),
      ]);

    const nonCancelledOrders = orders.filter((o) => o.status !== 'cancelled');
    const activeOrders = orders.filter((o) =>
      ['confirmed', 'awaiting_materials', 'in_production', 'quality_check', 'ready_for_dispatch', 'partially_delivered'].includes(o.status)
    );
    const pendingOrders = orders.filter((o) => ['draft', 'awaiting_materials'].includes(o.status));
    const completedOrders = orders.filter((o) => o.status === 'completed');

    const totalRevenue = nonCancelledOrders.reduce((s, o) => s + o.totalAmount, 0);
    const paidCustomer = payments
      .filter((p) => p.direction === 'customer_inbound' && p.status === 'paid')
      .reduce((s, p) => s + p.amount, 0);
    const pendingArtisanPay = payments
      .filter((p) => p.direction === 'artisan_outbound' && ['pending', 'approved'].includes(p.status))
      .reduce((s, p) => s + p.amount, 0);

    // Order Analytics
    const individualCount = orders.filter((o) => o.orderType === 'individual').length;
    const bulkCount = orders.filter((o) => o.orderType === 'bulk').length;
    const statusMap = new Map<string, number>();
    const monthMap = new Map<string, { month: string; individual: number; bulk: number; revenue: number }>();

    for (const o of orders) {
      statusMap.set(o.status, (statusMap.get(o.status) || 0) + 1);
      const d = new Date(o.createdAt);
      const mKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const label = d.toLocaleString('en-US', { month: 'short' });
      const entry = monthMap.get(mKey) || { month: label, individual: 0, bulk: 0, revenue: 0 };
      if (o.orderType === 'bulk') entry.bulk += 1;
      else entry.individual += 1;
      if (o.status !== 'cancelled') entry.revenue += o.totalAmount;
      monthMap.set(mKey, entry);
    }

    // Production Analytics
    const now = Date.now();
    const activeBatches = batches.filter((b) =>
      ['pending', 'in_progress', 'pending_verification', 'rework_required'].includes(b.status)
    );
    const delayedBatches = batches.filter(
      (b) =>
        !['verified', 'quality_checked', 'completed'].includes(b.status) &&
        new Date(b.expectedCompletionDate).getTime() < now
    );
    const totalAllocUnits = batches.reduce((s, b) => s + b.allocatedQuantity, 0);
    const totalDoneUnits = batches.reduce((s, b) => s + (b.verifiedQuantity || b.completedQuantity), 0);
    const productionCompletionPct =
      totalAllocUnits > 0 ? Math.round((totalDoneUnits / totalAllocUnits) * 100) : 0;

    const upcomingDeadlines = orders
      .filter((o) => !['completed', 'cancelled'].includes(o.status))
      .sort((a, b) => new Date(a.deliveryDeadline).getTime() - new Date(b.deliveryDeadline).getTime())
      .slice(0, 5)
      .map((o) => ({
        id: String(o._id),
        orderNumber: o.orderNumber,
        customerName: (o.customerId as unknown as { name?: string })?.name || 'Customer',
        deadline: o.deliveryDeadline,
        status: o.status,
        progressPct: o.quantity > 0 ? Math.round((o.producedQuantity / o.quantity) * 100) : 0,
      }));

    // Inventory Alerts
    const lowStockMaterials = materials.filter(
      (m) => m.availableQuantity > 0 && m.availableQuantity <= m.minimumStockLevel
    );
    const outOfStockMaterials = materials.filter((m) => m.availableQuantity <= 0);

    // Artisan Overview
    const availableArtisans = artisans.filter((a) => a.availability === 'available').length;
    const activeArtisans = artisans.filter(
      (a) => a.availability === 'available' || a.availability === 'busy'
    ).length;
    const avgRating =
      artisans.length > 0
        ? Number((artisans.reduce((s, a) => s + a.currentRating, 0) / artisans.length).toFixed(1))
        : 0;

    // AI Insights (derived directly from live records)
    const aiInsights: { category: string; severity: 'info' | 'warning' | 'danger'; message: string; link: string }[] = [];
    if (outOfStockMaterials.length > 0 || lowStockMaterials.length > 0) {
      aiInsights.push({
        category: 'Inventory Shortage Prediction',
        severity: outOfStockMaterials.length > 0 ? 'danger' : 'warning',
        message: `${outOfStockMaterials.length} out-of-stock and ${lowStockMaterials.length} low-stock materials detected. Create procurement requests to avoid batch stalls.`,
        link: '/inventory/procurement',
      });
    }
    if (delayedBatches.length > 0) {
      aiInsights.push({
        category: 'Production Delay Risk',
        severity: 'danger',
        message: `${delayedBatches.length} production batch(es) have crossed expected completion dates. Review supervisor tracking or reallocate.`,
        link: '/production/tracking',
      });
    }
    const unallocatedConfirmed = orders.filter(
      (o) => o.orderType === 'bulk' && o.status === 'confirmed'
    );
    if (unallocatedConfirmed.length > 0) {
      aiInsights.push({
        category: 'Production Optimization',
        severity: 'info',
        message: `${unallocatedConfirmed.length} confirmed bulk order(s) ready for Rating-Based Artisan Allocation.`,
        link: '/production/allocation',
      });
    }
    if (aiInsights.length === 0) {
      aiInsights.push({
        category: 'Operations Healthy',
        severity: 'info',
        message: 'All active batches and material reservations are tracking within schedule.',
        link: '/ai-intelligence',
      });
    }

    res.json({
      kpis: {
        totalOrders: orders.length,
        activeOrders: activeOrders.length,
        pendingOrders: pendingOrders.length,
        completedOrders: completedOrders.length,
        activeProductionBatches: activeBatches.length,
        registeredArtisans: artisans.length,
        totalRevenue,
        pendingPayments: Math.max(0, totalRevenue - paidCustomer) + pendingArtisanPay,
      },
      orderAnalytics: {
        individualVsBulk: [
          { name: 'Individual Orders', value: individualCount },
          { name: 'Bulk Orders', value: bulkCount },
        ],
        statusDistribution: Array.from(statusMap.entries()).map(([status, count]) => ({
          status,
          count,
        })),
        monthlyTrends: Array.from(monthMap.entries())
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([, v]) => v),
      },
      productionAnalytics: {
        completionPercentage: productionCompletionPct,
        activeBatches: activeBatches.length,
        delayedBatches: delayedBatches.length,
        upcomingDeadlines,
      },
      inventoryAlerts: {
        lowStockCount: lowStockMaterials.length,
        outOfStockCount: outOfStockMaterials.length,
        pendingProcurementCount: purchaseOrders.length,
        lowMaterials: [...outOfStockMaterials, ...lowStockMaterials].slice(0, 6),
      },
      artisanOverview: {
        totalArtisans: artisans.length,
        availableArtisans,
        activeArtisans,
        averageRating: avgRating,
        topPerformers: artisans.slice(0, 5),
      },
      aiInsights,
      recentActivities: recentLogs,
    });
  } catch (err) {
    next(err);
  }
});

// Full Analytics & Reports endpoint
router.get('/reports', authenticate, requireTenant, requireRole('owner', 'manager', 'supervisor', 'super_admin'), async (req, res, next) => {
  try {
    const orgId = req.user!.organizationId!;
    const [orders, batches, artisans, materials, transactions, payments, inspections] =
      await Promise.all([
        Order.find({ organizationId: orgId }).populate('customerId', 'name type').lean(),
        ProductionBatch.find({ organizationId: orgId }).lean(),
        Artisan.find({ organizationId: orgId }).sort({ currentRating: -1 }).lean(),
        RawMaterial.find({ organizationId: orgId }).lean(),
        InventoryTransaction.find({ organizationId: orgId }).lean(),
        Payment.find({ organizationId: orgId }).lean(),
        QualityInspection.find({ organizationId: orgId }).lean(),
      ]);

    const totalOrders = orders.length;
    const completedOrders = orders.filter((o) => o.status === 'completed').length;
    const delayedOrders = orders.filter(
      (o) =>
        !['completed', 'cancelled'].includes(o.status) &&
        new Date(o.deliveryDeadline).getTime() < Date.now()
    ).length;

    const totalProduced = batches.reduce((s, b) => s + (b.verifiedQuantity || b.completedQuantity), 0);
    const totalAllocated = batches.reduce((s, b) => s + b.allocatedQuantity, 0);
    const totalCapacity = artisans.reduce((s, a) => s + a.maxCapacity, 0);
    const committedCapacity = artisans.reduce((s, a) => s + a.currentCommittedLoad, 0);

    const totalRevenue = orders
      .filter((o) => o.status !== 'cancelled')
      .reduce((s, o) => s + o.totalAmount, 0);
    const totalWages = payments
      .filter((p) => p.direction === 'artisan_outbound' && p.status !== 'cancelled')
      .reduce((s, p) => s + p.amount, 0);
    const totalProcurement = payments
      .filter((p) => p.direction === 'expense' && p.paymentType === 'procurement')
      .reduce((s, p) => s + p.amount, 0);
    const otherExpenses = payments
      .filter((p) => p.direction === 'expense' && p.paymentType === 'operational')
      .reduce((s, p) => s + p.amount, 0);

    const consumedMap = new Map<string, number>();
    for (const t of transactions) {
      if (t.type === 'consume') {
        const k = String(t.rawMaterialId);
        consumedMap.set(k, (consumedMap.get(k) || 0) + t.quantity);
      }
    }

    res.json({
      orders: {
        totalOrders,
        individualOrders: orders.filter((o) => o.orderType === 'individual').length,
        bulkOrders: orders.filter((o) => o.orderType === 'bulk').length,
        completionRate: totalOrders > 0 ? Number(((completedOrders / totalOrders) * 100).toFixed(1)) : 0,
        delayedOrders,
      },
      production: {
        totalVolumeAllocated: totalAllocated,
        totalVolumeProduced: totalProduced,
        batchCompletionRate:
          totalAllocated > 0 ? Number(((totalProduced / totalAllocated) * 100).toFixed(1)) : 0,
        capacityUtilization:
          totalCapacity > 0 ? Number(((committedCapacity / totalCapacity) * 100).toFixed(1)) : 0,
        qualityAcceptanceRate:
          inspections.length > 0
            ? Number(
                (
                  inspections.reduce((s, i) => s + i.acceptanceRate, 0) / inspections.length
                ).toFixed(1)
              )
            : 100,
      },
      artisans: artisans.map((a) => ({
        id: String(a._id),
        artisanCode: a.artisanCode,
        name: a.name,
        clusterName: a.clusterName,
        currentRating: a.currentRating,
        qualityScore: a.ratingComponents.quality,
        deliveryScore: a.ratingComponents.delivery,
        efficiencyScore: a.ratingComponents.efficiency,
        approvedUnits: a.totalApprovedUnits,
        rejectedUnits: a.totalRejectedUnits,
        utilizationPct:
          a.maxCapacity > 0 ? Number(((a.currentCommittedLoad / a.maxCapacity) * 100).toFixed(1)) : 0,
      })),
      inventory: materials.map((m) => ({
        materialCode: m.materialCode,
        name: m.name,
        unit: m.unit,
        availableQuantity: m.availableQuantity,
        reservedQuantity: m.reservedQuantity,
        consumedQuantity: consumedMap.get(String(m._id)) || 0,
        stockValue: m.availableQuantity * m.unitPurchasePrice,
      })),
      financial: {
        revenue: totalRevenue,
        expenses: totalWages + totalProcurement + otherExpenses,
        artisanWages: totalWages,
        procurementExpenses: totalProcurement,
        operationalExpenses: otherExpenses,
        grossContribution: totalRevenue - (totalWages + totalProcurement + otherExpenses),
        pendingCustomerCollections: Math.max(
          0,
          totalRevenue -
            payments
              .filter((p) => p.direction === 'customer_inbound' && p.status === 'paid')
              .reduce((s, p) => s + p.amount, 0)
        ),
      },
    });
  } catch (err) {
    next(err);
  }
});

// CSV Export for Orders, Artisans, Inventory, or Financials
router.get('/export/:dataset', authenticate, requireTenant, requireRole('owner', 'manager', 'supervisor', 'super_admin'), async (req, res, next) => {
  try {
    const orgId = req.user!.organizationId!;
    const dataset = req.params.dataset;
    let csv = '';

    if (dataset === 'orders') {
      const rows = await Order.find({ organizationId: orgId })
        .populate('customerId', 'name')
        .populate('productId', 'name')
        .lean();
      csv = 'OrderNumber,Type,Customer,Product,Quantity,TotalAmount,Status,Produced,Approved,Dispatched,Deadline\n';
      csv += rows
        .map((r) => {
          const c = (r.customerId as unknown as { name?: string })?.name || '';
          const p = (r.productId as unknown as { name?: string })?.name || '';
          return `"${r.orderNumber}","${r.orderType}","${c}","${p}",${r.quantity},${r.totalAmount},"${r.status}",${r.producedQuantity},${r.approvedQuantity},${r.dispatchedQuantity},"${new Date(r.deliveryDeadline).toISOString().slice(0, 10)}"`;
        })
        .join('\n');
    } else if (dataset === 'artisans') {
      const rows = await Artisan.find({ organizationId: orgId }).sort({ currentRating: -1 }).lean();
      csv = 'ArtisanCode,Name,Cluster,Location,Rating,MaxCapacity,CommittedLoad,ApprovedUnits,RejectedUnits,Availability\n';
      csv += rows
        .map(
          (a) =>
            `"${a.artisanCode}","${a.name}","${a.clusterName}","${a.location}",${a.currentRating},${a.maxCapacity},${a.currentCommittedLoad},${a.totalApprovedUnits},${a.totalRejectedUnits},"${a.availability}"`
        )
        .join('\n');
    } else if (dataset === 'inventory') {
      const rows = await RawMaterial.find({ organizationId: orgId }).lean();
      csv = 'MaterialCode,Name,Category,Unit,Available,Reserved,MinimumLevel,UnitPrice\n';
      csv += rows
        .map(
          (m) =>
            `"${m.materialCode}","${m.name}","${m.category}","${m.unit}",${m.availableQuantity},${m.reservedQuantity},${m.minimumStockLevel},${m.unitPurchasePrice}`
        )
        .join('\n');
    } else {
      const rows = await Payment.find({ organizationId: orgId }).lean();
      csv = 'PaymentNumber,Direction,Type,Amount,Status,Method,VerifiedUnits,Date\n';
      csv += rows
        .map(
          (p) =>
            `"${p.paymentNumber}","${p.direction}","${p.paymentType}",${p.amount},"${p.status}","${p.paymentMethod}",${p.verifiedUnits},"${new Date(p.createdAt).toISOString().slice(0, 10)}"`
        )
        .join('\n');
    }

    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename="kottrav-${dataset}.csv"`);
    res.send(csv);
  } catch (err) {
    next(err);
  }
});

// ============================================================================
// CENTRAL ANALYTICS ENGINE: OWNER BUSINESS INTELLIGENCE ENDPOINTS
// (Strictly Owner & Super Admin)
// ============================================================================

function parseDateQuery(query: Record<string, unknown>) {
  return {
    granularity: query.granularity ? String(query.granularity) : 'all',
    startDate: query.startDate ? String(query.startDate) : undefined,
    endDate: query.endDate ? String(query.endDate) : undefined,
  };
}

router.get('/owner/overview', authenticate, requireTenant, requireRole('owner', 'super_admin'), async (req, res, next) => {
  try {
    const data = await getOwnerBusinessAnalytics(req.user!.organizationId!, parseDateQuery(req.query));
    res.json(data);
  } catch (err) {
    next(err);
  }
});

router.get('/owner/sales', authenticate, requireTenant, requireRole('owner', 'super_admin'), async (req, res, next) => {
  try {
    const data = await getOwnerBusinessAnalytics(req.user!.organizationId!, parseDateQuery(req.query));
    res.json({ timePeriod: data.timePeriod, sales: data.sales });
  } catch (err) {
    next(err);
  }
});

router.get('/owner/revenue', authenticate, requireTenant, requireRole('owner', 'super_admin'), async (req, res, next) => {
  try {
    const data = await getOwnerBusinessAnalytics(req.user!.organizationId!, parseDateQuery(req.query));
    res.json({ timePeriod: data.timePeriod, finance: data.finance, customers: data.customers });
  } catch (err) {
    next(err);
  }
});

router.get('/owner/expenses', authenticate, requireTenant, requireRole('owner', 'super_admin'), async (req, res, next) => {
  try {
    const data = await getOwnerBusinessAnalytics(req.user!.organizationId!, parseDateQuery(req.query));
    res.json({ timePeriod: data.timePeriod, finance: data.finance });
  } catch (err) {
    next(err);
  }
});

router.get('/owner/products', authenticate, requireTenant, requireRole('owner', 'super_admin'), async (req, res, next) => {
  try {
    const data = await getOwnerBusinessAnalytics(req.user!.organizationId!, parseDateQuery(req.query));
    res.json({ timePeriod: data.timePeriod, products: data.products });
  } catch (err) {
    next(err);
  }
});

router.get('/owner/orders', authenticate, requireTenant, requireRole('owner', 'super_admin'), async (req, res, next) => {
  try {
    const data = await getOwnerBusinessAnalytics(req.user!.organizationId!, parseDateQuery(req.query));
    res.json({ timePeriod: data.timePeriod, operations: data.operations });
  } catch (err) {
    next(err);
  }
});

router.get('/owner/inventory', authenticate, requireTenant, requireRole('owner', 'super_admin'), async (req, res, next) => {
  try {
    const data = await getOwnerBusinessAnalytics(req.user!.organizationId!, parseDateQuery(req.query));
    res.json({ timePeriod: data.timePeriod, inventory: data.inventory });
  } catch (err) {
    next(err);
  }
});

router.get('/owner/clusters', authenticate, requireTenant, requireRole('owner', 'super_admin'), async (req, res, next) => {
  try {
    const data = await getOwnerBusinessAnalytics(req.user!.organizationId!, parseDateQuery(req.query));
    res.json({ timePeriod: data.timePeriod, clusters: data.clusters });
  } catch (err) {
    next(err);
  }
});

// ============================================================================
// CENTRAL ANALYTICS ENGINE: WORKFORCE / CLUSTER HEAD ANALYTICS ENDPOINTS
// (Strictly scoped to authorized cluster(s) in backend!)
// ============================================================================

function parseClusterFilters(query: Record<string, unknown>): ClusterFilterParams {
  return {
    cluster: query.cluster ? String(query.cluster) : undefined,
    artisanId: query.artisanId ? String(query.artisanId) : undefined,
    productId: query.productId ? String(query.productId) : undefined,
    minRating: query.minRating !== undefined && query.minRating !== '' ? Number(query.minRating) : undefined,
    maxRating: query.maxRating !== undefined && query.maxRating !== '' ? Number(query.maxRating) : undefined,
    status: query.status ? String(query.status) : undefined,
    hasPending: query.hasPending === 'true',
    hasDelayed: query.hasDelayed === 'true',
    search: query.search ? String(query.search) : undefined,
    granularity: query.granularity ? String(query.granularity) : 'all',
    startDate: query.startDate ? String(query.startDate) : undefined,
    endDate: query.endDate ? String(query.endDate) : undefined,
  };
}

const CLUSTER_ROLES = ['owner', 'manager', 'cluster_head', 'supervisor', 'super_admin'] as const;

router.get('/cluster/overview', authenticate, requireTenant, requireRole(...CLUSTER_ROLES), async (req, res, next) => {
  try {
    const data = await getClusterWorkforceAnalytics(
      req.user!.organizationId!,
      req.user!,
      parseClusterFilters(req.query)
    );
    res.json(data);
  } catch (err) {
    next(err);
  }
});

router.get('/cluster/artisans', authenticate, requireTenant, requireRole(...CLUSTER_ROLES), async (req, res, next) => {
  try {
    const data = await getClusterWorkforceAnalytics(
      req.user!.organizationId!,
      req.user!,
      parseClusterFilters(req.query)
    );
    res.json({ scope: data.scope, artisans: data.artisans });
  } catch (err) {
    next(err);
  }
});

router.get('/cluster/production', authenticate, requireTenant, requireRole(...CLUSTER_ROLES), async (req, res, next) => {
  try {
    const data = await getClusterWorkforceAnalytics(
      req.user!.organizationId!,
      req.user!,
      parseClusterFilters(req.query)
    );
    res.json({ scope: data.scope, overview: data.overview, charts: data.charts });
  } catch (err) {
    next(err);
  }
});

router.get('/cluster/pending-work', authenticate, requireTenant, requireRole(...CLUSTER_ROLES), async (req, res, next) => {
  try {
    const data = await getClusterWorkforceAnalytics(
      req.user!.organizationId!,
      req.user!,
      parseClusterFilters(req.query)
    );
    res.json({ scope: data.scope, pendingWorkMonitoring: data.pendingWorkMonitoring });
  } catch (err) {
    next(err);
  }
});

router.get('/cluster/quality', authenticate, requireTenant, requireRole(...CLUSTER_ROLES), async (req, res, next) => {
  try {
    const data = await getClusterWorkforceAnalytics(
      req.user!.organizationId!,
      req.user!,
      parseClusterFilters(req.query)
    );
    res.json({ scope: data.scope, qualityInspections: data.qualityInspections });
  } catch (err) {
    next(err);
  }
});

router.get('/cluster/ratings', authenticate, requireTenant, requireRole(...CLUSTER_ROLES), async (req, res, next) => {
  try {
    const data = await getClusterWorkforceAnalytics(
      req.user!.organizationId!,
      req.user!,
      parseClusterFilters(req.query)
    );
    res.json({ scope: data.scope, artisans: data.artisans, ratingHistory: data.ratingHistory });
  } catch (err) {
    next(err);
  }
});

router.get('/cluster/payments', authenticate, requireTenant, requireRole(...CLUSTER_ROLES), async (req, res, next) => {
  try {
    const data = await getClusterWorkforceAnalytics(
      req.user!.organizationId!,
      req.user!,
      parseClusterFilters(req.query)
    );
    res.json({ scope: data.scope, artisanPayments: data.artisanPayments });
  } catch (err) {
    next(err);
  }
});

// Cluster Head / Supervisor escalate issue or request reallocation to Organization Owner
router.post('/cluster/escalate', authenticate, requireTenant, requireRole(...CLUSTER_ROLES), async (req, res, next) => {
  try {
    const schema = z.object({
      clusterName: z.string().min(2),
      batchNumber: z.string().optional().default(''),
      issueType: z.enum(['delay_escalation', 'reallocation_request', 'quality_alert', 'material_shortage']),
      message: z.string().min(5),
    });
    const body = schema.parse(req.body);
    const orgId = req.user!.organizationId!;

    await createNotification({
      organizationId: orgId,
      targetRoles: ['owner', 'manager'],
      type: body.issueType === 'quality_alert' ? 'quality_rejection' : 'delay',
      title: `Cluster Escalation (${body.clusterName})`,
      message: `${req.user!.name} (${req.user!.role}): ${body.message}${body.batchNumber ? ` [Batch: ${body.batchNumber}]` : ''}`,
      link: '/production/tracking',
    });

    await recordAuditLog({
      organizationId: orgId,
      actorId: req.user!.id,
      actorName: req.user!.name,
      actorRole: req.user!.role,
      action: 'CLUSTER_ISSUE_ESCALATED',
      entityType: 'Cluster',
      entityId: body.clusterName,
      summary: `${body.issueType} escalated for ${body.clusterName}: ${body.message}`,
    });

    res.status(201).json({ message: 'Escalation sent to Organization Owner and logged.' });
  } catch (err) {
    next(err);
  }
});

export default router;
