import { getOwnerBusinessAnalytics, TimeGranularity } from '../analytics/centralAnalyticsEngine';
import { Artisan } from '../../models/Artisan';
import { ArtisanSkill } from '../../models/ArtisanSkill';
import { Organization } from '../../models/Organization';
import { Order } from '../../models/Order';
import { Types } from 'mongoose';

export interface BusinessChatContext {
  lastTopic?: string;
  lastGranularity?: TimeGranularity;
}

export interface BusinessChatRequest {
  question: string;
  organizationId: string | null;
  role: 'super_admin' | 'owner';
  granularity?: TimeGranularity;
  startDate?: string;
  endDate?: string;
  context?: BusinessChatContext;
}

export interface BusinessRecommendation {
  title: string;
  severity: 'info' | 'warning' | 'danger';
  evidence: string;
  suggestedActions: string[];
  requiresConfirmation: boolean;
}

export interface BusinessChatResponse {
  intent: string;
  answer: string;
  timePeriod: string;
  calculationBasis: string;
  metrics: { label: string; value: string; subtext?: string }[];
  table?: {
    columns: string[];
    rows: (string | number)[][];
  };
  recommendations: BusinessRecommendation[];
  missingDataNotes: string[];
  context: BusinessChatContext;
  groundedInOrganizationId: string;
  generatedAt: string;
}

function inr(v: number): string {
  return `₹${Math.round(v).toLocaleString('en-IN')}`;
}

function detectGranularity(q: string, explicit?: TimeGranularity, prev?: TimeGranularity): TimeGranularity {
  if (explicit) return explicit;
  if (q.includes('today') || q.includes('daily')) return 'daily';
  if (q.includes('week') || q.includes('7 days')) return 'weekly';
  if (q.includes('this month') || q.includes('monthly')) return 'monthly';
  if (q.includes('quarter')) return 'quarterly';
  if (q.includes('year') || q.includes('annual')) return 'yearly';
  if (prev) return prev;
  return 'all';
}

function detectIntent(q: string, prevTopic?: string): string {
  if (/\b(profit|margin|net income)\b/.test(q)) return 'profitability';
  if (/\b(owe|owed)\b/.test(q) || q.includes('artisan payment') || /\bwage(s)?\b/.test(q)) {
    return 'artisan_payments';
  }
  if (/\b(spent|spend|raw material|expense|expenses|procurement)\b/.test(q)) {
    if (/\b(low|stock|shortage)\b/.test(q)) return 'low_stock';
    return 'expenses';
  }
  if (q.includes('low stock') || /\b(stock|shortage|inventory)\b/.test(q)) {
    return 'low_stock';
  }
  if (/\b(customer|customers|client|clients|contribute)\b/.test(q)) return 'top_customers';
  if (
    /\bproduct(s)?\b/.test(q) &&
    /\b(poor|poorly|low|lowest|declin|slow|underperform|least|worst)\b/.test(q)
  ) {
    return 'poor_products';
  }
  if (/\bproduct(s)?\b/.test(q) && /\b(revenue|selling|top|highest|most)\b/.test(q)) {
    return 'top_products';
  }
  if (q.includes('pending order') || q.includes('order value')) return 'pending_orders';
  if (/\b(delay|delayed|slow|slowed|risk|why|bottleneck|bottlenecks)\b/.test(q)) {
    return 'delay_and_bottlenecks';
  }
  if (/\b(cluster|clusters|transfer|capacity)\b/.test(q)) return 'cluster_performance';
  if (/\b(quarter|quarterly|perform|performance|overview|summary)\b/.test(q)) {
    return 'executive_performance';
  }
  if (/\b(sale|sales|revenue|growth|month|monthly)\b/.test(q)) {
    return 'sales_summary';
  }
  // Contextual follow-up support
  if (
    prevTopic &&
    /\b(that|those|which|detail|details|more|action|actions)\b/.test(q)
  ) {
    return prevTopic;
  }
  return 'executive_performance';
}

async function buildRecommendations(
  organizationId: string,
  analytics: Awaited<ReturnType<typeof getOwnerBusinessAnalytics>>
): Promise<BusinessRecommendation[]> {
  const recs: BusinessRecommendation[] = [];
  const orgObjId = new Types.ObjectId(organizationId);

  // Check delayed/at-risk orders + cluster capacity imbalance
  const atRisk = analytics.operations.atRiskOrders;
  const overloadedClusters = analytics.clusters.filter(
    (c) => c.utilizationPct >= 80 || c.delayedBatches > 0 || c.availableCapacity < 200
  );
  const spareClusters = analytics.clusters.filter((c) => c.availableCapacity >= 300);

  if (atRisk.length > 0) {
    const evidenceParts = [`${atRisk.length} order(s) flagged at deadline or material risk (${atRisk.slice(0, 3).map((o) => o.orderNumber).join(', ')}).`];
    const actions = ['Review the allocation of pending quantities', 'Review the affected deadlines'];

    if (overloadedClusters.length > 0 && spareClusters.length > 0) {
      // Check skill match in spare cluster
      const artisansInSpare = await Artisan.find({
        organizationId: orgObjId,
        clusterName: spareClusters[0].clusterName,
        availability: 'available',
      }).lean();
      const skillCount = await ArtisanSkill.countDocuments({
        organizationId: orgObjId,
        artisanId: { $in: artisansInSpare.map((a) => a._id) },
      });

      evidenceParts.push(
        `${overloadedClusters[0].clusterName} has ${overloadedClusters[0].delayedBatches} delayed batch(es) and ${overloadedClusters[0].utilizationPct}% capacity utilization, whereas ${spareClusters[0].clusterName} has ${spareClusters[0].availableCapacity.toLocaleString('en-IN')} units of available capacity (${artisansInSpare.length} active artisans, ${skillCount} verified skill records).`
      );
      actions.splice(1, 0, `Consider transferring eligible work to ${spareClusters[0].clusterName}`);
    }

    recs.push({
      title: 'Production Delay & Cluster Rebalancing Opportunity',
      severity: 'danger',
      evidence: evidenceParts.join(' '),
      suggestedActions: actions,
      requiresConfirmation: true,
    });
  }

  // Inventory shortage recommendation
  const lowItems = analytics.inventory.lowStockItems;
  if (lowItems.length > 0) {
    recs.push({
      title: 'Raw Material Replenishment Needed',
      severity: 'warning',
      evidence: `${lowItems.length} material(s) are below safety threshold or predicted short against active orders: ${lowItems.map((i) => `${i.name} (${i.availableQuantity} ${i.unit} avail, min ${i.minimumStockLevel})`).join('; ')}.`,
      suggestedActions: [
        'Create purchase requests in Inventory & Procurement',
        'Verify supplier lead times against affected order deadlines',
      ],
      requiresConfirmation: true,
    });
  }

  // Cash collection / pending artisan liability recommendation
  if (analytics.finance.outstandingCustomerPayments > 0) {
    recs.push({
      title: 'Receivables & Working Capital Follow-Up',
      severity: 'info',
      evidence: `${inr(analytics.finance.outstandingCustomerPayments)} in customer receivables remains uncollected while ${inr(analytics.finance.artisanWagesPending)} in artisan payouts is pending.`,
      suggestedActions: [
        'Follow up on partially paid customer invoices',
        'Settle verified artisan payouts from incoming milestone receipts',
      ],
      requiresConfirmation: true,
    });
  }

  return recs;
}

export async function runBusinessChatQuery(req: BusinessChatRequest): Promise<BusinessChatResponse> {
  const q = req.question.trim().toLowerCase();
  const granularity = detectGranularity(q, req.granularity, req.context?.lastGranularity);
  const intent = detectIntent(q, req.context?.lastTopic);

  // If Super Admin asks without specifying an organization, aggregate authorized approved organizations or pick first
  let targetOrgId = req.organizationId;
  if (!targetOrgId && req.role === 'super_admin') {
    const approvedOrgs = await Organization.find({ status: 'approved' }).sort({ createdAt: 1 }).lean();
    if (approvedOrgs.length === 0) {
      return {
        intent,
        answer: 'No approved organizations are currently registered on the platform.',
        timePeriod: 'All Recorded History',
        calculationBasis: 'Platform organization registry',
        metrics: [],
        recommendations: [],
        missingDataNotes: ['No approved organizations exist in the database.'],
        context: { lastTopic: intent, lastGranularity: granularity },
        groundedInOrganizationId: 'platform',
        generatedAt: new Date().toISOString(),
      };
    }
    targetOrgId = String(approvedOrgs[0]._id);
  }

  if (!targetOrgId) {
    throw new Error('Organization context is required for Business Intelligence queries');
  }

  const analytics = await getOwnerBusinessAnalytics(targetOrgId, {
    granularity,
    startDate: req.startDate,
    endDate: req.endDate,
  });

  const recommendations = await buildRecommendations(targetOrgId, analytics);
  const missingDataNotes: string[] = [];
  if (!analytics.finance.hasSufficientCostData) {
    missingDataNotes.push(
      'Some orders lack complete actual expense vouchers; BOM + labor/packaging estimates are shown transparently alongside recorded expenses.'
    );
  }

  let answer = '';
  let calculationBasis = '';
  let metrics: { label: string; value: string; subtext?: string }[] = [];
  let table: { columns: string[]; rows: (string | number)[][] } | undefined;

  switch (intent) {
    case 'sales_summary': {
      const s = analytics.sales;
      answer = `For ${analytics.timePeriod.label}, total non-cancelled sales are ${inr(s.totalSales)} across ${s.validOrdersCount} orders (Average Order Value: ${inr(s.averageOrderValue)}). Compared to the previous period (${inr(s.previousPeriodSales)}), sales growth is ${s.salesGrowthPct >= 0 ? '+' : ''}${s.salesGrowthPct}%. Enterprise bulk orders contributed ${inr(s.enterpriseSales.revenue)} (${s.enterpriseSales.count} orders) and individual orders contributed ${inr(s.individualSales.revenue)} (${s.individualSales.count} orders).`;
      calculationBasis = `Sum of totalAmount for non-cancelled orders created within ${analytics.timePeriod.label}, compared against prior equivalent window.`;
      metrics = [
        { label: 'Total Sales', value: inr(s.totalSales), subtext: `${s.validOrdersCount} valid orders` },
        { label: 'Previous Period', value: inr(s.previousPeriodSales), subtext: `Growth: ${s.salesGrowthPct}%` },
        { label: 'Avg Order Value', value: inr(s.averageOrderValue) },
        { label: 'Cancelled Orders', value: String(s.cancelledOrders.count), subtext: inr(s.cancelledOrders.value) },
      ];
      table = {
        columns: ['Period', 'Total Revenue', 'Bulk Revenue', 'Individual Revenue', 'Orders'],
        rows: s.trends.map((t) => [t.period, inr(t.revenue), inr(t.bulkRevenue), inr(t.individualRevenue), t.ordersCount]),
      };
      break;
    }

    case 'top_products': {
      const top = analytics.products.slice(0, 5);
      const leader = top[0];
      answer = leader
        ? `For ${analytics.timePeriod.label}, the top revenue-generating product is ${leader.name} (${leader.sku}) with ${inr(leader.revenue)} across ${leader.unitsSold.toLocaleString('en-IN')} units sold.`
        : `No product sales were recorded in ${analytics.timePeriod.label}.`;
      calculationBasis = 'Aggregated non-cancelled Order quantities and totalAmount grouped by Product SKU.';
      metrics = top.slice(0, 3).map((p) => ({
        label: p.name,
        value: inr(p.revenue),
        subtext: `${p.unitsSold.toLocaleString('en-IN')} units • ${p.ordersCount} orders`,
      }));
      table = {
        columns: ['Product', 'SKU', 'Units Sold', 'Revenue', 'Orders'],
        rows: analytics.products.map((p) => [p.name, p.sku, p.unitsSold, inr(p.revenue), p.ordersCount]),
      };
      break;
    }

    case 'poor_products': {
      const sortedAsc = [...analytics.products].sort((a, b) => a.revenue - b.revenue);
      const lagging = sortedAsc.slice(0, 5);
      const bottom = lagging[0];
      answer = bottom
        ? `For ${analytics.timePeriod.label}, the lowest-performing product is ${bottom.name} (${bottom.sku}) with ${inr(bottom.revenue)} revenue across ${bottom.unitsSold.toLocaleString('en-IN')} unit(s) and ${bottom.ordersCount} order(s). Consider shifting active artisan capacity toward faster-moving SKUs or reviewing pricing/catalog visibility.`
        : `No product catalog records were found for ${analytics.timePeriod.label}.`;
      calculationBasis = 'Sorted non-cancelled Order revenue and units sold in ascending order across organization SKUs.';
      metrics = lagging.slice(0, 3).map((p) => ({
        label: p.name,
        value: inr(p.revenue),
        subtext: `${p.unitsSold.toLocaleString('en-IN')} units • ${p.ordersCount} orders`,
      }));
      table = {
        columns: ['Product', 'SKU', 'Units Sold', 'Revenue', 'Orders'],
        rows: lagging.map((p) => [p.name, p.sku, p.unitsSold, inr(p.revenue), p.ordersCount]),
      };
      break;
    }

    case 'top_customers': {
      const top = analytics.customers.slice(0, 5);
      const leader = top[0];
      answer = leader
        ? `For ${analytics.timePeriod.label}, your highest-contributing customer is ${leader.name} (${leader.type}) at ${inr(leader.revenue)} across ${leader.ordersCount} order(s).`
        : `No customer sales were recorded in ${analytics.timePeriod.label}.`;
      calculationBasis = 'Aggregated non-cancelled Order values grouped by Customer.';
      metrics = top.slice(0, 3).map((c) => ({
        label: c.name,
        value: inr(c.revenue),
        subtext: `${c.type} • ${c.units.toLocaleString('en-IN')} units`,
      }));
      table = {
        columns: ['Customer', 'Segment', 'Orders', 'Units', 'Revenue'],
        rows: top.map((c) => [c.name, c.type, c.ordersCount, c.units, inr(c.revenue)]),
      };
      break;
    }

    case 'pending_orders': {
      const op = analytics.operations;
      answer = `You currently have ${op.pendingOrdersCount} active/pending orders (not yet completed or cancelled) with a total order value of ${inr(op.pendingOrderValue)}. ${op.delayedOrdersCount} order(s) are already past deadline.`;
      calculationBasis = 'Sum of totalAmount across all organization orders where status is not completed or cancelled.';
      metrics = [
        { label: 'Pending Order Value', value: inr(op.pendingOrderValue), subtext: `${op.pendingOrdersCount} open orders` },
        { label: 'Delayed Orders', value: String(op.delayedOrdersCount) },
        { label: 'At-Risk Orders', value: String(op.atRiskOrders.length) },
        { label: 'Outstanding Receivables', value: inr(analytics.finance.outstandingCustomerPayments) },
      ];
      break;
    }

    case 'expenses': {
      const f = analytics.finance;
      answer = `For ${analytics.timePeriod.label}, raw material procurement spend is ${inr(f.procurementCosts)}, artisan wages paid are ${inr(f.artisanWagesPaid)} (with ${inr(f.artisanWagesPending)} pending), and operational expenses are ${inr(f.operationalExpenses)}. Total recorded cost & wage commitments equal ${inr(f.recordedExpenses)}.`;
      calculationBasis = 'Sum of Purchase Orders (non-cancelled), artisan outbound payments, and operational expense vouchers.';
      metrics = [
        { label: 'Raw Material Spend', value: inr(f.procurementCosts) },
        { label: 'Artisan Wages (Paid)', value: inr(f.artisanWagesPaid), subtext: `Pending: ${inr(f.artisanWagesPending)}` },
        { label: 'Operational Expenses', value: inr(f.operationalExpenses) },
        { label: 'Total Recorded Expenses', value: inr(f.recordedExpenses) },
      ];
      break;
    }

    case 'profitability': {
      const f = analytics.finance;
      answer = `For ${analytics.timePeriod.label}, Total Revenue is ${inr(f.totalRevenue)} (Cash Received: ${inr(f.cashReceived)}, Outstanding Receivables: ${inr(f.outstandingCustomerPayments)}). Recorded Expenses + Pending Artisan Liabilities total ${inr(f.recordedExpenses)}, and BOM + Labor/Packaging Estimated Production Costs are ${inr(f.productionCostsEstimated)}. Estimated Net Profit (strictly Revenue minus costs, never reported as revenue) is ${inr(f.estimatedNetProfit)}.`;
      calculationBasis = f.profitCalculationBasis;
      metrics = [
        { label: 'Total Revenue', value: inr(f.totalRevenue), subtext: `Cash received: ${inr(f.cashReceived)}` },
        { label: 'Recorded Expenses', value: inr(f.recordedExpenses) },
        { label: 'Est. Production Cost', value: inr(f.productionCostsEstimated) },
        { label: 'Estimated Net Profit', value: inr(f.estimatedNetProfit), subtext: f.hasSufficientCostData ? 'Full cost data' : 'Includes BOM estimates' },
      ];
      break;
    }

    case 'artisan_payments': {
      const f = analytics.finance;
      answer = `You currently owe ${inr(f.artisanWagesPending)} in pending/approved artisan wage payments. ${inr(f.artisanWagesPaid)} has already been paid during ${analytics.timePeriod.label}.`;
      calculationBasis = 'Sum of outbound artisan Payment records with status pending or approved.';
      metrics = [
        { label: 'Owed to Artisans', value: inr(f.artisanWagesPending) },
        { label: 'Paid to Artisans', value: inr(f.artisanWagesPaid) },
      ];
      break;
    }

    case 'low_stock': {
      const low = analytics.inventory.lowStockItems;
      answer =
        low.length > 0
          ? `${low.length} raw material(s) are currently low or predicted to run short against upcoming orders: ${low.map((i) => `${i.name} (${i.availableQuantity} ${i.unit} available vs ${i.minimumStockLevel} min, ${i.upcomingOrderDemand} upcoming demand)`).join('; ')}.`
          : `All ${analytics.inventory.totalMaterials} raw materials are sufficiently stocked above minimum levels.`;
      calculationBasis = 'RawMaterial.availableQuantity compared against minimumStockLevel and unfulfilled BOM requirements of open orders.';
      metrics = [
        { label: 'Low / At-Risk Materials', value: String(low.length) },
        { label: 'Total Tracked Materials', value: String(analytics.inventory.totalMaterials) },
      ];
      table = {
        columns: ['Material', 'Available', 'Reserved', 'Min Level', 'Upcoming Demand'],
        rows: analytics.inventory.items.map((i) => [
          i.name,
          `${i.availableQuantity} ${i.unit}`,
          `${i.reservedQuantity} ${i.unit}`,
          `${i.minimumStockLevel} ${i.unit}`,
          `${i.upcomingOrderDemand} ${i.unit}`,
        ]),
      };
      break;
    }

    case 'delay_and_bottlenecks': {
      const op = analytics.operations;
      const overloaded = analytics.clusters.filter((c) => c.delayedBatches > 0 || c.utilizationPct >= 80);
      const spare = analytics.clusters.filter((c) => c.availableCapacity > 0).sort((a, b) => b.availableCapacity - a.availableCapacity);
      const low = analytics.inventory.lowStockItems;

      const reasons: string[] = [];
      if (op.delayedOrdersCount > 0) reasons.push(`${op.delayedOrdersCount} order(s) have passed their delivery deadline`);
      if (op.production.delayedBatchesCount > 0) reasons.push(`${op.production.delayedBatchesCount} production batch(es) are overdue`);
      if (overloaded.length > 0) reasons.push(`cluster bottleneck in ${overloaded.map((c) => `${c.clusterName} (${c.utilizationPct}% utilized, ${c.delayedBatches} delayed batches)`).join(', ')}`);
      if (low.length > 0) reasons.push(`${low.length} raw material shortage risk(s) (${low.map((m) => m.name).join(', ')})`);

      answer =
        reasons.length > 0
          ? `Production & deadline bottlenecks identified for ${analytics.timePeriod.label}: ${reasons.join('; ')}.` +
            (spare.length > 0
              ? ` Spare capacity is available in ${spare[0].clusterName} (${spare[0].availableCapacity.toLocaleString('en-IN')} units available, avg rating ${spare[0].averageRating}/100).`
              : '')
          : `No delayed orders or overdue batches are currently recorded in ${analytics.timePeriod.label}.`;

      calculationBasis = 'Cross-checked open Order deadlines, ProductionBatch expectedCompletionDate, cluster capacity utilization, and RawMaterial shortages.';
      metrics = [
        { label: 'Delayed Orders', value: String(op.delayedOrdersCount) },
        { label: 'At-Risk Orders', value: String(op.atRiskOrders.length) },
        { label: 'Delayed Batches', value: String(op.production.delayedBatchesCount) },
        { label: 'Low-Stock Alerts', value: String(low.length) },
      ];
      table = {
        columns: ['Cluster', 'Artisans', 'Avail Capacity', 'Utilization', 'Delayed Batches', 'QA Pass'],
        rows: analytics.clusters.map((c) => [
          c.clusterName,
          c.artisanCount,
          c.availableCapacity,
          `${c.utilizationPct}%`,
          c.delayedBatches,
          `${c.qualityPassRate}%`,
        ]),
      };
      break;
    }

    case 'cluster_performance': {
      const best = analytics.clusters[0];
      answer = best
        ? `For ${analytics.timePeriod.label}, ${best.clusterName} leads cluster performance with ${best.completedUnits.toLocaleString('en-IN')} completed units, ${best.qualityPassRate}% quality pass rate, and an average artisan rating of ${best.averageRating}/100.`
        : 'No artisan clusters are registered yet.';
      calculationBasis = 'ProductionBatch verified outputs, QualityInspection acceptance rates, and Artisan ratings grouped by clusterName.';
      metrics = analytics.clusters.slice(0, 4).map((c) => ({
        label: c.clusterName,
        value: `${c.completedUnits.toLocaleString('en-IN')} units`,
        subtext: `QA: ${c.qualityPassRate}% • Rating: ${c.averageRating}/100 • Avail Cap: ${c.availableCapacity}`,
      }));
      table = {
        columns: ['Cluster', 'Active Artisans', 'Completed', 'Pending', 'QA Pass %', 'Avg Rating'],
        rows: analytics.clusters.map((c) => [
          c.clusterName,
          `${c.activeArtisans}/${c.artisanCount}`,
          c.completedUnits,
          c.pendingUnits,
          `${c.qualityPassRate}%`,
          c.averageRating,
        ]),
      };
      break;
    }

    default: {
      const s = analytics.sales;
      const f = analytics.finance;
      const op = analytics.operations;
      answer = `Business performance for ${analytics.timePeriod.label}: Revenue is ${inr(f.totalRevenue)} (${s.validOrdersCount} orders, growth ${s.salesGrowthPct >= 0 ? '+' : ''}${s.salesGrowthPct}%), Cash Received is ${inr(f.cashReceived)}, Recorded Expenses are ${inr(f.recordedExpenses)}, and Estimated Net Profit is ${inr(f.estimatedNetProfit)}. Production efficiency stands at ${op.production.efficiencyPct}% with ${op.production.qualityPassRate}% quality pass rate.`;
      calculationBasis = 'Central Analytics Engine combining Order, Payment, PurchaseOrder, ProductionBatch, and QualityInspection collections.';
      metrics = [
        { label: 'Total Revenue', value: inr(f.totalRevenue), subtext: `Growth: ${s.salesGrowthPct}%` },
        { label: 'Est. Net Profit', value: inr(f.estimatedNetProfit), subtext: `Expenses: ${inr(f.recordedExpenses)}` },
        { label: 'Pending Order Value', value: inr(op.pendingOrderValue), subtext: `${op.pendingOrdersCount} open` },
        { label: 'Quality Pass Rate', value: `${op.production.qualityPassRate}%`, subtext: `Eff: ${op.production.efficiencyPct}%` },
      ];
    }
  }

  return {
    intent,
    answer,
    timePeriod: analytics.timePeriod.label,
    calculationBasis,
    metrics,
    table,
    recommendations,
    missingDataNotes,
    context: {
      lastTopic: intent,
      lastGranularity: granularity,
    },
    groundedInOrganizationId: targetOrgId,
    generatedAt: new Date().toISOString(),
  };
}
