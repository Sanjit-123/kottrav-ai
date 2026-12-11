import bcrypt from 'bcryptjs';
import { connectDatabase, disconnectDatabase } from '../config/db';
import { Organization } from '../models/Organization';
import { User } from '../models/User';
import { Customer } from '../models/Customer';
import { Supplier } from '../models/Supplier';
import { RawMaterial } from '../models/RawMaterial';
import { InventoryTransaction } from '../models/InventoryTransaction';
import { Product } from '../models/Product';
import { Artisan } from '../models/Artisan';
import { ArtisanSkill } from '../models/ArtisanSkill';
import { ArtisanRatingHistory } from '../models/ArtisanRatingHistory';
import { ArtisanAttendance } from '../models/ArtisanAttendance';
import { Order } from '../models/Order';
import { Quotation } from '../models/Quotation';
import { ProductionPlan } from '../models/ProductionPlan';
import { ProductionBatch } from '../models/ProductionBatch';
import { ArtisanAssignment } from '../models/ArtisanAssignment';
import { QualityInspection } from '../models/QualityInspection';
import { Payment } from '../models/Payment';
import { Invoice } from '../models/Invoice';
import { Shipment } from '../models/Shipment';
import { Notification } from '../models/Notification';
import { AuditLog } from '../models/AuditLog';

export async function seedIfEmpty(): Promise<boolean> {
  const existingOrgs = await Organization.countDocuments();
  if (existingOrgs > 0) {
    return false;
  }

  const passwordHash = await bcrypt.hash('Demo@123', 10);

  // 1. Super Admin
  const superAdmin = await User.create({
    name: 'Arvind Subramanian (Super Admin)',
    email: 'superadmin@kottrav.ai',
    phone: '+919000000001',
    passwordHash,
    role: 'super_admin',
    status: 'active',
  });

  // 2. Organization 1: Kaveri Eco Crafts Cluster (Primary Demo Organization)
  const org1 = await Organization.create({
    name: 'Kaveri Eco Crafts Cluster',
    organizationType: 'Artisan Manufacturing Collective',
    manufacturingCategory: 'Handwoven Palm & Bamboo Goods',
    location: 'Thanjavur, Tamil Nadu',
    contactEmail: 'owner@kavericrafts.in',
    contactPhone: '+919840111222',
    artisanCountEstimate: 45,
    productsManufactured: ['Palm Leaf Baskets', 'Handwoven Table Mats', 'Bamboo Storage Hampers'],
    status: 'approved',
    subscriptionTier: 'enterprise',
    clusters: ['Thanjavur East', 'Kumbakonam North', 'Trichy River Belt'],
  });

  const owner1 = await User.create({
    organizationId: org1._id,
    name: 'Meenakshi Sundaram',
    email: 'owner@kavericrafts.in',
    phone: '+919840111222',
    passwordHash,
    role: 'owner',
    status: 'active',
  });

  const supervisor1 = await User.create({
    organizationId: org1._id,
    name: 'Karthik Rajan',
    email: 'supervisor@kavericrafts.in',
    phone: '+919840111333',
    passwordHash,
    role: 'supervisor',
    status: 'active',
  });

  await User.create({
    organizationId: org1._id,
    name: 'Sathish Kumar (Cluster Head)',
    email: 'clusterhead@kavericrafts.in',
    phone: '+919840111444',
    passwordHash,
    role: 'cluster_head',
    assignedClusters: ['Thanjavur East'],
    status: 'active',
  });

  await User.create({
    organizationId: org1._id,
    name: 'Revathi Balasubramanian (Manager)',
    email: 'manager@kavericrafts.in',
    phone: '+919840111555',
    passwordHash,
    role: 'manager',
    assignedClusters: ['Thanjavur East', 'Kumbakonam North', 'Trichy River Belt'],
    status: 'active',
  });

  // Suppliers & Raw Materials for Org 1
  const sup1 = await Supplier.create({
    organizationId: org1._id,
    name: 'Cauvery Natural Fibers Co.',
    contactPerson: 'Senthil Nathan',
    phone: '+919443222111',
    email: 'sales@cauveryfibers.in',
    address: '14 Agro Industrial Estate, Karur, TN',
    categories: ['Palm Leaf', 'Natural Dye'],
    leadTimeDays: 4,
    rating: 4.8,
  });

  const sup2 = await Supplier.create({
    organizationId: org1._id,
    name: 'Nilgiri Eco Packaging & Twine',
    contactPerson: 'Priya Dharshini',
    phone: '+919443222999',
    email: 'orders@nilgiripack.in',
    address: '88 Mettupalayam Road, Coimbatore, TN',
    categories: ['Packaging', 'Cotton Thread'],
    leadTimeDays: 3,
    rating: 4.6,
  });

  const matPalm = await RawMaterial.create({
    organizationId: org1._id,
    materialCode: 'RM-001',
    name: 'Sun-Dried Palmyra Leaf Bundles',
    category: 'Natural Fiber',
    unit: 'kg',
    availableQuantity: 8500,
    reservedQuantity: 1200,
    minimumStockLevel: 1500,
    unitPurchasePrice: 45,
    supplierId: sup1._id,
    lastRestockedAt: new Date(),
  });

  const matDye = await RawMaterial.create({
    organizationId: org1._id,
    materialCode: 'RM-002',
    name: 'Organic Indigo & Turmeric Dye',
    category: 'Dyes & Finishes',
    unit: 'liters',
    availableQuantity: 420,
    reservedQuantity: 80,
    minimumStockLevel: 500, // Low stock intentionally for dashboard alert
    unitPurchasePrice: 180,
    supplierId: sup1._id,
    lastRestockedAt: new Date(),
  });

  const matTwine = await RawMaterial.create({
    organizationId: org1._id,
    materialCode: 'RM-003',
    name: 'Unbleached Cotton Binding Thread',
    category: 'Stitching',
    unit: 'spools',
    availableQuantity: 3200,
    reservedQuantity: 400,
    minimumStockLevel: 400,
    unitPurchasePrice: 28,
    supplierId: sup2._id,
    lastRestockedAt: new Date(),
  });

  await InventoryTransaction.create([
    {
      organizationId: org1._id,
      rawMaterialId: matPalm._id,
      type: 'add',
      quantity: 9700,
      previousAvailable: 0,
      newAvailable: 9700,
      previousReserved: 0,
      newReserved: 0,
      referenceType: 'manual',
      notes: 'Opening cluster stock',
      performedBy: owner1._id,
    },
    {
      organizationId: org1._id,
      rawMaterialId: matDye._id,
      type: 'add',
      quantity: 500,
      previousAvailable: 0,
      newAvailable: 500,
      previousReserved: 0,
      newReserved: 0,
      referenceType: 'manual',
      notes: 'Opening dye stock',
      performedBy: owner1._id,
    },
  ]);

  // Products with BOM
  const prodBasket = await Product.create({
    organizationId: org1._id,
    sku: 'PRD-001',
    name: 'Handwoven Palmyra Export Basket',
    category: 'Home Storage',
    description: 'Reinforced eco-friendly woven basket with natural dye trim',
    unitPrice: 240,
    requiredSkills: ['Textile Weaving', 'Finishing'],
    estimatedHoursPerUnit: 0.4,
    packagingCostPerUnit: 14,
    laborCostPerUnit: 55,
    billOfMaterials: [
      { rawMaterialId: matPalm._id, materialName: matPalm.name, quantityPerUnit: 0.4, unit: 'kg' },
      { rawMaterialId: matTwine._id, materialName: matTwine.name, quantityPerUnit: 0.1, unit: 'spools' },
    ],
  });

  const prodMat = await Product.create({
    organizationId: org1._id,
    sku: 'PRD-002',
    name: 'Indigo Palm Table Runner Set',
    category: 'Dining & Decor',
    description: 'Hand-dyed dining table runner with braided border',
    unitPrice: 185,
    requiredSkills: ['Textile Weaving', 'Painting'],
    estimatedHoursPerUnit: 0.3,
    packagingCostPerUnit: 10,
    laborCostPerUnit: 42,
    billOfMaterials: [
      { rawMaterialId: matPalm._id, materialName: matPalm.name, quantityPerUnit: 0.25, unit: 'kg' },
      { rawMaterialId: matDye._id, materialName: matDye.name, quantityPerUnit: 0.05, unit: 'liters' },
    ],
  });

  // Customers (Individual + Enterprise)
  const custEnt1 = await Customer.create({
    organizationId: org1._id,
    name: 'VanaLiving Sustainable Retail Pvt Ltd',
    type: 'retail',
    contactPerson: 'Nandini Rao',
    email: 'procurement@vanaliving.com',
    phone: '+919845098450',
    address: '42 Indiranagar 100ft Rd, Bengaluru',
    city: 'Bengaluru',
    state: 'Karnataka',
    gstNumber: '29AABCV1234K1Z5',
  });

  const custEnt2 = await Customer.create({
    organizationId: org1._id,
    name: 'GreenEarth Global Exports',
    type: 'exporter',
    contactPerson: 'Rohan Malhotra',
    email: 'sourcing@greenearth-exports.in',
    phone: '+919820112233',
    address: 'Plot 19 Export Promotion Zone, Chennai',
    city: 'Chennai',
    state: 'Tamil Nadu',
    gstNumber: '33AAACG5678M1Z2',
  });

  const custIndiv = await Customer.create({
    organizationId: org1._id,
    name: 'Ananya Krishnan',
    type: 'individual',
    contactPerson: 'Ananya Krishnan',
    email: 'ananya.k@gmail.com',
    phone: '+919840555666',
    address: '12 Mylapore Tank Rd, Chennai',
    city: 'Chennai',
    state: 'Tamil Nadu',
  });

  // Artisans (Including exact Section 6 Benchmark capacities & ratings!)
  const artisanSpecs = [
    {
      code: 'ART-001',
      name: 'Selvi Muthukumar',
      email: 'artisan@kavericrafts.in',
      phone: '+919789000101',
      location: 'Kumbakonam, TN',
      cluster: 'Kumbakonam North',
      rating: 95,
      cap: 3000,
      load: 0,
      comp: { quality: 96, delivery: 95, efficiency: 94, completion: 96, feedback: 92 },
      skills: ['Textile Weaving', 'Finishing', 'Packaging'],
      provisional: false,
      completedOrders: 18,
    },
    {
      code: 'ART-002',
      name: 'Lakshmi Narayanan',
      email: 'lakshmi@kavericrafts.in',
      phone: '+919789000102',
      location: 'Thanjavur East, TN',
      cluster: 'Thanjavur East',
      rating: 90,
      cap: 4000,
      load: 0,
      comp: { quality: 91, delivery: 90, efficiency: 89, completion: 92, feedback: 88 },
      skills: ['Textile Weaving', 'Finishing', 'Painting'],
      provisional: false,
      completedOrders: 14,
    },
    {
      code: 'ART-003',
      name: 'Kavitha Balasubramanian',
      email: 'kavitha@kavericrafts.in',
      phone: '+919789000103',
      location: 'Trichy Belt, TN',
      cluster: 'Trichy River Belt',
      rating: 85,
      cap: 2500,
      load: 0,
      comp: { quality: 86, delivery: 84, efficiency: 85, completion: 87, feedback: 83 },
      skills: ['Textile Weaving', 'Finishing'],
      provisional: false,
      completedOrders: 9,
    },
    {
      code: 'ART-004',
      name: 'Muruganandam S.',
      email: 'murugan@kavericrafts.in',
      phone: '+919789000104',
      location: 'Thanjavur East, TN',
      cluster: 'Thanjavur East',
      rating: 78,
      cap: 3500,
      load: 0,
      comp: { quality: 80, delivery: 76, efficiency: 78, completion: 80, feedback: 75 },
      skills: ['Textile Weaving', 'Finishing', 'Wood Carving'],
      provisional: false,
      completedOrders: 6,
    },
    {
      code: 'ART-005',
      name: 'Valliappan K.',
      email: 'valli@kavericrafts.in',
      phone: '+919789000105',
      location: 'Kumbakonam, TN',
      cluster: 'Kumbakonam North',
      rating: 74,
      cap: 1200,
      load: 0,
      comp: { quality: 75, delivery: 72, efficiency: 74, completion: 76, feedback: 73 },
      skills: ['Painting', 'Packaging'], // Intentionally missing 'Textile Weaving' to demo skill filtering
      provisional: true,
      completedOrders: 1,
    },
  ];

  const createdArtisans = [];
  for (const spec of artisanSpecs) {
    const art = await Artisan.create({
      organizationId: org1._id,
      artisanCode: spec.code,
      name: spec.name,
      phone: spec.phone,
      location: spec.location,
      clusterName: spec.cluster,
      experienceYears: spec.provisional ? 1 : 6,
      categories: ['Palmyra Weaving', 'Natural Crafts'],
      maxCapacity: spec.cap,
      currentCommittedLoad: spec.load,
      availability: 'available',
      paymentPreference: 'piece_rate',
      defaultPieceRate: 55,
      dailyWageRate: 600,
      currentRating: spec.rating,
      ratingComponents: spec.comp,
      isProvisional: spec.provisional,
      completedOrdersCount: spec.completedOrders,
      totalApprovedUnits: spec.completedOrders * 250,
      totalRejectedUnits: spec.completedOrders * 5,
      onTimeDeliveriesCount: Math.max(1, spec.completedOrders - 1),
      totalDeliveriesCount: spec.completedOrders,
    });

    const u = await User.create({
      organizationId: org1._id,
      artisanId: art._id,
      name: spec.name,
      email: spec.email,
      phone: spec.phone,
      passwordHash,
      role: 'artisan',
      status: 'active',
      languagePreference: 'ta',
    });
    art.userId = u._id;
    await art.save();

    for (const sk of spec.skills) {
      await ArtisanSkill.create({
        organizationId: org1._id,
        artisanId: art._id,
        skillName: sk,
        category: 'Craftsmanship',
        proficiency: spec.rating >= 85 ? 'expert' : 'intermediate',
        proficiencyScore: spec.rating,
        yearsOfExperience: spec.provisional ? 1 : 5,
      });
    }

    await ArtisanRatingHistory.create({
      organizationId: org1._id,
      artisanId: art._id,
      previousRating: spec.rating,
      overallRating: spec.rating,
      components: spec.comp,
      reason: 'Initial verified cluster performance baseline',
      isManualAdjustment: false,
    });

    createdArtisans.push(art);
  }

  // Today's attendance sample
  const todayStr = new Date().toISOString().slice(0, 10);
  await ArtisanAttendance.create([
    {
      organizationId: org1._id,
      artisanId: createdArtisans[0]._id,
      date: todayStr,
      checkInTime: new Date(),
      status: 'present',
      verifiedBy: supervisor1._id,
      verifiedAt: new Date(),
    },
    {
      organizationId: org1._id,
      artisanId: createdArtisans[1]._id,
      date: todayStr,
      checkInTime: new Date(),
      status: 'present',
    },
  ]);

  // Quotation + Confirmed 10,000-unit Bulk Order READY FOR ALLOCATION!
  const qBulkReady = await Quotation.create({
    organizationId: org1._id,
    quotationNumber: 'QT-001',
    customerId: custEnt2._id,
    productId: prodBasket._id,
    quantity: 10000,
    unitSellingPrice: 240,
    totalSellingPrice: 2400000,
    costs: {
      materialCost: 208000,
      artisanWages: 550000,
      packagingCost: 140000,
      transportationCost: 45000,
      operationalExpenses: 62000,
      otherCosts: 15000,
    },
    totalManufacturingCost: 1020000,
    grossContribution: 1380000,
    marginPercent: 57.5,
    status: 'converted',
    approvedBy: owner1._id,
    approvedAt: new Date(),
  });

  const boReadyForAlloc = await Order.create({
    organizationId: org1._id,
    orderNumber: 'BO-001',
    orderType: 'bulk',
    customerId: custEnt2._id,
    customerCategory: 'exporter',
    productId: prodBasket._id,
    quantity: 10000,
    unitPrice: 240,
    totalAmount: 2400000,
    specifications: 'Export grade palmyra storage baskets with reinforced rim',
    deliveryDeadline: new Date(Date.now() + 18 * 86400000),
    deliveryLocation: 'Chennai Port Export Warehouse 4',
    qualityRequirements: 'AQL 2.5, Moisture < 10%, Uniform weave tension',
    packagingRequirements: 'Export master cartons (25 units/carton) with silica gel',
    paymentTerms: '30% Advance, 70% on Dispatch',
    advancePaymentRequired: 720000,
    quotationId: qBulkReady._id,
    status: 'confirmed',
    materialReservationStatus: 'reserved',
    materialRequirements: [
      {
        rawMaterialId: matPalm._id,
        materialName: matPalm.name,
        unit: 'kg',
        requiredQuantity: 4000,
        reservedQuantity: 4000,
        shortageQuantity: 0,
      },
      {
        rawMaterialId: matTwine._id,
        materialName: matTwine.name,
        unit: 'spools',
        requiredQuantity: 1000,
        reservedQuantity: 1000,
        shortageQuantity: 0,
      },
    ],
    paidAmount: 720000,
    paymentStatus: 'advance_paid',
    createdBy: owner1._id,
  });

  qBulkReady.orderId = boReadyForAlloc._id;
  await qBulkReady.save();

  // Active Bulk Order BO-002 (already in production with batches, inspections, partial shipment)
  const boActive = await Order.create({
    organizationId: org1._id,
    orderNumber: 'BO-002',
    orderType: 'bulk',
    customerId: custEnt1._id,
    customerCategory: 'retail',
    productId: prodBasket._id,
    quantity: 1000,
    unitPrice: 240,
    totalAmount: 240000,
    specifications: 'Retail display palmyra baskets',
    deliveryDeadline: new Date(Date.now() + 9 * 86400000),
    deliveryLocation: 'VanaLiving Hub, Bengaluru',
    qualityRequirements: 'Zero loose fiber ends, barcode tag attached',
    packagingRequirements: 'Bundled sets of 10 in kraft wrap',
    paymentTerms: '50% Advance, 50% Net 15',
    advancePaymentRequired: 120000,
    status: 'partially_delivered',
    materialReservationStatus: 'reserved',
    materialRequirements: [
      {
        rawMaterialId: matPalm._id,
        materialName: matPalm.name,
        unit: 'kg',
        requiredQuantity: 400,
        reservedQuantity: 400,
        shortageQuantity: 0,
      },
    ],
    producedQuantity: 600,
    approvedQuantity: 580,
    rejectedQuantity: 20,
    dispatchedQuantity: 300,
    paidAmount: 120000,
    paymentStatus: 'advance_paid',
    createdBy: owner1._id,
  });

  const plan2 = await ProductionPlan.create({
    organizationId: org1._id,
    planNumber: 'PLAN-001',
    orderId: boActive._id,
    productId: prodBasket._id,
    totalQuantity: 1000,
    deadline: boActive.deliveryDeadline,
    requiredSkills: ['Textile Weaving', 'Finishing'],
    status: 'active',
    capacityStatus: 'sufficient',
    totalAvailableCapacity: 7000,
    createdBy: owner1._id,
    approvedBy: owner1._id,
    approvedAt: new Date(),
  });

  const batch1 = await ProductionBatch.create({
    organizationId: org1._id,
    batchNumber: 'BATCH-001',
    orderId: boActive._id,
    productionPlanId: plan2._id,
    productId: prodBasket._id,
    supervisorId: supervisor1._id,
    artisanId: createdArtisans[0]._id,
    allocatedQuantity: 600,
    completedQuantity: 600,
    verifiedQuantity: 600,
    approvedQuantity: 580,
    rejectedQuantity: 20,
    expectedCompletionDate: new Date(Date.now() + 4 * 86400000),
    actualCompletionDate: new Date(),
    status: 'completed',
    qualityStatus: 'partial',
    verifiedBy: supervisor1._id,
    verifiedAt: new Date(),
  });

  const batch2 = await ProductionBatch.create({
    organizationId: org1._id,
    batchNumber: 'BATCH-002',
    orderId: boActive._id,
    productionPlanId: plan2._id,
    productId: prodBasket._id,
    supervisorId: supervisor1._id,
    artisanId: createdArtisans[1]._id,
    allocatedQuantity: 400,
    completedQuantity: 220,
    verifiedQuantity: 0,
    approvedQuantity: 0,
    rejectedQuantity: 0,
    expectedCompletionDate: new Date(Date.now() + 6 * 86400000),
    status: 'in_progress',
    qualityStatus: 'pending',
  });

  createdArtisans[1].currentCommittedLoad = 400;
  await createdArtisans[1].save();

  await ArtisanAssignment.create([
    {
      organizationId: org1._id,
      orderId: boActive._id,
      productionPlanId: plan2._id,
      batchId: batch1._id,
      artisanId: createdArtisans[0]._id,
      requiredSkills: ['Textile Weaving', 'Finishing'],
      allocatedQuantity: 600,
      completedQuantity: 600,
      verifiedQuantity: 600,
      approvedQuantity: 580,
      rejectedQuantity: 20,
      status: 'completed',
      allocationWeight: 285000,
      allocationPercentage: 60,
      ratingSnapshot: 95,
      capacitySnapshot: 3000,
      expectedCompletionDate: batch1.expectedCompletionDate,
      completedAt: new Date(),
    },
    {
      organizationId: org1._id,
      orderId: boActive._id,
      productionPlanId: plan2._id,
      batchId: batch2._id,
      artisanId: createdArtisans[1]._id,
      requiredSkills: ['Textile Weaving', 'Finishing'],
      allocatedQuantity: 400,
      completedQuantity: 220,
      status: 'in_progress',
      allocationWeight: 360000,
      allocationPercentage: 40,
      ratingSnapshot: 90,
      capacitySnapshot: 4000,
      expectedCompletionDate: batch2.expectedCompletionDate,
    },
  ]);

  await QualityInspection.create({
    organizationId: org1._id,
    inspectionNumber: 'INSP-001',
    orderId: boActive._id,
    batchId: batch1._id,
    inspectorId: supervisor1._id,
    artisanId: createdArtisans[0]._id,
    inspectedQuantity: 600,
    approvedQuantity: 580,
    rejectedQuantity: 20,
    acceptanceRate: 96.67,
    checklist: [
      { item: 'Dimensions & Finish Tolerance', passed: true },
      { item: 'Material Integrity & Weave Tension', passed: true },
      { item: 'Packaging & Labeling Readiness', passed: true },
    ],
    defectCategory: 'Minor Rim Fraying',
    defectSeverity: 'minor',
    reworkRequired: false,
    finalDecision: 'approved',
    supervisorFeedbackScore: 95,
    notes: '96.7% pass rate. High weave consistency.',
  });

  // Individual Order ORD-001
  await Order.create({
    organizationId: org1._id,
    orderNumber: 'ORD-001',
    orderType: 'individual',
    customerId: custIndiv._id,
    customerCategory: 'individual',
    productId: prodMat._id,
    quantity: 40,
    unitPrice: 185,
    totalAmount: 7400,
    deliveryDeadline: new Date(Date.now() + 5 * 86400000),
    deliveryLocation: '12 Mylapore Tank Rd, Chennai',
    status: 'confirmed',
    materialReservationStatus: 'reserved',
    materialRequirements: [
      {
        rawMaterialId: matPalm._id,
        materialName: matPalm.name,
        unit: 'kg',
        requiredQuantity: 10,
        reservedQuantity: 10,
        shortageQuantity: 0,
      },
    ],
    createdBy: owner1._id,
  });

  // In-production order ORD-002 demonstrating Delayed & Awaiting Verification states in Thanjavur East
  const ordDelayed = await Order.create({
    organizationId: org1._id,
    orderNumber: 'ORD-002',
    orderType: 'individual',
    customerId: custEnt1._id,
    customerCategory: 'retail',
    productId: prodMat._id,
    quantity: 200,
    unitPrice: 185,
    totalAmount: 37000,
    deliveryDeadline: new Date(Date.now() - 2 * 86400000),
    deliveryLocation: 'VanaLiving Hub, Bengaluru',
    status: 'in_production',
    materialReservationStatus: 'reserved',
    producedQuantity: 120,
    createdBy: owner1._id,
  });

  const batchDelayed = await ProductionBatch.create({
    organizationId: org1._id,
    batchNumber: 'BATCH-003',
    orderId: ordDelayed._id,
    productId: prodMat._id,
    supervisorId: supervisor1._id,
    artisanId: createdArtisans[3]._id, // Muruganandam S. in Thanjavur East
    allocatedQuantity: 120,
    completedQuantity: 70,
    verifiedQuantity: 0,
    expectedCompletionDate: new Date(Date.now() - 2 * 86400000),
    status: 'in_progress',
    delayReason: 'artisan_delay',
    delayNotes: 'High seasonal demand bottleneck in Thanjavur East',
  });

  const batchAwaitingVerify = await ProductionBatch.create({
    organizationId: org1._id,
    batchNumber: 'BATCH-004',
    orderId: ordDelayed._id,
    productId: prodMat._id,
    supervisorId: supervisor1._id,
    artisanId: createdArtisans[2]._id, // Kavitha in Trichy River Belt
    allocatedQuantity: 80,
    completedQuantity: 80,
    verifiedQuantity: 0,
    expectedCompletionDate: new Date(Date.now() + 2 * 86400000),
    status: 'pending_verification',
  });

  createdArtisans[3].currentCommittedLoad += 120;
  await createdArtisans[3].save();
  createdArtisans[2].currentCommittedLoad += 80;
  await createdArtisans[2].save();

  await ArtisanAssignment.create([
    {
      organizationId: org1._id,
      orderId: ordDelayed._id,
      batchId: batchDelayed._id,
      artisanId: createdArtisans[3]._id,
      allocatedQuantity: 120,
      completedQuantity: 70,
      status: 'in_progress',
      allocationWeight: 273000,
      allocationPercentage: 60,
      ratingSnapshot: 78,
      capacitySnapshot: 3500,
      expectedCompletionDate: batchDelayed.expectedCompletionDate,
    },
    {
      organizationId: org1._id,
      orderId: ordDelayed._id,
      batchId: batchAwaitingVerify._id,
      artisanId: createdArtisans[2]._id,
      allocatedQuantity: 80,
      completedQuantity: 80,
      status: 'submitted',
      allocationWeight: 212500,
      allocationPercentage: 40,
      ratingSnapshot: 85,
      capacitySnapshot: 2500,
      expectedCompletionDate: batchAwaitingVerify.expectedCompletionDate,
    },
  ]);

  // Invoice, Payments & Shipment
  const inv1 = await Invoice.create({
    organizationId: org1._id,
    invoiceNumber: 'INV-001',
    orderId: boActive._id,
    customerId: custEnt1._id,
    subtotal: 240000,
    taxAmount: 12000,
    totalAmount: 252000,
    paidAmount: 120000,
    dueAmount: 132000,
    dueDate: new Date(Date.now() + 15 * 86400000),
    status: 'partially_paid',
    lineItems: [
      {
        description: 'Handwoven Palmyra Export Basket (BO-002)',
        quantity: 1000,
        unitPrice: 240,
        total: 240000,
      },
    ],
  });

  await Payment.create([
    {
      organizationId: org1._id,
      paymentNumber: 'PAY-CUST-001',
      direction: 'customer_inbound',
      paymentType: 'advance',
      orderId: boActive._id,
      customerId: custEnt1._id,
      invoiceId: inv1._id,
      amount: 120000,
      status: 'paid',
      paymentMethod: 'bank_transfer',
      referenceNumber: 'NEFT-884210',
      paidAt: new Date(),
      approvedBy: owner1._id,
      createdBy: owner1._id,
    },
    {
      organizationId: org1._id,
      paymentNumber: 'PAY-CUST-002',
      direction: 'customer_inbound',
      paymentType: 'advance',
      orderId: boReadyForAlloc._id,
      customerId: custEnt2._id,
      amount: 720000,
      status: 'paid',
      paymentMethod: 'bank_transfer',
      referenceNumber: 'RTGS-991244',
      paidAt: new Date(),
      approvedBy: owner1._id,
      createdBy: owner1._id,
    },
    {
      organizationId: org1._id,
      paymentNumber: 'PAY-ART-001',
      direction: 'artisan_outbound',
      paymentType: 'piece_rate',
      orderId: boActive._id,
      batchId: batch1._id,
      artisanId: createdArtisans[0]._id,
      verifiedUnits: 580,
      ratePerUnit: 55,
      amount: 31900,
      status: 'paid',
      paymentMethod: 'upi',
      referenceNumber: 'UPI-774122',
      paidAt: new Date(),
      approvedBy: owner1._id,
      notes: 'Approved production 580 units x ₹55',
      createdBy: owner1._id,
    },
  ]);

  await Shipment.create({
    organizationId: org1._id,
    shipmentNumber: 'SHP-001',
    orderId: boActive._id,
    batchIds: [batch1._id],
    quantity: 300,
    deliveryLocation: 'VanaLiving Hub, Bengaluru',
    transporterName: 'Southern Eco Logistics',
    trackingNumber: 'TRK-SEL-2026-300',
    vehicleNumber: 'TN-49-BK-4421',
    dispatchDate: new Date(),
    expectedDeliveryDate: new Date(Date.now() + 2 * 86400000),
    status: 'in_transit',
    createdBy: supervisor1._id,
  });

  await Notification.create([
    {
      organizationId: org1._id,
      targetRoles: ['owner', 'supervisor'],
      type: 'bulk_order',
      title: 'Bulk Order Ready for Allocation',
      message: 'BO-001 (10,000 units for GreenEarth Global Exports) has reserved materials and is ready for Rating-Based Allocation.',
      link: '/production/allocation',
    },
    {
      organizationId: org1._id,
      targetRoles: ['owner', 'supervisor'],
      type: 'low_inventory',
      title: 'Low Inventory Warning',
      message: 'Organic Indigo & Turmeric Dye (RM-002) is at 420 liters (minimum: 500 liters).',
      link: '/inventory/materials',
    },
  ]);

  await AuditLog.create([
    {
      organizationId: org1._id,
      actorId: owner1._id,
      actorName: owner1.name,
      actorRole: 'owner',
      action: 'ORDER_CONFIRMED',
      entityType: 'Order',
      entityId: String(boReadyForAlloc._id),
      summary: 'Confirmed BO-001 (10,000 units) and reserved Palmyra Leaf + Cotton Binding Thread',
    },
    {
      organizationId: org1._id,
      actorId: supervisor1._id,
      actorName: supervisor1.name,
      actorRole: 'supervisor',
      action: 'QUALITY_INSPECTION_RECORDED',
      entityType: 'QualityInspection',
      entityId: String(batch1._id),
      summary: 'INSP-001 on BATCH-001: 580 approved, 20 rejected (96.67%)',
    },
  ]);

  // 3. Second Tenant Organization (For Multi-Tenant Isolation & Super Admin Verification)
  const org2 = await Organization.create({
    name: 'Madurai Khadi & Terracotta Guild',
    organizationType: 'Rural Artisan Guild',
    manufacturingCategory: 'Handloom Textiles & Terracotta',
    location: 'Madurai, Tamil Nadu',
    contactEmail: 'owner@maduraiguild.in',
    contactPhone: '+919842200100',
    artisanCountEstimate: 28,
    productsManufactured: ['Organic Cotton Sarees', 'Terracotta Planters'],
    status: 'approved',
    subscriptionTier: 'growth',
    clusters: ['Madurai South', 'Dindigul'],
  });

  const owner2 = await User.create({
    organizationId: org2._id,
    name: 'Velmurugan P.',
    email: 'owner@maduraiguild.in',
    phone: '+919842200100',
    passwordHash,
    role: 'owner',
    status: 'active',
  });

  const custOrg2 = await Customer.create({
    organizationId: org2._id,
    name: 'Deccan Heritage Emporium',
    type: 'corporate',
    contactPerson: 'Suresh Babu',
    phone: '+919849001122',
    address: 'Banjara Hills, Hyderabad',
    city: 'Hyderabad',
    state: 'Telangana',
  });

  const prodOrg2 = await Product.create({
    organizationId: org2._id,
    sku: 'MKG-001',
    name: 'Handspun Organic Khadi Stole',
    category: 'Apparel',
    unitPrice: 450,
    requiredSkills: ['Textile Weaving'],
    estimatedHoursPerUnit: 0.6,
    billOfMaterials: [],
  });

  await Order.create({
    organizationId: org2._id,
    orderNumber: 'BO-101',
    orderType: 'bulk',
    customerId: custOrg2._id,
    customerCategory: 'corporate',
    productId: prodOrg2._id,
    quantity: 500,
    unitPrice: 450,
    totalAmount: 225000,
    deliveryDeadline: new Date(Date.now() + 14 * 86400000),
    deliveryLocation: 'Hyderabad Central Warehouse',
    status: 'confirmed',
    materialReservationStatus: 'reserved',
    createdBy: owner2._id,
  });

  await Artisan.create({
    organizationId: org2._id,
    artisanCode: 'ART-101',
    name: 'Ponnammal Devi',
    phone: '+919788111222',
    location: 'Madurai South, TN',
    clusterName: 'Madurai South',
    maxCapacity: 800,
    currentCommittedLoad: 0,
    availability: 'available',
    currentRating: 91,
    isProvisional: false,
  });

  console.log('Seeded Kottrav.ai multi-tenant ERP data successfully.');
  console.log('Super Admin:', superAdmin.email);
  return true;
}

export async function ensureAnalyticsSeedAccounts(): Promise<void> {
  const org1 = await Organization.findOne({ contactEmail: 'owner@kavericrafts.in' });
  if (!org1) return;
  const passwordHash = await bcrypt.hash('Demo@123', 10);

  const existingCH = await User.findOne({ email: 'clusterhead@kavericrafts.in' });
  if (!existingCH) {
    await User.create({
      organizationId: org1._id,
      name: 'Sathish Kumar (Cluster Head)',
      email: 'clusterhead@kavericrafts.in',
      phone: '+919840111444',
      passwordHash,
      role: 'cluster_head',
      assignedClusters: ['Thanjavur East'],
      status: 'active',
    });
  }

  const existingMgr = await User.findOne({ email: 'manager@kavericrafts.in' });
  if (!existingMgr) {
    await User.create({
      organizationId: org1._id,
      name: 'Revathi Balasubramanian (Manager)',
      email: 'manager@kavericrafts.in',
      phone: '+919840111555',
      passwordHash,
      role: 'manager',
      assignedClusters: ['Thanjavur East', 'Kumbakonam North', 'Trichy River Belt'],
      status: 'active',
    });
  }
}

if (require.main === module) {
  (async () => {
    await connectDatabase();
    await seedIfEmpty();
    await disconnectDatabase();
    process.exit(0);
  })();
}
