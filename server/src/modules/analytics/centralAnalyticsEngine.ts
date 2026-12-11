import { Types } from 'mongoose';
import { Order } from '../../models/Order';
import { ProductionBatch } from '../../models/ProductionBatch';
import { Artisan } from '../../models/Artisan';
import { ArtisanSkill } from '../../models/ArtisanSkill';
import { ArtisanRatingHistory } from '../../models/ArtisanRatingHistory';
import { RawMaterial } from '../../models/RawMaterial';
import { PurchaseOrder } from '../../models/PurchaseOrder';
import { Payment } from '../../models/Payment';
import { Product } from '../../models/Product';
import { QualityInspection } from '../../models/QualityInspection';
import { InventoryTransaction } from '../../models/InventoryTransaction';
import { AuthUser } from '../../middleware/auth';
import { AppError } from '../../middleware/errorHandler';
import { computeWeightedRating } from '../ratings/ratingEngine';

export type TimeGranularity = 'daily' | 'weekly' | 'monthly' | 'quarterly' | 'yearly' | 'all' | 'custom';

export interface DateRangeFilter {
  granularity: TimeGranularity;
  startDate: Date | null;
  endDate: Date | null;
  prevStartDate: Date | null;
  prevEndDate: Date | null;
  label: string;
}

export function resolveDateRange(params: {
  granularity?: string;
  startDate?: string;
  endDate?: string;
}): DateRangeFilter {
  const now = new Date();
  const gran = (params.granularity || 'all') as TimeGranularity;

  if (gran === 'custom' && params.startDate && params.endDate) {
    const start = new Date(params.startDate);
    start.setHours(0, 0, 0, 0);
    const end = new Date(params.endDate);
    end.setHours(23, 59, 59, 999);
    const span = Math.max(86400000, end.getTime() - start.getTime());
    return {
      granularity: 'custom',
      startDate: start,
      endDate: end,
      prevStartDate: new Date(start.getTime() - span),
      prevEndDate: new Date(start.getTime() - 1),
      label: `${start.toISOString().slice(0, 10)} to ${end.toISOString().slice(0, 10)}`,
    };
  }

  if (gran === 'daily') {
    const start = new Date(now);
    start.setHours(0, 0, 0, 0);
    const end = new Date(now);
    end.setHours(23, 59, 59, 999);
    const prevStart = new Date(start.getTime() - 86400000);
    const prevEnd = new Date(start.getTime() - 1);
    return { granularity: 'daily', startDate: start, endDate: end, prevStartDate: prevStart, prevEndDate: prevEnd, label: 'Today' };
  }

  if (gran === 'weekly') {
    const end = new Date(now);
    end.setHours(23, 59, 59, 999);
    const start = new Date(end.getTime() - 6 * 86400000);
    start.setHours(0, 0, 0, 0);
    const prevStart = new Date(start.getTime() - 7 * 86400000);
    const prevEnd = new Date(start.getTime() - 1);
    return { granularity: 'weekly', startDate: start, endDate: end, prevStartDate: prevStart, prevEndDate: prevEnd, label: 'Last 7 Days' };
  }

  if (gran === 'monthly') {
    const start = new Date(now.getFullYear(), now.getMonth(), 1);
    const end = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);
    const prevStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const prevEnd = new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59, 999);
    return {
      granularity: 'monthly',
      startDate: start,
      endDate: end,
      prevStartDate: prevStart,
      prevEndDate: prevEnd,
      label: now.toLocaleString('en-US', { month: 'long', year: 'numeric' }),
    };
  }

  if (gran === 'quarterly') {
    const q = Math.floor(now.getMonth() / 3);
    const start = new Date(now.getFullYear(), q * 3, 1);
    const end = new Date(now.getFullYear(), q * 3 + 3, 0, 23, 59, 59, 999);
    const prevStart = new Date(now.getFullYear(), (q - 1) * 3, 1);
    const prevEnd = new Date(now.getFullYear(), q * 3, 0, 23, 59, 59, 999);
    return {
      granularity: 'quarterly',
      startDate: start,
      endDate: end,
      prevStartDate: prevStart,
      prevEndDate: prevEnd,
      label: `Q${q + 1} ${now.getFullYear()}`,
    };
  }

  if (gran === 'yearly') {
    const start = new Date(now.getFullYear(), 0, 1);
    const end = new Date(now.getFullYear(), 11, 31, 23, 59, 59, 999);
    const prevStart = new Date(now.getFullYear() - 1, 0, 1);
    const prevEnd = new Date(now.getFullYear() - 1, 11, 31, 23, 59, 59, 999);
    return {
      granularity: 'yearly',
      startDate: start,
      endDate: end,
      prevStartDate: prevStart,
      prevEndDate: prevEnd,
      label: `FY ${now.getFullYear()}`,
    };
  }

  return {
    granularity: 'all',
    startDate: null,
    endDate: null,
    prevStartDate: null,
    prevEndDate: null,
    label: 'All Recorded History',
  };
}

function inRange(dateVal: Date | string, start: Date | null, end: Date | null): boolean {
  if (!start || !end) return true;
  const ts = new Date(dateVal).getTime();
  return ts >= start.getTime() && ts <= end.getTime();
}

function bucketKey(dateVal: Date | string, gran: TimeGranularity): string {
  const d = new Date(dateVal);
  if (gran === 'daily' || gran === 'weekly' || gran === 'custom') {
    return d.toISOString().slice(0, 10);
  }
  if (gran === 'quarterly') {
    return `${d.getFullYear()}-Q${Math.floor(d.getMonth() / 3) + 1}`;
  }
  if (gran === 'yearly') {
    return String(d.getFullYear());
  }
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

// ============================================================================
// OWNER BUSINESS INTELLIGENCE ANALYTICS
// ============================================================================

export async function getOwnerBusinessAnalytics(
  organizationId: string,
  rangeInput: { granularity?: string; startDate?: string; endDate?: string } = {}
) {
  const orgId = new Types.ObjectId(organizationId);
  const range = resolveDateRange(rangeInput);

  const [orders, products, payments, materials, purchaseOrders, batches, artisans, inspections] =
    await Promise.all([
      Order.find({ organizationId: orgId })
        .populate('customerId', 'name type city')
        .populate('productId', 'name sku category laborCostPerUnit packagingCostPerUnit billOfMaterials')
        .sort({ createdAt: -1 })
        .lean(),
      Product.find({ organizationId: orgId }).lean(),
      Payment.find({ organizationId: orgId }).lean(),
      RawMaterial.find({ organizationId: orgId }).lean(),
      PurchaseOrder.find({ organizationId: orgId }).lean(),
      ProductionBatch.find({ organizationId: orgId })
        .populate('artisanId', 'name clusterName currentRating maxCapacity currentCommittedLoad')
        .populate('orderId', 'orderNumber deliveryDeadline status')
        .populate('productId', 'name')
        .lean(),
      Artisan.find({ organizationId: orgId }).lean(),
      QualityInspection.find({ organizationId: orgId }).lean(),
    ]);

  const currentOrders = orders.filter((o) => inRange(o.createdAt, range.startDate, range.endDate));
  const prevOrders =
    range.prevStartDate && range.prevEndDate
      ? orders.filter((o) => inRange(o.createdAt, range.prevStartDate, range.prevEndDate))
      : [];

  const validOrders = currentOrders.filter((o) => o.status !== 'cancelled');
  const cancelledOrders = currentOrders.filter((o) => o.status === 'cancelled');
  const prevValidOrders = prevOrders.filter((o) => o.status !== 'cancelled');

  // 1. Sales Intelligence
  const totalSales = validOrders.reduce((s, o) => s + o.totalAmount, 0);
  const previousSales = prevValidOrders.reduce((s, o) => s + o.totalAmount, 0);
  const salesGrowthPct =
    previousSales > 0
      ? Number((((totalSales - previousSales) / previousSales) * 100).toFixed(1))
      : totalSales > 0 && range.prevStartDate
        ? 100
        : 0;
  const averageOrderValue =
    validOrders.length > 0 ? Math.round(totalSales / validOrders.length) : 0;

  const individualOrders = validOrders.filter((o) => o.orderType === 'individual');
  const enterpriseOrders = validOrders.filter((o) => o.orderType === 'bulk');

  const salesTrendMap = new Map<
    string,
    { period: string; revenue: number; individualRevenue: number; bulkRevenue: number; ordersCount: number }
  >();
  for (const o of validOrders) {
    const key = bucketKey(o.createdAt, range.granularity);
    const cur = salesTrendMap.get(key) || {
      period: key,
      revenue: 0,
      individualRevenue: 0,
      bulkRevenue: 0,
      ordersCount: 0,
    };
    cur.revenue += o.totalAmount;
    if (o.orderType === 'bulk') cur.bulkRevenue += o.totalAmount;
    else cur.individualRevenue += o.totalAmount;
    cur.ordersCount += 1;
    salesTrendMap.set(key, cur);
  }

  // Product-wise revenue & quantity
  const prodStatsMap = new Map<
    string,
    { productId: string; name: string; sku: string; unitsSold: number; revenue: number; ordersCount: number }
  >();
  for (const p of products) {
    prodStatsMap.set(String(p._id), {
      productId: String(p._id),
      name: p.name,
      sku: p.sku,
      unitsSold: 0,
      revenue: 0,
      ordersCount: 0,
    });
  }
  for (const o of validOrders) {
    const pObj = o.productId as unknown as { _id?: Types.ObjectId; name?: string; sku?: string };
    const pid = String(pObj?._id || o.productId);
    const cur = prodStatsMap.get(pid) || {
      productId: pid,
      name: pObj?.name || 'Product',
      sku: pObj?.sku || '',
      unitsSold: 0,
      revenue: 0,
      ordersCount: 0,
    };
    cur.unitsSold += o.quantity;
    cur.revenue += o.totalAmount;
    cur.ordersCount += 1;
    prodStatsMap.set(pid, cur);
  }
  const productBreakdown = Array.from(prodStatsMap.values()).sort((a, b) => b.revenue - a.revenue);

  // Customer-wise revenue
  const custMap = new Map<
    string,
    { customerId: string; name: string; type: string; revenue: number; ordersCount: number; units: number }
  >();
  for (const o of validOrders) {
    const cObj = o.customerId as unknown as { _id?: Types.ObjectId; name?: string; type?: string };
    const cid = String(cObj?._id || o.customerId);
    const cur = custMap.get(cid) || {
      customerId: cid,
      name: cObj?.name || 'Customer',
      type: cObj?.type || o.customerCategory,
      revenue: 0,
      ordersCount: 0,
      units: 0,
    };
    cur.revenue += o.totalAmount;
    cur.ordersCount += 1;
    cur.units += o.quantity;
    custMap.set(cid, cur);
  }
  const customerBreakdown = Array.from(custMap.values()).sort((a, b) => b.revenue - a.revenue);

  // 2. Finance Intelligence (Strictly separate Revenue, Cash Received, Expenses, Liabilities, Estimated Profit)
  const periodPayments = payments.filter((p) => inRange(p.createdAt, range.startDate, range.endDate));
  const cashReceived = periodPayments
    .filter((p) => p.direction === 'customer_inbound' && p.status === 'paid')
    .reduce((s, p) => s + p.amount, 0);
  const outstandingCustomerPayments = Math.max(0, totalSales - cashReceived);

  const artisanWagesPaid = periodPayments
    .filter((p) => p.direction === 'artisan_outbound' && p.status === 'paid')
    .reduce((s, p) => s + p.amount, 0);
  const artisanWagesPending = payments
    .filter((p) => p.direction === 'artisan_outbound' && ['pending', 'approved'].includes(p.status))
    .reduce((s, p) => s + p.amount, 0);

  const procurementExpenseRecords = periodPayments
    .filter((p) => p.direction === 'expense' && p.paymentType === 'procurement')
    .reduce((s, p) => s + p.amount, 0);
  const poProcurementSpend = purchaseOrders
    .filter(
      (po) =>
        po.status !== 'cancelled' && inRange(po.createdAt, range.startDate, range.endDate)
    )
    .reduce((s, po) => s + po.totalAmount, 0);
  const procurementCosts = Math.max(procurementExpenseRecords, poProcurementSpend);

  const operationalExpenses = periodPayments
    .filter((p) => p.direction === 'expense' && p.paymentType === 'operational')
    .reduce((s, p) => s + p.amount, 0);

  // Estimated production cost from BOM + labor + packaging for valid orders
  const matPriceMap = new Map(materials.map((m) => [String(m._id), m.unitPurchasePrice]));
  let estimatedProductionMaterialCost = 0;
  let estimatedProductionLaborAndPkg = 0;
  let ordersWithCostSpecs = 0;

  for (const o of validOrders) {
    const p = o.productId as unknown as {
      laborCostPerUnit?: number;
      packagingCostPerUnit?: number;
      billOfMaterials?: { rawMaterialId: Types.ObjectId; quantityPerUnit: number }[];
    };
    if (p) {
      ordersWithCostSpecs += 1;
      const bomUnitCost = (p.billOfMaterials || []).reduce(
        (sum, b) => sum + (matPriceMap.get(String(b.rawMaterialId)) || 0) * b.quantityPerUnit,
        0
      );
      estimatedProductionMaterialCost += bomUnitCost * o.quantity;
      estimatedProductionLaborAndPkg +=
        ((p.laborCostPerUnit || 0) + (p.packagingCostPerUnit || 0)) * o.quantity;
    }
  }

  const totalRecordedExpenses =
    artisanWagesPaid + artisanWagesPending + procurementCosts + operationalExpenses;
  const totalEstimatedProductionCost = Math.round(
    estimatedProductionMaterialCost + estimatedProductionLaborAndPkg
  );
  const hasSufficientCostData =
    validOrders.length > 0 && ordersWithCostSpecs === validOrders.length && totalRecordedExpenses > 0;
  const costBasisUsed = Math.max(totalRecordedExpenses, totalEstimatedProductionCost);
  const estimatedGrossProfit =
    validOrders.length > 0 ? Math.round(totalSales - estimatedProductionMaterialCost - estimatedProductionLaborAndPkg) : 0;
  const estimatedNetProfit =
    validOrders.length > 0 ? Math.round(totalSales - costBasisUsed) : 0;

  // 3. Operations, Order & Delay Intelligence
  const now = Date.now();
  const pendingOrdersList = orders.filter((o) => !['completed', 'cancelled'].includes(o.status));
  const pendingOrderValue = pendingOrdersList.reduce((s, o) => s + o.totalAmount, 0);
  const completedOrdersCount = currentOrders.filter((o) => o.status === 'completed').length;

  const delayedOrders = pendingOrdersList
    .filter((o) => new Date(o.deliveryDeadline).getTime() < now)
    .map((o) => ({
      orderId: String(o._id),
      orderNumber: o.orderNumber,
      customerName: (o.customerId as unknown as { name?: string })?.name || 'Customer',
      deadline: o.deliveryDeadline,
      daysOverdue: Math.ceil((now - new Date(o.deliveryDeadline).getTime()) / 86400000),
      status: o.status,
      totalAmount: o.totalAmount,
    }));

  const atRiskOrders = pendingOrdersList
    .filter((o) => {
      const daysLeft = Math.ceil((new Date(o.deliveryDeadline).getTime() - now) / 86400000);
      const pct = o.quantity > 0 ? (o.producedQuantity / o.quantity) * 100 : 0;
      return daysLeft <= 0 || o.materialReservationStatus === 'shortage' || (daysLeft <= 7 && pct < 60);
    })
    .map((o) => ({
      orderId: String(o._id),
      orderNumber: o.orderNumber,
      orderType: o.orderType,
      customerName: (o.customerId as unknown as { name?: string })?.name || 'Customer',
      daysLeft: Math.ceil((new Date(o.deliveryDeadline).getTime() - now) / 86400000),
      completionPct: o.quantity > 0 ? Math.round((o.producedQuantity / o.quantity) * 100) : 0,
      materialStatus: o.materialReservationStatus,
      value: o.totalAmount,
    }));

  // 4. Inventory Intelligence
  const upcomingReqMap = new Map<string, number>();
  for (const o of pendingOrdersList) {
    for (const r of o.materialRequirements || []) {
      const k = String(r.rawMaterialId);
      upcomingReqMap.set(k, (upcomingReqMap.get(k) || 0) + Math.max(0, r.requiredQuantity - r.reservedQuantity));
    }
  }
  const inventoryItems = materials.map((m) => {
    const upcoming = upcomingReqMap.get(String(m._id)) || 0;
    const isLow = m.availableQuantity <= m.minimumStockLevel;
    const predictedShortage = m.availableQuantity - upcoming < m.minimumStockLevel;
    return {
      materialId: String(m._id),
      materialCode: m.materialCode,
      name: m.name,
      unit: m.unit,
      availableQuantity: m.availableQuantity,
      reservedQuantity: m.reservedQuantity,
      minimumStockLevel: m.minimumStockLevel,
      upcomingOrderDemand: upcoming,
      unitPurchasePrice: m.unitPurchasePrice,
      isLow,
      predictedShortage,
    };
  });

  // 5. Cluster-Wise Production & Capacity Intelligence (shared link with Cluster Head Dashboard!)
  const clusterMap = new Map<
    string,
    {
      clusterName: string;
      artisanCount: number;
      activeArtisans: number;
      totalCapacity: number;
      committedLoad: number;
      availableCapacity: number;
      assignedUnits: number;
      completedUnits: number;
      delayedBatches: number;
      approvedUnits: number;
      inspectedUnits: number;
      avgRatingSum: number;
    }
  >();

  for (const a of artisans) {
    const cName = a.clusterName || 'Main Cluster';
    const cur = clusterMap.get(cName) || {
      clusterName: cName,
      artisanCount: 0,
      activeArtisans: 0,
      totalCapacity: 0,
      committedLoad: 0,
      availableCapacity: 0,
      assignedUnits: 0,
      completedUnits: 0,
      delayedBatches: 0,
      approvedUnits: 0,
      inspectedUnits: 0,
      avgRatingSum: 0,
    };
    cur.artisanCount += 1;
    if (a.availability === 'available' || a.availability === 'busy') cur.activeArtisans += 1;
    cur.totalCapacity += a.maxCapacity;
    cur.committedLoad += a.currentCommittedLoad;
    cur.availableCapacity += Math.max(0, a.maxCapacity - a.currentCommittedLoad);
    cur.avgRatingSum += a.currentRating;
    clusterMap.set(cName, cur);
  }

  const artisanClusterLookup = new Map(artisans.map((a) => [String(a._id), a.clusterName || 'Main Cluster']));

  for (const b of batches) {
    if (!inRange(b.createdAt, range.startDate, range.endDate)) continue;
    const aid = String((b.artisanId as unknown as { _id?: Types.ObjectId })?._id || b.artisanId);
    const cName = artisanClusterLookup.get(aid) || 'Main Cluster';
    const cur = clusterMap.get(cName);
    if (cur) {
      cur.assignedUnits += b.allocatedQuantity;
      cur.completedUnits += b.verifiedQuantity || b.completedQuantity;
      if (
        !['verified', 'quality_checked', 'completed'].includes(b.status) &&
        new Date(b.expectedCompletionDate).getTime() < now
      ) {
        cur.delayedBatches += 1;
      }
    }
  }

  for (const insp of inspections) {
    if (!inRange(insp.createdAt, range.startDate, range.endDate)) continue;
    const cName = artisanClusterLookup.get(String(insp.artisanId)) || 'Main Cluster';
    const cur = clusterMap.get(cName);
    if (cur) {
      cur.approvedUnits += insp.approvedQuantity;
      cur.inspectedUnits += insp.inspectedQuantity;
    }
  }

  const clusterPerformance = Array.from(clusterMap.values())
    .map((c) => ({
      clusterName: c.clusterName,
      artisanCount: c.artisanCount,
      activeArtisans: c.activeArtisans,
      totalCapacity: c.totalCapacity,
      committedLoad: c.committedLoad,
      availableCapacity: c.availableCapacity,
      utilizationPct: c.totalCapacity > 0 ? Number(((c.committedLoad / c.totalCapacity) * 100).toFixed(1)) : 0,
      assignedUnits: c.assignedUnits,
      completedUnits: c.completedUnits,
      pendingUnits: Math.max(0, c.assignedUnits - c.completedUnits),
      delayedBatches: c.delayedBatches,
      qualityPassRate: c.inspectedUnits > 0 ? Number(((c.approvedUnits / c.inspectedUnits) * 100).toFixed(1)) : 100,
      averageRating: c.artisanCount > 0 ? Number((c.avgRatingSum / c.artisanCount).toFixed(1)) : 0,
    }))
    .sort((a, b) => b.completedUnits - a.completedUnits || b.averageRating - a.averageRating);

  const totalProdAssigned = batches.reduce((s, b) => s + b.allocatedQuantity, 0);
  const totalProdCompleted = batches.reduce((s, b) => s + (b.verifiedQuantity || b.completedQuantity), 0);
  const totalInspected = inspections.reduce((s, i) => s + i.inspectedQuantity, 0);
  const totalApproved = inspections.reduce((s, i) => s + i.approvedQuantity, 0);
  const totalRejected = inspections.reduce((s, i) => s + i.rejectedQuantity, 0);

  return {
    timePeriod: {
      granularity: range.granularity,
      label: range.label,
      startDate: range.startDate,
      endDate: range.endDate,
    },
    sales: {
      totalSales,
      previousPeriodSales: previousSales,
      salesGrowthPct,
      totalOrdersCount: currentOrders.length,
      validOrdersCount: validOrders.length,
      averageOrderValue,
      individualSales: {
        count: individualOrders.length,
        revenue: individualOrders.reduce((s, o) => s + o.totalAmount, 0),
      },
      enterpriseSales: {
        count: enterpriseOrders.length,
        revenue: enterpriseOrders.reduce((s, o) => s + o.totalAmount, 0),
      },
      cancelledOrders: {
        count: cancelledOrders.length,
        value: cancelledOrders.reduce((s, o) => s + o.totalAmount, 0),
        refundedOrReversed: cancelledOrders.reduce((s, o) => s + o.paidAmount, 0),
      },
      trends: Array.from(salesTrendMap.values()).sort((a, b) => a.period.localeCompare(b.period)),
    },
    finance: {
      totalRevenue: totalSales,
      cashReceived,
      outstandingCustomerPayments,
      recordedExpenses: totalRecordedExpenses,
      procurementCosts,
      productionCostsEstimated: totalEstimatedProductionCost,
      artisanWagesPaid,
      artisanWagesPending,
      operationalExpenses,
      estimatedGrossProfit,
      estimatedNetProfit,
      hasSufficientCostData,
      profitCalculationBasis:
        'Total Revenue minus max(Recorded Expenses + Pending Artisan Wages, BOM Material + Labor + Packaging Costs)',
    },
    operations: {
      totalOrders: currentOrders.length,
      pendingOrdersCount: pendingOrdersList.length,
      pendingOrderValue,
      completedOrdersCount,
      delayedOrdersCount: delayedOrders.length,
      delayedOrders,
      atRiskOrders,
      production: {
        totalAssigned: totalProdAssigned,
        totalCompleted: totalProdCompleted,
        totalPending: Math.max(0, totalProdAssigned - totalProdCompleted),
        efficiencyPct: totalProdAssigned > 0 ? Number(((totalProdCompleted / totalProdAssigned) * 100).toFixed(1)) : 0,
        delayedBatchesCount: clusterPerformance.reduce((s, c) => s + c.delayedBatches, 0),
        qualityPassRate: totalInspected > 0 ? Number(((totalApproved / totalInspected) * 100).toFixed(1)) : 100,
        rejectionRate: totalInspected > 0 ? Number(((totalRejected / totalInspected) * 100).toFixed(1)) : 0,
      },
    },
    products: productBreakdown,
    customers: customerBreakdown,
    inventory: {
      totalMaterials: inventoryItems.length,
      lowStockItems: inventoryItems.filter((i) => i.isLow || i.predictedShortage),
      items: inventoryItems,
    },
    clusters: clusterPerformance,
  };
}

// ============================================================================
// WORKFORCE / CLUSTER HEAD ANALYTICS (STRICT CLUSTER RBAC)
// ============================================================================

export function resolveAllowedClusters(user: AuthUser, requestedCluster?: string): string[] | null {
  // Returns null if user has unrestricted org-wide cluster access, or string[] of allowed clusters.
  if (user.role === 'artisan') {
    throw new AppError('Artisans cannot access cluster workforce dashboards', 403);
  }

  if (user.role === 'cluster_head') {
    if (!user.assignedClusters || user.assignedClusters.length === 0) {
      throw new AppError('Cluster Head has no assigned clusters configured', 403);
    }
    if (requestedCluster && requestedCluster !== 'all') {
      if (!user.assignedClusters.includes(requestedCluster)) {
        throw new AppError(`Access denied to cluster "${requestedCluster}"`, 403);
      }
      return [requestedCluster];
    }
    return user.assignedClusters;
  }

  if ((user.role === 'supervisor' || user.role === 'manager') && user.assignedClusters?.length > 0) {
    if (requestedCluster && requestedCluster !== 'all') {
      if (!user.assignedClusters.includes(requestedCluster)) {
        throw new AppError(`Access denied to cluster "${requestedCluster}"`, 403);
      }
      return [requestedCluster];
    }
    return user.assignedClusters;
  }

  // Owner, Super Admin, or org-wide Manager/Supervisor
  if (requestedCluster && requestedCluster !== 'all') {
    return [requestedCluster];
  }
  return null;
}

export interface ClusterFilterParams {
  cluster?: string;
  artisanId?: string;
  productId?: string;
  minRating?: number;
  maxRating?: number;
  status?: string; // active | inactive | available | busy | unavailable
  hasPending?: boolean;
  hasDelayed?: boolean;
  search?: string;
  granularity?: string;
  startDate?: string;
  endDate?: string;
}

export async function getClusterWorkforceAnalytics(
  organizationId: string,
  user: AuthUser,
  filters: ClusterFilterParams = {}
) {
  const orgId = new Types.ObjectId(organizationId);
  const allowedClusters = resolveAllowedClusters(user, filters.cluster);
  const range = resolveDateRange({
    granularity: filters.granularity,
    startDate: filters.startDate,
    endDate: filters.endDate,
  });

  const artisanQuery: Record<string, unknown> = { organizationId: orgId };
  if (allowedClusters) {
    artisanQuery.clusterName = { $in: allowedClusters };
  }

  const allScopedArtisans = await Artisan.find(artisanQuery).sort({ currentRating: -1 }).lean();
  const allClusterNames = Array.from(
    new Set(
      (
        await Artisan.find({ organizationId: orgId }).select('clusterName').lean()
      ).map((a) => a.clusterName || 'Main Cluster')
    )
  ).filter((c) => !allowedClusters || allowedClusters.includes(c));

  const artisanIds = allScopedArtisans.map((a) => a._id);

  const [skills, batches, inspections, payments, ratingHistory, activeOrders] = await Promise.all([
    ArtisanSkill.find({ organizationId: orgId, artisanId: { $in: artisanIds } }).lean(),
    ProductionBatch.find({ organizationId: orgId, artisanId: { $in: artisanIds } })
      .populate('orderId', 'orderNumber orderType deliveryDeadline status')
      .populate('productId', 'name sku')
      .populate('artisanId', 'name artisanCode clusterName')
      .sort({ expectedCompletionDate: 1 })
      .lean(),
    QualityInspection.find({ organizationId: orgId, artisanId: { $in: artisanIds } })
      .populate('batchId', 'batchNumber')
      .populate('orderId', 'orderNumber')
      .populate('artisanId', 'name artisanCode')
      .sort({ createdAt: -1 })
      .lean(),
    Payment.find({
      organizationId: orgId,
      artisanId: { $in: artisanIds },
      direction: 'artisan_outbound',
    })
      .populate('artisanId', 'name artisanCode')
      .populate('batchId', 'batchNumber')
      .populate('orderId', 'orderNumber')
      .sort({ createdAt: -1 })
      .lean(),
    ArtisanRatingHistory.find({ organizationId: orgId, artisanId: { $in: artisanIds } })
      .sort({ createdAt: -1 })
      .limit(100)
      .lean(),
    Order.find({
      organizationId: orgId,
      status: { $in: ['confirmed', 'in_production', 'awaiting_materials'] },
    })
      .populate('productId', 'name')
      .lean(),
  ]);

  const now = Date.now();
  const threeDaysMs = 3 * 86400000;

  // Apply date & product filters to batches
  const filteredBatches = batches.filter((b) => {
    if (!inRange(b.createdAt, range.startDate, range.endDate)) return false;
    if (filters.productId && String((b.productId as any)?._id || b.productId) !== filters.productId) {
      return false;
    }
    return true;
  });

  const skillMap = new Map<string, typeof skills>();
  for (const s of skills) {
    const k = String(s.artisanId);
    const list = skillMap.get(k) || [];
    list.push(s);
    skillMap.set(k, list);
  }

  // Build per-artisan metrics strictly from verified batches & inspections
  const artisanRowsAll = allScopedArtisans.map((art) => {
    const idStr = String(art._id);
    const artBatches = filteredBatches.filter(
      (b) => String((b.artisanId as any)?._id || b.artisanId) === idStr
    );
    const artInsp = inspections.filter(
      (i) => String((i.artisanId as any)?._id || i.artisanId) === idStr && inRange(i.createdAt, range.startDate, range.endDate)
    );

    const assignedWork = artBatches.reduce((s, b) => s + b.allocatedQuantity, 0);
    const completedWork = artBatches.reduce(
      (s, b) => s + (b.verifiedQuantity > 0 ? b.verifiedQuantity : b.completedQuantity),
      0
    );
    const pendingWork = Math.max(0, assignedWork - completedWork);
    const delayedBatches = artBatches.filter(
      (b) =>
        !['verified', 'quality_checked', 'completed'].includes(b.status) &&
        new Date(b.expectedCompletionDate).getTime() < now
    );
    const delayedWork = delayedBatches.reduce(
      (s, b) => s + Math.max(0, b.allocatedQuantity - (b.verifiedQuantity || b.completedQuantity)),
      0
    );

    const inspectedSum = artInsp.reduce((s, i) => s + i.inspectedQuantity, 0);
    const approvedSum = artInsp.reduce((s, i) => s + i.approvedQuantity, 0);
    const liveQualityPassRate =
      inspectedSum > 0 ? Number(((approvedSum / inspectedSum) * 100).toFixed(1)) : art.ratingComponents.quality;

    const comp = art.ratingComponents;
    // Reuse exact computeWeightedRating weights from ratingEngine.ts
    const computedOverall = computeWeightedRating(comp);
    const weightedBreakdown = [
      { parameter: 'Product Quality', weight: '30%', score: comp.quality, weightedScore: Number((comp.quality * 0.3).toFixed(2)) },
      { parameter: 'On-time Delivery', weight: '25%', score: comp.delivery, weightedScore: Number((comp.delivery * 0.25).toFixed(2)) },
      { parameter: 'Production Efficiency', weight: '20%', score: comp.efficiency, weightedScore: Number((comp.efficiency * 0.2).toFixed(2)) },
      { parameter: 'Order Completion Rate', weight: '15%', score: comp.completion, weightedScore: Number((comp.completion * 0.15).toFixed(2)) },
      { parameter: 'Supervisor Feedback', weight: '10%', score: comp.feedback, weightedScore: Number((comp.feedback * 0.1).toFixed(2)) },
    ];

    return {
      artisanId: idStr,
      artisanCode: art.artisanCode,
      name: art.name,
      clusterName: art.clusterName,
      location: art.location,
      availability: art.availability,
      isActive: art.availability === 'available' || art.availability === 'busy',
      maxCapacity: art.maxCapacity,
      committedLoad: art.currentCommittedLoad,
      availableCapacity: Math.max(0, art.maxCapacity - art.currentCommittedLoad),
      assignedWork,
      completedWork,
      pendingWork,
      delayedWork,
      delayedBatchCount: delayedBatches.length,
      qualityPassRate: liveQualityPassRate,
      qualityScore: comp.quality,
      onTimeScore: comp.delivery,
      efficiencyScore: comp.efficiency,
      completionScore: comp.completion,
      feedbackScore: comp.feedback,
      overallRating: computedOverall,
      isProvisional: art.isProvisional,
      weightedBreakdown,
      skills: skillMap.get(idStr) || [],
    };
  });

  // Apply interactive dashboard filters
  const filteredArtisans = artisanRowsAll.filter((row) => {
    if (filters.artisanId && row.artisanId !== filters.artisanId) return false;
    if (filters.search) {
      const q = filters.search.toLowerCase();
      if (!row.name.toLowerCase().includes(q) && !row.artisanCode.toLowerCase().includes(q)) return false;
    }
    if (filters.minRating !== undefined && row.overallRating < filters.minRating) return false;
    if (filters.maxRating !== undefined && row.overallRating > filters.maxRating) return false;
    if (filters.status) {
      if (filters.status === 'active' && !row.isActive) return false;
      if (filters.status === 'inactive' && row.isActive) return false;
      if (['available', 'busy', 'unavailable', 'suspended'].includes(filters.status) && row.availability !== filters.status) {
        return false;
      }
    }
    if (filters.hasPending && row.pendingWork <= 0) return false;
    if (filters.hasDelayed && row.delayedWork <= 0) return false;
    return true;
  });

  // Classify Pending Work & Deadline Monitoring
  const reworkInspectionBatchIds = new Set(
    inspections
      .filter((i) => i.reworkRequired && i.reworkStatus !== 'completed')
      .map((i) => String((i.batchId as any)?._id || i.batchId))
  );

  const workItems = filteredBatches.map((b) => {
    const dueTs = new Date(b.expectedCompletionDate).getTime();
    const verifiedOrDone = b.verifiedQuantity > 0 ? b.verifiedQuantity : b.completedQuantity;
    const pendingQty = Math.max(0, b.allocatedQuantity - verifiedOrDone);

    let monitoringStatus:
      | 'Completed'
      | 'Rework Required'
      | 'Awaiting Verification'
      | 'Delayed'
      | 'Approaching Deadline'
      | 'On Track' = 'On Track';

    if (b.status === 'rework_required' || reworkInspectionBatchIds.has(String(b._id))) {
      monitoringStatus = 'Rework Required';
    } else if (['completed', 'quality_checked'].includes(b.status) || (b.status === 'verified' && b.approvedQuantity > 0)) {
      monitoringStatus = 'Completed';
    } else if (b.status === 'pending_verification') {
      monitoringStatus = 'Awaiting Verification';
    } else if (dueTs < now) {
      monitoringStatus = 'Delayed';
    } else if (dueTs - now <= threeDaysMs) {
      monitoringStatus = 'Approaching Deadline';
    }

    return {
      batchId: String(b._id),
      batchNumber: b.batchNumber,
      orderId: String((b.orderId as any)?._id || b.orderId),
      orderNumber: (b.orderId as any)?.orderNumber || 'Order',
      productName: (b.productId as any)?.name || 'Product',
      artisanId: String((b.artisanId as any)?._id || b.artisanId),
      artisanName: (b.artisanId as any)?.name || 'Artisan',
      clusterName: (b.artisanId as any)?.clusterName || 'Main Cluster',
      allocatedQuantity: b.allocatedQuantity,
      completedQuantity: b.completedQuantity,
      verifiedQuantity: b.verifiedQuantity,
      approvedQuantity: b.approvedQuantity,
      rejectedQuantity: b.rejectedQuantity,
      pendingQuantity: pendingQty,
      expectedCompletionDate: b.expectedCompletionDate,
      batchStatus: b.status,
      delayReason: b.delayReason,
      monitoringStatus,
    };
  });

  // Unassigned production quantities across org active orders (for cluster/manager visibility)
  const allOrgBatches = await ProductionBatch.find({
    organizationId: orgId,
    orderId: { $in: activeOrders.map((o) => o._id) },
  }).lean();
  const allocatedByOrder = new Map<string, number>();
  for (const ob of allOrgBatches) {
    const k = String(ob.orderId);
    allocatedByOrder.set(k, (allocatedByOrder.get(k) || 0) + ob.allocatedQuantity);
  }
  const unassignedOrders = activeOrders
    .map((o) => {
      const alloc = allocatedByOrder.get(String(o._id)) || 0;
      const unassignedQty = Math.max(0, o.quantity - alloc);
      return {
        orderId: String(o._id),
        orderNumber: o.orderNumber,
        productName: (o.productId as any)?.name || 'Product',
        totalQuantity: o.quantity,
        allocatedQuantity: alloc,
        unassignedQuantity: unassignedQty,
        deadline: o.deliveryDeadline,
      };
    })
    .filter((o) => o.unassignedQuantity > 0);

  // Overview KPIs
  const totalArtisans = filteredArtisans.length;
  const activeArtisansCount = filteredArtisans.filter((a) => a.availability === 'available').length;
  const assignedWork = filteredArtisans.reduce((s, a) => s + a.assignedWork, 0);
  const completedWork = filteredArtisans.reduce((s, a) => s + a.completedWork, 0);
  const pendingWork = filteredArtisans.reduce((s, a) => s + a.pendingWork, 0);
  const delayedWork = filteredArtisans.reduce((s, a) => s + a.delayedWork, 0);
  const avgArtisanRating =
    totalArtisans > 0
      ? Number((filteredArtisans.reduce((s, a) => s + a.overallRating, 0) / totalArtisans).toFixed(1))
      : 0;

  const totalInsp = inspections.reduce((s, i) => s + i.inspectedQuantity, 0);
  const totalAppr = inspections.reduce((s, i) => s + i.approvedQuantity, 0);
  const qualityPassRate = totalInsp > 0 ? Number(((totalAppr / totalInsp) * 100).toFixed(1)) : 100;

  const totalCap = filteredArtisans.reduce((s, a) => s + a.maxCapacity, 0);
  const committedCap = filteredArtisans.reduce((s, a) => s + a.committedLoad, 0);
  const capacityUtilizationPct = totalCap > 0 ? Number(((committedCap / totalCap) * 100).toFixed(1)) : 0;

  // Production & Quality Trends
  const prodTrendMap = new Map<string, { period: string; completed: number; pending: number; allocated: number }>();
  for (const w of workItems) {
    const key = bucketKey(w.expectedCompletionDate, range.granularity === 'all' ? 'monthly' : range.granularity);
    const cur = prodTrendMap.get(key) || { period: key, completed: 0, pending: 0, allocated: 0 };
    cur.allocated += w.allocatedQuantity;
    cur.completed += w.verifiedQuantity || w.completedQuantity;
    cur.pending += w.pendingQuantity;
    prodTrendMap.set(key, cur);
  }

  const productProdMap = new Map<string, { productName: string; allocated: number; completed: number; pending: number }>();
  for (const w of workItems) {
    const cur = productProdMap.get(w.productName) || {
      productName: w.productName,
      allocated: 0,
      completed: 0,
      pending: 0,
    };
    cur.allocated += w.allocatedQuantity;
    cur.completed += w.verifiedQuantity || w.completedQuantity;
    cur.pending += w.pendingQuantity;
    productProdMap.set(w.productName, cur);
  }

  const qualityTrendMap = new Map<string, { period: string; approved: number; rejected: number }>();
  for (const i of inspections) {
    const key = bucketKey(i.createdAt, 'monthly');
    const cur = qualityTrendMap.get(key) || { period: key, approved: 0, rejected: 0 };
    cur.approved += i.approvedQuantity;
    cur.rejected += i.rejectedQuantity;
    qualityTrendMap.set(key, cur);
  }

  return {
    scope: {
      role: user.role,
      allowedClusters: allowedClusters || allClusterNames,
      availableClusterFilters: allClusterNames,
      timePeriod: range.label,
    },
    overview: {
      totalArtisans,
      activeArtisans: activeArtisansCount,
      assignedWork,
      completedWork,
      pendingWork,
      delayedWork,
      averageArtisanRating: avgArtisanRating,
      qualityPassRate,
      capacityUtilizationPct,
    },
    artisans: filteredArtisans,
    pendingWorkMonitoring: {
      items: workItems,
      summary: {
        onTrack: workItems.filter((w) => w.monitoringStatus === 'On Track').length,
        approachingDeadline: workItems.filter((w) => w.monitoringStatus === 'Approaching Deadline').length,
        delayed: workItems.filter((w) => w.monitoringStatus === 'Delayed').length,
        awaitingVerification: workItems.filter((w) => w.monitoringStatus === 'Awaiting Verification').length,
        reworkRequired: workItems.filter((w) => w.monitoringStatus === 'Rework Required').length,
        completed: workItems.filter((w) => w.monitoringStatus === 'Completed').length,
      },
      unassignedOrders,
    },
    charts: {
      productionTrends: Array.from(prodTrendMap.values()).sort((a, b) => a.period.localeCompare(b.period)),
      artisanComparison: filteredArtisans.map((a) => ({
        name: a.name,
        completed: a.completedWork,
        pending: a.pendingWork,
        rating: a.overallRating,
      })),
      productProduction: Array.from(productProdMap.values()),
      qualityTrends: Array.from(qualityTrendMap.values()).sort((a, b) => a.period.localeCompare(b.period)),
    },
    qualityInspections: inspections,
    ratingHistory,
    artisanPayments: payments,
  };
}
