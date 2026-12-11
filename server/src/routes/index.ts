import { Router } from 'express';
import { shouldUsePureJsDb } from '../config/pureJsMongoose';
import authRoutes from '../modules/auth/auth.routes';
import organizationRoutes from '../modules/organizations/organizations.routes';
import customerRoutes from '../modules/customers/customers.routes';
import inventoryRoutes from '../modules/inventory/inventory.routes';
import procurementRoutes from '../modules/procurement/procurement.routes';
import quotationRoutes from '../modules/quotations/quotations.routes';
import orderRoutes from '../modules/orders/orders.routes';
import artisanRoutes from '../modules/artisans/artisans.routes';
import allocationRoutes from '../modules/allocation/allocation.routes';
import productionRoutes from '../modules/production/production.routes';
import qualityRoutes from '../modules/quality/quality.routes';
import financeRoutes from '../modules/finance/finance.routes';
import logisticsRoutes from '../modules/logistics/logistics.routes';
import aiRoutes from '../modules/ai/ai.routes';
import analyticsRoutes from '../modules/analytics/analytics.routes';
import notificationRoutes from '../modules/notifications/notifications.routes';
import auditRoutes from '../modules/audit/audit.routes';
import artisanPortalRoutes from '../modules/artisanPortal/artisanPortal.routes';
import storefrontRoutes from '../modules/storefront/storefront.routes';

const router = Router();

router.get('/health', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'kottrav-ai-api',
    database: shouldUsePureJsDb() ? 'in-memory-json' : 'mongodb',
    timestamp: new Date().toISOString(),
  });
});

router.use('/auth', authRoutes);
router.use('/organizations', organizationRoutes);
router.use('/customers', customerRoutes);
router.use('/inventory', inventoryRoutes);
router.use('/procurement', procurementRoutes);
router.use('/quotations', quotationRoutes);
router.use('/orders', orderRoutes);
router.use('/artisans', artisanRoutes);
router.use('/allocation', allocationRoutes);
router.use('/production', productionRoutes);
router.use('/quality', qualityRoutes);
router.use('/finance', financeRoutes);
router.use('/logistics', logisticsRoutes);
router.use('/ai', aiRoutes);
router.use('/analytics', analyticsRoutes);
router.use('/notifications', notificationRoutes);
router.use('/audit', auditRoutes);
router.use('/artisan-portal', artisanPortalRoutes);
router.use('/storefront', storefrontRoutes);

export default router;
