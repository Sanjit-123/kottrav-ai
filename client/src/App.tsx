import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ToastProvider } from './context/ToastContext';
import { LanguageGate } from './components/common/LanguageGate';
import { AnimatedChatbot } from './components/common/AnimatedChatbot';
import { AdminLayout } from './layouts/AdminLayout';
import { ArtisanLayout } from './layouts/ArtisanLayout';
import {
  ForgotPasswordPage,
  LoginPage,
  RegisterOrganizationPage,
} from './pages/auth/AuthPages';
import { SuperAdminPage } from './pages/superadmin/SuperAdminPage';
import { DashboardPage } from './pages/dashboard/DashboardPage';
import { OrdersListPage } from './pages/orders/OrdersListPage';
import { CreateOrderPage } from './pages/orders/CreateOrderPage';
import { OrderDetailPage } from './pages/orders/OrderDetailPage';
import { CustomersPage } from './pages/orders/CustomersPage';
import { QuotationsPage } from './pages/orders/QuotationsPage';
import {
  ProcurementPage,
  ProductsCatalogPage,
  RawMaterialsPage,
  SuppliersPage,
} from './pages/inventory/InventoryPages';
import {
  BulkOrderAllocationPage,
  ProductionOverviewPage,
} from './pages/production/ProductionPages';
import {
  ArtisanProfilePage,
  ArtisansDirectoryPage,
  AttendancePage,
  SkillsPage,
} from './pages/artisans/ArtisanPages';
import { QualityControlPage } from './pages/quality/QualityPages';
import { FinancePage } from './pages/finance/FinancePages';
import { LogisticsPage } from './pages/logistics/LogisticsPages';
import { AIIntelligencePage } from './pages/ai/AIIntelligencePage';
import { OwnerBusinessIntelligencePage } from './pages/ai/OwnerBusinessIntelligencePage';
import { WorkforceIntelligencePage } from './pages/workforce/WorkforceIntelligencePage';
import { AnalyticsPage } from './pages/analytics/AnalyticsPage';
import {
  NotificationsPage,
  SettingsPage,
} from './pages/settings/NotificationsAndSettingsPages';
import {
  ArtisanAttendancePage,
  ArtisanEarningsPage,
  ArtisanHomePage,
  ArtisanNotificationsPage,
  ArtisanProfilePortalPage,
  ArtisanTasksPage,
} from './pages/artisanPortal/ArtisanPortalPages';
import { LoadingState } from './components/common/StateViews';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: 1, staleTime: 15000 },
  },
});

const ProtectedRoute: React.FC<{
  allowedRoles: string[];
  children: React.ReactNode;
}> = ({ allowedRoles, children }) => {
  const { user, loading } = useAuth();
  if (loading) return <LoadingState message="Restoring session..." />;
  if (!user) return <Navigate to="/login" replace />;
  if (!allowedRoles.includes(user.role)) {
    if (user.role === 'artisan') return <Navigate to="/artisan/home" replace />;
    if (user.role === 'super_admin') return <Navigate to="/super-admin" replace />;
    if (['cluster_head', 'manager', 'supervisor'].includes(user.role)) {
      return <Navigate to="/workforce-analytics" replace />;
    }
    return <Navigate to="/dashboard" replace />;
  }
  return <>{children}</>;
};

const RootRedirect: React.FC = () => {
  const { user, loading } = useAuth();
  if (loading) return <LoadingState />;
  if (!user) return <Navigate to="/login" replace />;
  if (user.role === 'super_admin') return <Navigate to="/super-admin" replace />;
  if (user.role === 'artisan') return <Navigate to="/artisan/home" replace />;
  if (['cluster_head', 'manager', 'supervisor'].includes(user.role)) {
    return <Navigate to="/workforce-analytics" replace />;
  }
  return <Navigate to="/dashboard" replace />;
};

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <AuthProvider>
          <LanguageGate>
            <BrowserRouter>
            <Routes>
              <Route path="/" element={<RootRedirect />} />
              <Route path="/login" element={<LoginPage />} />
              <Route path="/register" element={<RegisterOrganizationPage />} />
              <Route path="/forgot-password" element={<ForgotPasswordPage />} />

              {/* Admin / Owner / Supervisor / Super Admin ERP Workspace */}
              <Route
                element={
                  <ProtectedRoute
                    allowedRoles={['super_admin', 'owner', 'manager', 'cluster_head', 'supervisor']}
                  >
                    <AdminLayout />
                  </ProtectedRoute>
                }
              >
                <Route
                  path="/super-admin"
                  element={
                    <ProtectedRoute allowedRoles={['super_admin']}>
                      <SuperAdminPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/dashboard"
                  element={
                    <ProtectedRoute allowedRoles={['super_admin', 'owner']}>
                      <DashboardPage />
                    </ProtectedRoute>
                  }
                />

                {/* Orders & Customers */}
                <Route path="/orders" element={<ProtectedRoute allowedRoles={['super_admin', 'owner', 'supervisor']}><OrdersListPage orderType="all" /></ProtectedRoute>} />
                <Route path="/orders/individual" element={<ProtectedRoute allowedRoles={['super_admin', 'owner', 'supervisor']}><OrdersListPage orderType="individual" /></ProtectedRoute>} />
                <Route path="/orders/bulk" element={<ProtectedRoute allowedRoles={['super_admin', 'owner', 'supervisor']}><OrdersListPage orderType="bulk" /></ProtectedRoute>} />
                <Route path="/orders/create" element={<ProtectedRoute allowedRoles={['super_admin', 'owner', 'supervisor']}><CreateOrderPage /></ProtectedRoute>} />
                <Route path="/orders/:id" element={<ProtectedRoute allowedRoles={['super_admin', 'owner', 'supervisor']}><OrderDetailPage /></ProtectedRoute>} />
                <Route path="/customers" element={<ProtectedRoute allowedRoles={['super_admin', 'owner', 'supervisor']}><CustomersPage /></ProtectedRoute>} />
                <Route path="/quotations" element={<ProtectedRoute allowedRoles={['super_admin', 'owner', 'supervisor']}><QuotationsPage /></ProtectedRoute>} />

                {/* Inventory & Procurement */}
                <Route path="/inventory" element={<ProtectedRoute allowedRoles={['super_admin', 'owner', 'supervisor']}><ProductsCatalogPage /></ProtectedRoute>} />
                <Route path="/inventory/materials" element={<ProtectedRoute allowedRoles={['super_admin', 'owner', 'supervisor']}><RawMaterialsPage /></ProtectedRoute>} />
                <Route path="/inventory/procurement" element={<ProtectedRoute allowedRoles={['super_admin', 'owner', 'supervisor']}><ProcurementPage /></ProtectedRoute>} />
                <Route path="/inventory/suppliers" element={<ProtectedRoute allowedRoles={['super_admin', 'owner', 'supervisor']}><SuppliersPage /></ProtectedRoute>} />

                {/* Production & Signature Allocation */}
                <Route path="/production" element={<ProductionOverviewPage />} />
                <Route path="/production/planning" element={<ProtectedRoute allowedRoles={['super_admin', 'owner', 'supervisor']}><ProductionOverviewPage section="planning" /></ProtectedRoute>} />
                <Route path="/production/allocation" element={<ProtectedRoute allowedRoles={['super_admin', 'owner', 'supervisor']}><BulkOrderAllocationPage /></ProtectedRoute>} />
                <Route path="/production/batches" element={<ProductionOverviewPage section="batches" />} />
                <Route path="/production/tracking" element={<ProductionOverviewPage section="tracking" />} />

                {/* Quality Control */}
                <Route path="/quality" element={<QualityControlPage />} />
                <Route path="/quality/inspections" element={<QualityControlPage />} />
                <Route path="/quality/defects" element={<QualityControlPage />} />

                {/* Artisans */}
                <Route path="/artisans" element={<ArtisansDirectoryPage />} />
                <Route path="/artisans/skills" element={<ProtectedRoute allowedRoles={['super_admin', 'owner', 'supervisor']}><SkillsPage /></ProtectedRoute>} />
                <Route path="/artisans/attendance" element={<ProtectedRoute allowedRoles={['super_admin', 'owner', 'supervisor']}><AttendancePage /></ProtectedRoute>} />
                <Route path="/artisans/ratings" element={<ArtisansDirectoryPage />} />
                <Route path="/artisans/:id" element={<ArtisanProfilePage />} />

                {/* Finance (Owner & Super Admin only) */}
                <Route path="/finance" element={<ProtectedRoute allowedRoles={['super_admin', 'owner']}><FinancePage section="overview" /></ProtectedRoute>} />
                <Route path="/finance/customer-payments" element={<ProtectedRoute allowedRoles={['super_admin', 'owner']}><FinancePage section="customer-payments" /></ProtectedRoute>} />
                <Route path="/finance/artisan-payments" element={<ProtectedRoute allowedRoles={['super_admin', 'owner']}><FinancePage section="artisan-payments" /></ProtectedRoute>} />
                <Route path="/finance/invoices" element={<ProtectedRoute allowedRoles={['super_admin', 'owner']}><FinancePage section="invoices" /></ProtectedRoute>} />
                <Route path="/finance/expenses" element={<ProtectedRoute allowedRoles={['super_admin', 'owner']}><FinancePage section="expenses" /></ProtectedRoute>} />

                {/* Logistics */}
                <Route path="/logistics" element={<ProtectedRoute allowedRoles={['super_admin', 'owner', 'supervisor']}><LogisticsPage /></ProtectedRoute>} />
                <Route path="/logistics/shipments" element={<ProtectedRoute allowedRoles={['super_admin', 'owner', 'supervisor']}><LogisticsPage /></ProtectedRoute>} />
                <Route path="/logistics/deliveries" element={<ProtectedRoute allowedRoles={['super_admin', 'owner', 'supervisor']}><LogisticsPage /></ProtectedRoute>} />

                {/* AI, Business Intelligence, Workforce Analytics & Reports */}
                <Route
                  path="/business-intelligence"
                  element={
                    <ProtectedRoute allowedRoles={['super_admin', 'owner']}>
                      <OwnerBusinessIntelligencePage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/workforce-analytics"
                  element={
                    <ProtectedRoute
                      allowedRoles={['super_admin', 'owner', 'manager', 'cluster_head', 'supervisor']}
                    >
                      <WorkforceIntelligencePage />
                    </ProtectedRoute>
                  }
                />
                <Route path="/ai-intelligence" element={<ProtectedRoute allowedRoles={['super_admin', 'owner', 'manager', 'supervisor']}><AIIntelligencePage /></ProtectedRoute>} />
                <Route path="/analytics" element={<ProtectedRoute allowedRoles={['super_admin', 'owner', 'manager']}><AnalyticsPage /></ProtectedRoute>} />
                <Route path="/notifications" element={<NotificationsPage />} />
                <Route path="/settings" element={<ProtectedRoute allowedRoles={['super_admin', 'owner']}><SettingsPage /></ProtectedRoute>} />
                <Route path="/settings/notifications" element={<NotificationsPage />} />
              </Route>

              {/* Artisan Mobile-First Portal */}
              <Route
                element={
                  <ProtectedRoute allowedRoles={['artisan']}>
                    <ArtisanLayout />
                  </ProtectedRoute>
                }
              >
                <Route path="/artisan/home" element={<ArtisanHomePage />} />
                <Route path="/artisan/tasks" element={<ArtisanTasksPage />} />
                <Route path="/artisan/attendance" element={<ArtisanAttendancePage />} />
                <Route path="/artisan/earnings" element={<ArtisanEarningsPage />} />
                <Route path="/artisan/notifications" element={<ArtisanNotificationsPage />} />
                <Route path="/artisan/profile" element={<ArtisanProfilePortalPage />} />
              </Route>

              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
            <AnimatedChatbot />
          </BrowserRouter>
          </LanguageGate>
        </AuthProvider>
      </ToastProvider>
    </QueryClientProvider>
  );
}

export default App;
