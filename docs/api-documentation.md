# Kottrav.ai — REST API Reference

Base URL: `/api`

- **Auth**: `POST /auth/login`, `POST /auth/register`, `POST /auth/otp/request`, `POST /auth/otp/verify`, `POST /auth/forgot-password`, `POST /auth/reset-password`, `GET /auth/me`, `PATCH /auth/preferences`
- **Organizations & Super Admin**: `GET /organizations/platform/overview`, `PATCH /organizations/platform/organizations/:id/status`, `GET /organizations/current`, `PATCH /organizations/current`, `GET /organizations/users`, `POST /organizations/users`
- **Customers**: `GET /customers`, `POST /customers`, `PATCH /customers/:id`
- **Inventory & Procurement**: `GET /inventory/products`, `POST /inventory/products`, `GET /inventory/materials`, `POST /inventory/materials`, `POST /inventory/materials/:id/stock`, `GET /inventory/transactions`, `GET /procurement/suppliers`, `POST /procurement/suppliers`, `GET /procurement/purchase-orders`, `POST /procurement/purchase-orders`, `PATCH /procurement/purchase-orders/:id/status`
- **Quotations & Orders**: `GET /quotations`, `GET /quotations/estimate`, `POST /quotations`, `PATCH /quotations/:id`, `POST /quotations/:id/decision`, `POST /quotations/:id/convert`, `GET /orders`, `POST /orders`, `GET /orders/:id`, `POST /orders/:id/confirm`, `POST /orders/:id/approve-shortage`, `PATCH /orders/:id/status`
- **Artisans & Ratings**: `GET /artisans`, `POST /artisans`, `GET /artisans/:id`, `PATCH /artisans/:id`, `POST /artisans/:id/skills`, `POST /artisans/:id/rating-adjust`, `GET /artisans/attendance/list`, `PATCH /artisans/attendance/:id/verify`
- **Bulk Order Allocation**: `POST /allocation/preview`, `POST /allocation/approve`, `POST /allocation/reject`
- **Production & Quality**: `GET /production/overview`, `POST /production/batches`, `POST /production/batches/:id/verify`, `POST /production/batches/:id/consume-material`, `GET /quality`, `POST /quality`, `POST /quality/upload-photo`, `PATCH /quality/:id/rework`
- **Finance & Logistics**: `GET /finance/summary`, `POST /finance/artisan-payments`, `PATCH /finance/payments/:id/status`, `POST /finance/customer-payments`, `POST /finance/invoices`, `POST /finance/expenses`, `GET /logistics/shipments`, `POST /logistics/shipments`, `PATCH /logistics/shipments/:id/status`
- **AI & Analytics**: `GET /ai/intelligence`, `POST /ai/assistant`, `GET /analytics/dashboard`, `GET /analytics/reports`, `GET /analytics/export/:dataset`
- **Artisan Mobile Portal**: `GET /artisan-portal/home`, `GET /artisan-portal/tasks`, `POST /artisan-portal/tasks/:assignmentId/accept`, `POST /artisan-portal/tasks/:assignmentId/progress`, `GET /artisan-portal/attendance`, `POST /artisan-portal/attendance/check-in`, `POST /artisan-portal/attendance/check-out`, `GET /artisan-portal/earnings`, `GET /artisan-portal/profile`, `POST /artisan-portal/queries`, `POST /artisan-portal/ratings/:historyId/dispute`
