# Kottrav.ai — System Architecture

Kottrav.ai is built as a modular monolithic multi-tenant SaaS ERP platform:

- **Client (`client/`)**: React 18, TypeScript, Vite, Tailwind CSS, React Router, TanStack Query, Recharts.
  - Admin / Owner / Supervisor Workspace (Deep Forest Green `#245B45` + Warm Off-White `#F8F8F4`).
  - Super Admin Governance Console (`/super-admin`).
  - Mobile-First Artisan Portal (`/artisan/*`) with English and Tamil (`தமிழ்`) localization.
- **API Server (`server/`)**: Node.js, Express, TypeScript, Mongoose, Zod validation, JWT + RBAC middleware, Multer upload storage.
  - Strict organization-level tenant isolation (`organizationId` enforced on all tenant collections and queries).
  - Atomic MongoDB transactions (`MongoMemoryReplSet` fallback when local `mongod` is unavailable) for stock reservation, bulk order allocation, quality inspection rating updates, and shipment dispatches.
- **AI & Optimization (`ai-engine/` + Node.js Allocation & Intelligence Engine)**:
  - Deterministic Rating-Based Weighted Capacity Allocation Algorithm (`Allocation Weight = Rating × Available Capacity`).
  - Grounded AI Business Assistant querying live organization-scoped MongoDB collections.
