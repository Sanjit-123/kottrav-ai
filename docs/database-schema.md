# Kottrav.ai — Database Schema

All tenant-owned collections include `organizationId` (indexed) for strict multi-tenant isolation:

1. `organizations` — Tenant workspaces, clusters, status (`pending` | `approved` | `suspended`), subscription tier.
2. `users` — Role-based accounts (`super_admin` | `owner` | `supervisor` | `artisan`), OTP/password reset state.
3. `customers` — Individual and enterprise clients (`retail` | `wholesaler` | `corporate` | `ecommerce` | `government` | `exporter`).
4. `artisans` — Capacity, committed load, availability, payment preferences, dynamic rating & 5 weighted components.
5. `artisanSkills` — Per-artisan skill proficiency scores.
6. `artisanRatingHistory` — Auditable rating snapshots, manual overrides, and rating disputes.
7. `artisanAttendance` — Daily check-in/out and supervisor verification.
8. `artisanQueries` — Work-related queries submitted from the Artisan Mobile Portal.
9. `products` — Catalog SKUs, required skills, and Bill of Materials (`billOfMaterials`).
10. `rawMaterials` — `availableQuantity`, `reservedQuantity`, `minimumStockLevel`, `damagedQuantity`.
11. `inventoryTransactions` — Immutable ledger of `add`, `remove`, `reserve`, `release`, `consume`, `adjust`, `damage`.
12. `suppliers` & `purchaseOrders` — Supplier directory and procurement workflow with automatic restocking on delivery.
13. `quotations` — Manufacturing cost estimation, gross contribution, and conversion to draft order.
14. `orders` — Individual & bulk orders with material reservation snapshots, produced/approved/rejected/dispatched totals.
15. `productionPlans`, `productionBatches`, `artisanAssignments` — Batch execution and historical rating/capacity snapshots (`algorithmVersion`).
16. `qualityInspections` — Checklist, defect categorization, rework tracking, photo attachments.
17. `payments` & `invoices` — Customer inbound settlements, verified-unit artisan payouts, operational/procurement expenses.
18. `shipments` — Multi-shipment dispatch tracking capped at `order.approvedQuantity`.
19. `notifications` & `auditLogs` — In-app alerts and compliance audit trail.
