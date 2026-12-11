import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { AddressInfo } from 'node:net';
import { connectDatabase, disconnectDatabase } from '../src/config/db';
import { createApp } from '../src/app';
import { seedIfEmpty } from '../src/seed/seedData';
import { Order } from '../src/models/Order';
import { Artisan } from '../src/models/Artisan';

process.env.NODE_ENV = 'test';
process.env.FORCE_IN_MEMORY_DB = 'true';

let server: http.Server;
let baseUrl: string;

async function api(
  method: string,
  path: string,
  token?: string | null,
  body?: unknown
): Promise<{ status: number; data: any }> {
  const res = await fetch(`${baseUrl}/api${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data: any = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { raw: text };
  }
  return { status: res.status, data };
}

before(async () => {
  await connectDatabase();
  await seedIfEmpty();
  const app = createApp();
  server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address() as AddressInfo;
  baseUrl = `http://127.0.0.1:${addr.port}`;
});

after(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await disconnectDatabase();
});

test('Workflow B: Rating-Based Bulk Order Allocation Engine (10,000 units, skills & capacity constraints)', async () => {
  const login = await api('POST', '/auth/login', null, {
    email: 'owner@kavericrafts.in',
    password: 'Demo@123',
  });
  assert.equal(login.status, 200);
  const ownerToken = login.data.token;

  const bo1 = await Order.findOne({ orderNumber: 'BO-001' }).lean();
  assert.ok(bo1, 'Seeded BO-001 must exist');

  // Preview Rating-Based Bulk Allocation
  const preview = await api('POST', '/allocation/preview', ownerToken, {
    orderId: String(bo1._id),
  });
  assert.equal(preview.status, 200);
  assert.equal(preview.data.totalOrderQuantity, 10000);
  assert.equal(preview.data.capacitySufficient, true);
  assert.equal(preview.data.totalAllocatedQuantity, 10000);

  // Valliappan (missing 'Textile Weaving') must be excluded
  assert.ok(
    preview.data.excludedArtisans.some((e: any) => e.name.includes('Valliappan')),
    'Artisan without required skill must be excluded'
  );

  // Check every allocation respects capacity and total === 10000
  let sumAlloc = 0;
  for (const row of preview.data.allocations) {
    assert.ok(
      row.recommendedQuantity <= row.availableCapacity,
      `Allocated ${row.recommendedQuantity} exceeded capacity ${row.availableCapacity}`
    );
    sumAlloc += row.recommendedQuantity;
  }
  assert.equal(sumAlloc, 10000);

  // Test Manual Override + Recalculate preserving constraints
  const firstArtisan = preview.data.allocations[0];
  const recalc = await api('POST', '/allocation/preview', ownerToken, {
    orderId: String(bo1._id),
    manualOverrides: [
      { artisanId: firstArtisan.artisanId, quantity: 2500, locked: true },
    ],
  });
  assert.equal(recalc.status, 200);
  assert.equal(recalc.data.totalAllocatedQuantity, 10000);
  const lockedRow = recalc.data.allocations.find(
    (a: any) => a.artisanId === firstArtisan.artisanId
  );
  assert.equal(lockedRow.recommendedQuantity, 2500);
  assert.equal(lockedRow.isManualOverride, true);

  // Approve Allocation -> creates ProductionPlan, Batches, Assignments with ratingSnapshot
  const approve = await api('POST', '/allocation/approve', ownerToken, {
    orderId: String(bo1._id),
    allocations: recalc.data.allocations.map((a: any) => ({
      artisanId: a.artisanId,
      quantity: a.recommendedQuantity,
      isManualOverride: a.isManualOverride,
      overrideReason: a.isManualOverride ? 'Priority lead cluster assignment' : '',
    })),
  });
  assert.equal(approve.status, 201);
  assert.equal(approve.data.order.status, 'in_production');
  assert.ok(approve.data.batches.length >= 4);
  assert.equal(approve.data.assignments[0].algorithmVersion, 'v1.0-weighted-capacity');
  assert.ok(approve.data.assignments[0].ratingSnapshot > 0);
});

test('Workflow A + C: Individual Order End-to-End, Quality Gate, Payment Rule & Rating Recalculation', async () => {
  const ownerLogin = await api('POST', '/auth/login', null, {
    email: 'owner@kavericrafts.in',
    password: 'Demo@123',
  });
  const supLogin = await api('POST', '/auth/login', null, {
    email: 'supervisor@kavericrafts.in',
    password: 'Demo@123',
  });
  const artLogin = await api('POST', '/auth/login', null, {
    email: 'artisan@kavericrafts.in',
    password: 'Demo@123',
  });

  const ownerToken = ownerLogin.data.token;
  const supToken = supLogin.data.token;
  const artToken = artLogin.data.token;

  // Create customer & product lookup
  const custRes = await api('POST', '/customers', ownerToken, {
    name: 'Kalaivani Individual Test',
    type: 'individual',
    phone: '+919999888777',
    address: '22 East Main St, Thanjavur',
  });
  assert.equal(custRes.status, 201);

  const prodRes = await api('GET', '/inventory/products', ownerToken);
  const product = prodRes.data.products[0];

  // Create individual order for 20 units
  const ordRes = await api('POST', '/orders', ownerToken, {
    orderType: 'individual',
    customerId: custRes.data.customer._id,
    productId: product._id,
    quantity: 20,
    deliveryDeadline: new Date(Date.now() + 7 * 86400000).toISOString(),
    deliveryLocation: '22 East Main St, Thanjavur',
  });
  assert.equal(ordRes.status, 201);
  const orderId = ordRes.data.order._id;

  // Confirm order (reserves raw materials)
  const confirmRes = await api('POST', `/orders/${orderId}/confirm`, ownerToken);
  assert.equal(confirmRes.status, 200);
  assert.equal(confirmRes.data.order.materialReservationStatus, 'reserved');

  // Create production batch assigned to Selvi (artisan@kavericrafts.in)
  const selvi = await Artisan.findOne({ artisanCode: 'ART-001' }).lean();
  assert.ok(selvi);
  const ratingBefore = selvi.currentRating;

  const batchRes = await api('POST', '/production/batches', supToken, {
    orderId,
    artisanId: String(selvi._id),
    allocatedQuantity: 20,
    expectedCompletionDate: new Date(Date.now() + 5 * 86400000).toISOString(),
  });
  assert.equal(batchRes.status, 201);
  const batchId = batchRes.data.batch._id;

  // Artisan views tasks & submits 20 completed units
  const tasksRes = await api('GET', '/artisan-portal/tasks', artToken);
  assert.equal(tasksRes.status, 200);
  const myTask = tasksRes.data.tasks.find((t: any) => String(t.batchId._id) === String(batchId));
  assert.ok(myTask, 'Artisan must see their own new assignment');

  const acceptRes = await api('POST', `/artisan-portal/tasks/${myTask._id}/accept`, artToken);
  assert.equal(acceptRes.status, 200);

  const progRes = await api('POST', `/artisan-portal/tasks/${myTask._id}/progress`, artToken, {
    completedQuantity: 20,
    submitForVerification: true,
  });
  assert.equal(progRes.status, 200);

  // Supervisor verifies 20 units
  const verifyRes = await api('POST', `/production/batches/${batchId}/verify`, supToken, {
    verifiedQuantity: 20,
  });
  assert.equal(verifyRes.status, 200);

  // Supervisor conducts Quality Inspection: 18 approved, 2 rejected
  const inspRes = await api('POST', '/quality', supToken, {
    batchId,
    inspectedQuantity: 20,
    approvedQuantity: 18,
    rejectedQuantity: 2,
    defectCategory: 'Minor Finish',
    defectSeverity: 'minor',
    finalDecision: 'approved',
    supervisorFeedbackScore: 92,
  });
  assert.equal(inspRes.status, 201);
  assert.equal(inspRes.data.updatedRating.overallRating > 0, true);
  assert.notEqual(inspRes.data.updatedRating.overallRating, ratingBefore);

  // Business Rule 13: Dispatch exceeding approvedQuantity (18) MUST FAIL
  const badShip = await api('POST', '/logistics/shipments', supToken, {
    orderId,
    quantity: 19,
    deliveryLocation: '22 East Main St, Thanjavur',
    transporterName: 'Local Courier',
    dispatchDate: new Date().toISOString(),
    expectedDeliveryDate: new Date(Date.now() + 2 * 86400000).toISOString(),
  });
  assert.equal(badShip.status, 400);

  // Valid shipment of 18 units succeeds
  const goodShip = await api('POST', '/logistics/shipments', supToken, {
    orderId,
    quantity: 18,
    deliveryLocation: '22 East Main St, Thanjavur',
    transporterName: 'Local Courier',
    dispatchDate: new Date().toISOString(),
    expectedDeliveryDate: new Date(Date.now() + 2 * 86400000).toISOString(),
  });
  assert.equal(goodShip.status, 201);

  // Artisan payment generated strictly from 18 approved units
  const payRes = await api('POST', '/finance/artisan-payments', ownerToken, {
    batchId,
    paymentType: 'piece_rate',
    ratePerUnit: 55,
  });
  assert.equal(payRes.status, 201);
  assert.equal(payRes.data.payment.verifiedUnits, 18);
  assert.equal(payRes.data.payment.amount, 18 * 55);
});

test('Workflow D: Multi-Tenant Data Isolation, RBAC & Super Admin Governance', async () => {
  const org1Login = await api('POST', '/auth/login', null, {
    email: 'owner@kavericrafts.in',
    password: 'Demo@123',
  });
  const org2Login = await api('POST', '/auth/login', null, {
    email: 'owner@maduraiguild.in',
    password: 'Demo@123',
  });
  const artLogin = await api('POST', '/auth/login', null, {
    email: 'artisan@kavericrafts.in',
    password: 'Demo@123',
  });
  const superLogin = await api('POST', '/auth/login', null, {
    email: 'superadmin@kottrav.ai',
    password: 'Demo@123',
  });

  const org1Orders = await api('GET', '/orders', org1Login.data.token);
  const org2Orders = await api('GET', '/orders', org2Login.data.token);

  assert.ok(org1Orders.data.orders.some((o: any) => o.orderNumber === 'BO-001'));
  assert.equal(
    org1Orders.data.orders.some((o: any) => o.orderNumber === 'BO-101'),
    false,
    'Org 1 must never see Org 2 orders'
  );
  assert.ok(org2Orders.data.orders.some((o: any) => o.orderNumber === 'BO-101'));

  // Direct cross-tenant resource ID fetch must fail with 404
  const org2OrderId = org2Orders.data.orders[0]._id;
  const crossRead = await api('GET', `/orders/${org2OrderId}`, org1Login.data.token);
  assert.equal(crossRead.status, 404);

  // Artisan cannot access admin orders or finance endpoints
  const artOrdersAttempt = await api('GET', '/orders', artLogin.data.token);
  assert.equal(artOrdersAttempt.status, 403);
  const artFinanceAttempt = await api('GET', '/finance/summary', artLogin.data.token);
  assert.equal(artFinanceAttempt.status, 403);

  // Super Admin can view all organizations
  const platformRes = await api('GET', '/organizations/platform/overview', superLogin.data.token);
  assert.equal(platformRes.status, 200);
  assert.ok(platformRes.data.organizations.length >= 2);
});

test('Owner Business Intelligence & Controlled AI Business Chatbot (Financial separation, dates, follow-up, RBAC)', async () => {
  const ownerLogin = await api('POST', '/auth/login', null, {
    email: 'owner@kavericrafts.in',
    password: 'Demo@123',
  });
  const chLogin = await api('POST', '/auth/login', null, {
    email: 'clusterhead@kavericrafts.in',
    password: 'Demo@123',
  });
  const artLogin = await api('POST', '/auth/login', null, {
    email: 'artisan@kavericrafts.in',
    password: 'Demo@123',
  });

  const ownerToken = ownerLogin.data.token;
  const chToken = chLogin.data.token;
  const artToken = artLogin.data.token;

  // Owner BI overview with date granularity
  const ownerOverview = await api('GET', '/analytics/owner/overview?granularity=monthly', ownerToken);
  assert.equal(ownerOverview.status, 200);
  assert.ok(ownerOverview.data.finance.totalRevenue > 0);
  // Revenue must NOT blindly equal Estimated Net Profit
  assert.notEqual(
    ownerOverview.data.finance.totalRevenue,
    ownerOverview.data.finance.estimatedNetProfit
  );
  assert.ok(ownerOverview.data.clusters.length >= 3);

  // Cluster Head & Artisan MUST be blocked from Owner Dashboard, Owner BI & Business Chatbot
  const ownerDashRes = await api('GET', '/analytics/dashboard', ownerToken);
  assert.equal(ownerDashRes.status, 200);
  const chDashAttempt = await api('GET', '/analytics/dashboard', chToken);
  assert.equal(chDashAttempt.status, 403);
  const chOwnerAttempt = await api('GET', '/analytics/owner/overview', chToken);
  assert.equal(chOwnerAttempt.status, 403);
  const chChatAttempt = await api('POST', '/ai/business-chat', chToken, {
    question: 'What is my total profit?',
  });
  assert.equal(chChatAttempt.status, 403);
  const artChatAttempt = await api('POST', '/ai/business-chat', artToken, {
    question: 'What are my sales?',
  });
  assert.equal(artChatAttempt.status, 403);

  // Controlled AI Business Chatbot: Profitability & Delay Bottleneck + Follow-up
  const profitChat = await api('POST', '/ai/business-chat', ownerToken, {
    question: 'What is my total profit this month?',
  });
  assert.equal(profitChat.status, 200);
  assert.equal(profitChat.data.intent, 'profitability');
  assert.ok(profitChat.data.calculationBasis.length > 10);
  assert.ok(profitChat.data.answer.includes('Total Revenue'));
  assert.ok(profitChat.data.answer.includes('Estimated Net Profit'));

  const delayChat = await api('POST', '/ai/business-chat', ownerToken, {
    question: 'Why has production slowed down?',
    context: profitChat.data.context,
  });
  assert.equal(delayChat.status, 200);
  assert.equal(delayChat.data.intent, 'delay_and_bottlenecks');
  assert.ok(delayChat.data.recommendations.length >= 1);

  // Contextual follow-up
  const followUp = await api('POST', '/ai/business-chat', ownerToken, {
    question: 'Tell me more details about that',
    context: delayChat.data.context,
  });
  assert.equal(followUp.status, 200);
  assert.equal(followUp.data.intent, 'delay_and_bottlenecks');
});

test('Workforce & Cluster Head Analytics Dashboard (Cluster isolation, Rating breakdown, Pending/Overdue monitoring)', async () => {
  const chLogin = await api('POST', '/auth/login', null, {
    email: 'clusterhead@kavericrafts.in',
    password: 'Demo@123',
  });
  const mgrLogin = await api('POST', '/auth/login', null, {
    email: 'manager@kavericrafts.in',
    password: 'Demo@123',
  });
  const artLogin = await api('POST', '/auth/login', null, {
    email: 'artisan@kavericrafts.in',
    password: 'Demo@123',
  });

  const chToken = chLogin.data.token;
  const mgrToken = mgrLogin.data.token;
  const artToken = artLogin.data.token;

  // Cluster Head (Thanjavur East only) sees ONLY Thanjavur East artisans
  const chOverview = await api('GET', '/analytics/cluster/overview', chToken);
  assert.equal(chOverview.status, 200);
  assert.deepEqual(chOverview.data.scope.allowedClusters, ['Thanjavur East']);
  assert.ok(chOverview.data.artisans.length > 0);
  for (const a of chOverview.data.artisans) {
    assert.equal(a.clusterName, 'Thanjavur East');
    // Verify transparent 5-parameter weighted rating breakdown sums cleanly
    const weightedSum = Number(
      a.weightedBreakdown.reduce((s: number, r: any) => s + r.weightedScore, 0).toFixed(2)
    );
    assert.ok(Math.abs(weightedSum - a.overallRating) <= 0.1);
  }

  // Cluster Head MUST be blocked from querying another cluster
  const chCrossCluster = await api(
    'GET',
    '/analytics/cluster/overview?cluster=Kumbakonam%20North',
    chToken
  );
  assert.equal(chCrossCluster.status, 403);

  // Manager sees all authorized clusters and can filter by pending/delayed
  const mgrOverview = await api('GET', '/analytics/cluster/overview', mgrToken);
  assert.equal(mgrOverview.status, 200);
  assert.ok(mgrOverview.data.scope.allowedClusters.length >= 3);
  assert.ok(mgrOverview.data.pendingWorkMonitoring.summary.delayed >= 1);

  // Artisan MUST be blocked from cluster dashboard
  const artAttempt = await api('GET', '/analytics/cluster/overview', artToken);
  assert.equal(artAttempt.status, 403);

  // Cluster Head can escalate an issue to Owner
  const escalateRes = await api('POST', '/analytics/cluster/escalate', chToken, {
    clusterName: 'Thanjavur East',
    batchNumber: 'BATCH-003',
    issueType: 'reallocation_request',
    message: 'Requesting capacity transfer to Kumbakonam North for overdue batch.',
  });
  assert.equal(escalateRes.status, 201);
});

test('Universal Role-Scoped Chatbot (/api/ai/chat) for Owner, Cluster Head, and Artisan (EN/TA)', async () => {
  // Unauthenticated access must fail with 401
  const unauthRes = await api('POST', '/ai/chat', null, {
    question: 'What are my sales?',
  });
  assert.equal(unauthRes.status, 401);

  const [ownerLogin, chLogin, artLogin] = await Promise.all([
    api('POST', '/auth/login', null, { email: 'owner@kavericrafts.in', password: 'Demo@123' }),
    api('POST', '/auth/login', null, { email: 'clusterhead@kavericrafts.in', password: 'Demo@123' }),
    api('POST', '/auth/login', null, { email: 'artisan@kavericrafts.in', password: 'Demo@123' }),
  ]);

  const ownerToken = ownerLogin.data.token;
  const chToken = chLogin.data.token;
  const artToken = artLogin.data.token;

  // Owner query uses Owner BI engine
  const ownerChat = await api('POST', '/ai/chat', ownerToken, {
    question: 'What is my total profit?',
    language: 'en',
  });
  assert.equal(ownerChat.status, 200);
  assert.ok(typeof ownerChat.data.answer === 'string' && ownerChat.data.answer.length > 0);
  assert.ok(Array.isArray(ownerChat.data.metrics));

  // Cluster Head query must remain strictly scoped to Thanjavur East cluster
  const chChat = await api('POST', '/ai/chat', chToken, {
    question: 'Show delayed work and cluster performance',
    language: 'en',
  });
  assert.equal(chChat.status, 200);
  assert.ok(chChat.data.answer.includes('Thanjavur East'));
  assert.ok(!chChat.data.answer.includes('Estimated Net Profit'));

  // Artisan query in English: self-only tasks/rating/earnings
  const artChatEn = await api('POST', '/ai/chat', artToken, {
    question: 'Show my tasks and earnings',
    language: 'en',
  });
  assert.equal(artChatEn.status, 200);
  assert.ok(typeof artChatEn.data.answer === 'string' && artChatEn.data.answer.length > 0);
  assert.ok(Array.isArray(artChatEn.data.metrics) && artChatEn.data.metrics.length > 0);
  assert.ok(!artChatEn.data.answer.includes('Estimated Net Profit'));

  // Artisan query in Tamil: localized response
  const artChatTa = await api('POST', '/ai/chat', artToken, {
    question: 'என் வேலைகள் மற்றும் வருமானம்',
    language: 'ta',
  });
  assert.equal(artChatTa.status, 200);
  assert.ok(typeof artChatTa.data.answer === 'string' && artChatTa.data.answer.length > 0);
  assert.ok(Array.isArray(artChatTa.data.metrics) && artChatTa.data.metrics.length > 0);
});

test('Kottravai Storefront Mock Webhook -> ERP Customer & B2B Bulk Order Intake + Idempotency + Auth Key', async () => {
  // Missing webhook key must fail with 401
  const noKeyRes = await fetch(`${baseUrl}/api/storefront/orders`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ orderType: 'individual' }),
  });
  assert.equal(noKeyRes.status, 401);

  const storefrontHeaders = {
    'Content-Type': 'application/json',
    'x-storefront-key': 'kottravai-storefront-dev-key',
  };

  // Trigger retail Customer order from Storefront Mock
  const custPayload = {
    externalOrderRef: 'WEB-TEST-901',
    orderType: 'individual',
    confirmImmediately: true,
    paidAmount: 340,
    paymentMethod: 'upi',
    customer: {
      name: 'Meera Sundar',
      type: 'individual',
      email: 'meera.sundar@example.in',
      phone: '+919840123456',
      address: '15 Adyar Bridge Road',
      city: 'Chennai',
      state: 'Tamil Nadu',
    },
    product: {
      sku: 'KOT002',
      name: 'Red & Black Lotus Design Statement Jhumka Earring',
      category: 'Handmade Jewellery',
      subcategory: 'Festival Wear',
      unitPrice: 170,
    },
    quantity: 2,
    deliveryLocation: '15 Adyar Bridge Road, Chennai',
  };

  const custRes = await fetch(`${baseUrl}/api/storefront/orders`, {
    method: 'POST',
    headers: storefrontHeaders,
    body: JSON.stringify(custPayload),
  });
  const custData: any = await custRes.json();
  assert.equal(custRes.status, 201);
  assert.equal(custData.deduplicated, false);
  assert.equal(custData.order.source, 'kottravai_storefront');
  assert.equal(custData.order.externalOrderRef, 'WEB-TEST-901');
  assert.equal(custData.order.paymentStatus, 'paid');

  // Idempotent retry returns 200 without duplicating order
  const retryRes = await fetch(`${baseUrl}/api/storefront/orders`, {
    method: 'POST',
    headers: storefrontHeaders,
    body: JSON.stringify(custPayload),
  });
  const retryData: any = await retryRes.json();
  assert.equal(retryRes.status, 200);
  assert.equal(retryData.deduplicated, true);
  assert.equal(String(retryData.order._id), String(custData.order._id));

  // Trigger B2B Bulk Order + Quotation from Storefront Mock
  const b2bPayload = {
    externalOrderRef: 'B2B-TEST-500',
    orderType: 'bulk',
    confirmImmediately: true,
    createQuotation: true,
    paidAmount: 22500,
    paymentMethod: 'bank_transfer',
    customer: {
      name: 'Verdant Corporate Gifting Pvt Ltd',
      type: 'corporate',
      contactPerson: 'Suresh Iyer',
      email: 'buying@verdantcorp.in',
      phone: '+919845778800',
      address: 'Tech Park Phase II, Bengaluru',
      city: 'Bengaluru',
      state: 'Karnataka',
    },
    product: {
      sku: 'KOT-COCO-101',
      name: 'Coconut Shell Tea Cup Pair',
      category: 'Coconut Shell Products',
      subcategory: null,
      unitPrice: 150,
    },
    quantity: 500,
    deliveryLocation: 'Whitefield Hub, Bengaluru',
  };

  const b2bRes = await fetch(`${baseUrl}/api/storefront/orders`, {
    method: 'POST',
    headers: storefrontHeaders,
    body: JSON.stringify(b2bPayload),
  });
  const b2bData: any = await b2bRes.json();
  assert.equal(b2bRes.status, 201);
  assert.equal(b2bData.order.orderType, 'bulk');
  assert.ok(b2bData.order.orderNumber.startsWith('BO-'));
  assert.ok(b2bData.quotation && b2bData.quotation.quotationNumber.startsWith('QT-'));

  // Verify ERP Owner sees both orders & notification
  const ownerLogin = await api('POST', '/auth/login', null, {
    email: 'owner@kavericrafts.in',
    password: 'Demo@123',
  });
  const erpOrders = await api('GET', '/orders', ownerLogin.data.token);
  assert.equal(erpOrders.status, 200);
  const refs = erpOrders.data.orders.map((o: any) => o.externalOrderRef);
  assert.ok(refs.includes('WEB-TEST-901'));
  assert.ok(refs.includes('B2B-TEST-500'));
});

test('Kottrav.ai AI Task Reminders for Cluster Head and Artisans (Cluster Isolation, Dispatch & EN/TA Self Reminders)', async () => {
  const [chLogin, mgrLogin, artLogin] = await Promise.all([
    api('POST', '/auth/login', null, { email: 'clusterhead@kavericrafts.in', password: 'Demo@123' }),
    api('POST', '/auth/login', null, { email: 'manager@kavericrafts.in', password: 'Demo@123' }),
    api('POST', '/auth/login', null, { email: 'artisan@kavericrafts.in', password: 'Demo@123' }),
  ]);

  const chToken = chLogin.data.token;
  const mgrToken = mgrLogin.data.token;
  const artToken = artLogin.data.token;

  // 1. Cluster Head gets cluster-scoped reminders & chatbot reminders
  const chReminders = await api('GET', '/ai/task-reminders', chToken);
  assert.equal(chReminders.status, 200);
  assert.ok(chReminders.data.roleScope.includes('Thanjavur East'));
  assert.ok(Array.isArray(chReminders.data.reminders));

  const chChatRem = await api('POST', '/ai/chat', chToken, {
    question: 'Show task reminders',
    language: 'en',
  });
  assert.equal(chChatRem.status, 200);
  assert.ok(Array.isArray(chChatRem.data.reminders));
  assert.ok(chChatRem.data.answer.includes('Thanjavur East'));

  // 2. Cluster Head sends reminders within Thanjavur East
  const chSendAll = await api('POST', '/ai/task-reminders/send', chToken, {
    sendAllPending: true,
  });
  assert.equal(chSendAll.status, 201);
  assert.deepEqual(chSendAll.data.clusterScope, ['Thanjavur East']);

  // Cluster Head MUST NOT be able to trigger reminder for a batch in Kumbakonam North
  const mgrOverview = await api('GET', '/analytics/cluster/overview', mgrToken);
  const kumbBatch = (mgrOverview.data.pendingWorkMonitoring.items || []).find(
    (w: any) => w.clusterName === 'Kumbakonam North' && w.monitoringStatus !== 'Completed'
  );
  if (kumbBatch) {
    const crossClusterSend = await api('POST', '/ai/task-reminders/send', chToken, {
      batchId: kumbBatch.batchId,
    });
    assert.equal(crossClusterSend.status, 404);
  }

  // 3. Manager sends reminder for Selvi Muthukumar (Kumbakonam North) -> Artisan sees it in reminders (EN & TA)
  if (kumbBatch) {
    const mgrSend = await api('POST', '/ai/task-reminders/send', mgrToken, {
      batchId: kumbBatch.batchId,
    });
    assert.equal(mgrSend.status, 201);
  }

  const artRemindersEn = await api('GET', '/ai/task-reminders?language=en', artToken);
  assert.equal(artRemindersEn.status, 200);
  assert.ok(Array.isArray(artRemindersEn.data.reminders) && artRemindersEn.data.reminders.length >= 1);

  const artRemindersTa = await api('GET', '/ai/task-reminders?language=ta', artToken);
  assert.equal(artRemindersTa.status, 200);
  assert.ok(artRemindersTa.data.roleScope.includes('நினைவூட்டல்'));

  const artChatRem = await api('POST', '/ai/chat', artToken, {
    question: 'My task reminders',
    language: 'en',
  });
  assert.equal(artChatRem.status, 200);
  assert.ok(Array.isArray(artChatRem.data.reminders));

  // Artisan MUST be blocked (403) from sending cluster reminders
  const artSendAttempt = await api('POST', '/ai/task-reminders/send', artToken, {
    sendAllPending: true,
  });
  assert.equal(artSendAttempt.status, 403);
});

test('Artisan Notifications (Scoped Feed, Safe Mark-All-Read Isolation) & Site-Wide Language Switch Persistence', async () => {
  const [ownerLogin, artLogin] = await Promise.all([
    api('POST', '/auth/login', null, { email: 'owner@kavericrafts.in', password: 'Demo@123' }),
    api('POST', '/auth/login', null, { email: 'artisan@kavericrafts.in', password: 'Demo@123' }),
  ]);

  const ownerToken = ownerLogin.data.token;
  const artToken = artLogin.data.token;

  const ownerBefore = await api('GET', '/notifications', ownerToken);
  assert.equal(ownerBefore.status, 200);
  const ownerUnreadBefore = ownerBefore.data.unreadCount;
  assert.ok(ownerUnreadBefore >= 1);

  const artBefore = await api('GET', '/notifications', artToken);
  assert.equal(artBefore.status, 200);
  assert.ok(Array.isArray(artBefore.data.notifications));

  // Artisan marks all their own notifications read
  const markAllRes = await api('POST', '/notifications/mark-all-read', artToken);
  assert.equal(markAllRes.status, 200);

  const artAfter = await api('GET', '/notifications', artToken);
  assert.equal(artAfter.data.unreadCount, 0);

  // CRITICAL: Owner's unread count must NOT be modified by Artisan's mark-all-read!
  const ownerAfter = await api('GET', '/notifications', ownerToken);
  assert.equal(ownerAfter.data.unreadCount, ownerUnreadBefore);

  // Language switch persistence for both Owner & Artisan
  const setTaOwner = await api('PATCH', '/auth/preferences', ownerToken, { languagePreference: 'ta' });
  assert.equal(setTaOwner.status, 200);
  const chatTaOwner = await api('POST', '/ai/chat', ownerToken, {
    question: 'What are my sales?',
    language: 'ta',
  });
  assert.equal(chatTaOwner.status, 200);
  assert.ok(chatTaOwner.data.roleScope.includes('உரிமையாளர்'));

  // Restore EN for Owner
  await api('PATCH', '/auth/preferences', ownerToken, { languagePreference: 'en' });
});

test('Audit Hardening: Quotation/BOM RBAC and Cluster Isolation in Production & Quality Endpoints', async () => {
  const [chLogin, artLogin] = await Promise.all([
    api('POST', '/auth/login', null, { email: 'clusterhead@kavericrafts.in', password: 'Demo@123' }),
    api('POST', '/auth/login', null, { email: 'artisan@kavericrafts.in', password: 'Demo@123' }),
  ]);

  const chToken = chLogin.data.token;
  const artToken = artLogin.data.token;

  // Artisans must be blocked from BOM pricing & quotation cost estimates
  const artProdAttempt = await api('GET', '/inventory/products', artToken);
  assert.equal(artProdAttempt.status, 403);

  const artEstAttempt = await api('GET', '/quotations/estimate?productId=000000000000000000000000&quantity=10', artToken);
  assert.equal(artEstAttempt.status, 403);

  // Cluster Head (Thanjavur East) must see ONLY Thanjavur East batches in /production/overview
  const chProd = await api('GET', '/production/overview', chToken);
  assert.equal(chProd.status, 200);
  for (const b of chProd.data.batches || []) {
    assert.equal(b.artisanId?.clusterName, 'Thanjavur East');
  }

  // Cluster Head must see ONLY Thanjavur East inspections in /quality
  const chQual = await api('GET', '/quality', chToken);
  assert.equal(chQual.status, 200);
  assert.ok(Array.isArray(chQual.data.inspections));
});
