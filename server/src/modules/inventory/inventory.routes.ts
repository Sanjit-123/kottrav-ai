import { Router } from 'express';
import { z } from 'zod';
import { Product } from '../../models/Product';
import { RawMaterial } from '../../models/RawMaterial';
import { InventoryTransaction } from '../../models/InventoryTransaction';
import { authenticate, requireRole, requireTenant } from '../../middleware/auth';
import { AppError } from '../../middleware/errorHandler';
import { generateSequenceCode } from '../../utils/counters';
import { recordAuditLog } from '../../utils/audit';
import { createNotification } from '../../utils/notify';
import { runInTransaction } from '../../utils/transaction';

const router = Router();

const productSchema = z.object({
  sku: z.string().min(2).optional(),
  name: z.string().min(2),
  category: z.string().min(2),
  description: z.string().optional().default(''),
  unitPrice: z.coerce.number().min(0),
  requiredSkills: z.array(z.string()).default([]),
  estimatedHoursPerUnit: z.coerce.number().min(0.05).default(0.5),
  packagingCostPerUnit: z.coerce.number().min(0).default(15),
  laborCostPerUnit: z.coerce.number().min(0).default(40),
  billOfMaterials: z
    .array(
      z.object({
        rawMaterialId: z.string(),
        materialName: z.string(),
        quantityPerUnit: z.coerce.number().positive(),
        unit: z.string(),
      })
    )
    .default([]),
});

const materialSchema = z.object({
  materialCode: z.string().min(2).optional(),
  name: z.string().min(2),
  category: z.string().min(2),
  unit: z.string().min(1),
  availableQuantity: z.coerce.number().min(0).default(0),
  minimumStockLevel: z.coerce.number().min(0).default(50),
  unitPurchasePrice: z.coerce.number().min(0),
  supplierId: z.string().nullable().optional(),
});

const stockAdjustSchema = z.object({
  type: z.enum(['add', 'remove', 'adjust', 'damage']),
  quantity: z.coerce.number().positive(),
  notes: z.string().optional().default(''),
});

// Products Catalog (with BOM)
router.get('/products', authenticate, requireTenant, requireRole('owner', 'manager', 'cluster_head', 'supervisor', 'super_admin'), async (req, res, next) => {
  try {
    const products = await Product.find({ organizationId: req.user!.organizationId })
      .sort({ createdAt: -1 })
      .lean();
    res.json({ products });
  } catch (err) {
    next(err);
  }
});

router.post('/products', authenticate, requireTenant, requireRole('owner', 'supervisor', 'super_admin'), async (req, res, next) => {
  try {
    const body = productSchema.parse(req.body);
    const sku =
      body.sku ||
      (await generateSequenceCode(Product, req.user!.organizationId!, 'PRD', 'sku'));
    const product = await Product.create({
      ...body,
      sku,
      organizationId: req.user!.organizationId,
    });
    res.status(201).json({ product });
  } catch (err) {
    next(err);
  }
});

// Raw Materials
router.get('/materials', authenticate, requireTenant, requireRole('owner', 'supervisor', 'super_admin'), async (req, res, next) => {
  try {
    const materials = await RawMaterial.find({ organizationId: req.user!.organizationId })
      .populate('supplierId', 'name phone leadTimeDays')
      .sort({ name: 1 })
      .lean();
    res.json({ materials });
  } catch (err) {
    next(err);
  }
});

router.post('/materials', authenticate, requireTenant, requireRole('owner', 'supervisor', 'super_admin'), async (req, res, next) => {
  try {
    const body = materialSchema.parse(req.body);
    const orgId = req.user!.organizationId!;
    const materialCode =
      body.materialCode || (await generateSequenceCode(RawMaterial, orgId, 'RM', 'materialCode'));

    const material = await runInTransaction(async (session) => {
      const created = session
        ? (
            await RawMaterial.create(
              [
                {
                  ...body,
                  materialCode,
                  organizationId: orgId,
                  reservedQuantity: 0,
                  lastRestockedAt: body.availableQuantity > 0 ? new Date() : undefined,
                },
              ],
              { session }
            )
          )[0]
        : await RawMaterial.create({
            ...body,
            materialCode,
            organizationId: orgId,
            reservedQuantity: 0,
            lastRestockedAt: body.availableQuantity > 0 ? new Date() : undefined,
          });

      if (body.availableQuantity > 0) {
        const txDoc = {
          organizationId: orgId,
          rawMaterialId: created._id,
          type: 'add' as const,
          quantity: body.availableQuantity,
          previousAvailable: 0,
          newAvailable: body.availableQuantity,
          previousReserved: 0,
          newReserved: 0,
          referenceType: 'manual' as const,
          notes: 'Initial stock entry',
          performedBy: req.user!.id,
        };
        if (session) await InventoryTransaction.create([txDoc], { session });
        else await InventoryTransaction.create(txDoc);
      }

      return created;
    });

    res.status(201).json({ material });
  } catch (err) {
    next(err);
  }
});

router.post('/materials/:id/stock', authenticate, requireTenant, requireRole('owner', 'supervisor', 'super_admin'), async (req, res, next) => {
  try {
    const body = stockAdjustSchema.parse(req.body);
    const orgId = req.user!.organizationId!;

    const material = await runInTransaction(async (session) => {
      const query = RawMaterial.findOne({ _id: req.params.id, organizationId: orgId });
      if (session) query.session(session);
      const mat = await query;
      if (!mat) throw new AppError('Raw material not found', 404);

      const prevAvail = mat.availableQuantity;
      const prevRes = mat.reservedQuantity;

      if (body.type === 'add') {
        mat.availableQuantity += body.quantity;
        mat.lastRestockedAt = new Date();
      } else if (body.type === 'remove') {
        if (mat.availableQuantity < body.quantity) {
          throw new AppError(`Insufficient available stock (${mat.availableQuantity} ${mat.unit})`, 400);
        }
        mat.availableQuantity -= body.quantity;
      } else if (body.type === 'damage') {
        if (mat.availableQuantity < body.quantity) {
          throw new AppError(`Insufficient available stock to mark damaged`, 400);
        }
        mat.availableQuantity -= body.quantity;
        mat.damagedQuantity += body.quantity;
      } else if (body.type === 'adjust') {
        mat.availableQuantity = body.quantity;
      }

      await mat.save(session ? { session } : undefined);

      const txDoc = {
        organizationId: orgId,
        rawMaterialId: mat._id,
        type: body.type,
        quantity: body.quantity,
        previousAvailable: prevAvail,
        newAvailable: mat.availableQuantity,
        previousReserved: prevRes,
        newReserved: mat.reservedQuantity,
        referenceType: 'manual' as const,
        notes: body.notes || `Stock ${body.type}`,
        performedBy: req.user!.id,
      };
      if (session) await InventoryTransaction.create([txDoc], { session });
      else await InventoryTransaction.create(txDoc);

      if (mat.availableQuantity <= mat.minimumStockLevel) {
        await createNotification({
          organizationId: orgId,
          targetRoles: ['owner', 'supervisor'],
          type: 'low_inventory',
          title: 'Low Inventory Alert',
          message: `${mat.name} (${mat.materialCode}) is at ${mat.availableQuantity} ${mat.unit} (minimum: ${mat.minimumStockLevel}).`,
          link: '/inventory/materials',
          session,
        });
      }

      await recordAuditLog({
        organizationId: orgId,
        actorId: req.user!.id,
        actorName: req.user!.name,
        actorRole: req.user!.role,
        action: 'INVENTORY_ADJUSTED',
        entityType: 'RawMaterial',
        entityId: String(mat._id),
        summary: `${body.type.toUpperCase()} ${body.quantity} ${mat.unit} on ${mat.name}`,
        previousState: { availableQuantity: prevAvail },
        newState: { availableQuantity: mat.availableQuantity },
        session,
      });

      return mat;
    });

    res.json({ material });
  } catch (err) {
    next(err);
  }
});

router.get('/transactions', authenticate, requireTenant, requireRole('owner', 'supervisor', 'super_admin'), async (req, res, next) => {
  try {
    const transactions = await InventoryTransaction.find({
      organizationId: req.user!.organizationId,
    })
      .populate('rawMaterialId', 'name materialCode unit')
      .populate('performedBy', 'name role')
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();
    res.json({ transactions });
  } catch (err) {
    next(err);
  }
});

export default router;
