# Kottrav.ai — AI-Powered Rural Manufacturing ERP

Multi-tenant SaaS ERP platform designed to digitize and optimize rural manufacturing businesses and artisan clusters, featuring **Performance-Based Distributed Manufacturing** (rating & capacity-constrained bulk order allocation).

## Quick Start

### 1. Backend API Server (`server/`)
```bash
cd server
npm install
npm run dev
```
- Runs on `http://localhost:5000`.
- Uses `MONGODB_URI` if available, or automatically starts a persistent embedded `MongoMemoryReplSet` with full MongoDB transactions and auto-seeds multi-tenant demonstration data on first launch.

### 2. Frontend Client (`client/`)
```bash
cd client
npm install
npm run dev
```
- Runs on `http://localhost:5173` (proxying `/api` and `/uploads` to `http://127.0.0.1:5000`).

### 3. Demo Credentials (Password: `Demo@123`)
- **Organization Owner:** `owner@kavericrafts.in`
- **Production Supervisor:** `supervisor@kavericrafts.in`
- **Artisan Mobile Portal (Tamil & English):** `artisan@kavericrafts.in`
- **Second Tenant Org Owner:** `owner@maduraiguild.in`
- **Platform Super Admin:** `superadmin@kottrav.ai`

### 4. Automated Integration Tests
```bash
cd server
npm test
```
