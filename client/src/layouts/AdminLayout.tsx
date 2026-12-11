import React, { useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  LayoutDashboard,
  ShoppingBag,
  Boxes,
  Factory,
  ShieldCheck,
  Users,
  IndianRupee,
  Truck,
  Sparkles,
  BarChart3,
  Bell,
  Settings,
  LogOut,
  Menu,
  X,
  Building2,
  ChevronDown,
  ChevronRight,
  ArrowLeft,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiFetch, getSelectedTenantId, setSelectedTenantId } from '../services/api';
import { useLanguage } from '../utils/i18n';
import { LanguageSwitch } from '../components/common/LanguageSwitch';
import kottravaiLogo from '../assets/kottravai-logo.png';

interface NavGroup {
  label: string;
  icon: React.ReactNode;
  to?: string;
  roles?: string[];
  children?: { label: string; to: string; roles?: string[] }[];
}

const NAV_ITEMS: NavGroup[] = [
  {
    label: 'Dashboard',
    icon: <LayoutDashboard className="h-4 w-4" />,
    to: '/dashboard',
    roles: ['owner', 'super_admin'],
  },
  {
    label: 'Owner BI & AI Chat',
    icon: <Sparkles className="h-4 w-4" />,
    to: '/business-intelligence',
    roles: ['owner', 'super_admin'],
  },
  {
    label: 'Workforce & Cluster BI',
    icon: <Users className="h-4 w-4" />,
    to: '/workforce-analytics',
    roles: ['owner', 'manager', 'cluster_head', 'supervisor', 'super_admin'],
  },
  {
    label: 'Orders & Customers',
    icon: <ShoppingBag className="h-4 w-4" />,
    roles: ['owner', 'supervisor', 'super_admin'],
    children: [
      { label: 'Order Overview', to: '/orders' },
      { label: 'Individual Orders', to: '/orders/individual' },
      { label: 'Bulk Orders', to: '/orders/bulk' },
      { label: 'Enterprise Clients', to: '/customers' },
      { label: 'Quotations', to: '/quotations' },
    ],
  },
  {
    label: 'Inventory & Procurement',
    icon: <Boxes className="h-4 w-4" />,
    roles: ['owner', 'supervisor', 'super_admin'],
    children: [
      { label: 'Raw Materials & Stock', to: '/inventory/materials' },
      { label: 'Products & BOMs', to: '/inventory' },
      { label: 'Purchase Requests', to: '/inventory/procurement' },
      { label: 'Suppliers', to: '/inventory/suppliers' },
    ],
  },
  {
    label: 'Production Management',
    icon: <Factory className="h-4 w-4" />,
    roles: ['owner', 'manager', 'cluster_head', 'supervisor', 'super_admin'],
    children: [
      { label: 'Production Overview', to: '/production' },
      { label: 'Production Planning', to: '/production/planning', roles: ['owner', 'supervisor', 'super_admin'] },
      { label: 'Bulk Order Allocation', to: '/production/allocation', roles: ['owner', 'supervisor', 'super_admin'] },
      { label: 'Batch Management', to: '/production/batches' },
      { label: 'Production Tracking', to: '/production/tracking' },
    ],
  },
  {
    label: 'Quality Control',
    icon: <ShieldCheck className="h-4 w-4" />,
    roles: ['owner', 'manager', 'cluster_head', 'supervisor', 'super_admin'],
    children: [
      { label: 'Quality Overview', to: '/quality' },
      { label: 'Inspections', to: '/quality/inspections' },
      { label: 'Defects & Rework', to: '/quality/defects' },
    ],
  },
  {
    label: 'Workforce Management',
    icon: <Users className="h-4 w-4" />,
    roles: ['owner', 'manager', 'cluster_head', 'supervisor', 'super_admin'],
    children: [
      { label: 'Artisan Directory', to: '/artisans' },
      { label: 'Skill Management', to: '/artisans/skills', roles: ['owner', 'supervisor', 'super_admin'] },
      { label: 'Attendance', to: '/artisans/attendance', roles: ['owner', 'supervisor', 'super_admin'] },
      { label: 'Performance Ratings', to: '/artisans/ratings' },
    ],
  },
  {
    label: 'Finance',
    icon: <IndianRupee className="h-4 w-4" />,
    roles: ['owner', 'super_admin'],
    children: [
      { label: 'Finance Overview', to: '/finance' },
      { label: 'Customer Payments', to: '/finance/customer-payments' },
      { label: 'Artisan Payments', to: '/finance/artisan-payments' },
      { label: 'Invoices', to: '/finance/invoices' },
      { label: 'Expenses', to: '/finance/expenses' },
    ],
  },
  {
    label: 'Logistics & Delivery',
    icon: <Truck className="h-4 w-4" />,
    roles: ['owner', 'supervisor', 'super_admin'],
    children: [
      { label: 'Dispatch Overview', to: '/logistics' },
      { label: 'Shipment Management', to: '/logistics/shipments' },
      { label: 'Partial Deliveries', to: '/logistics/deliveries' },
    ],
  },
  {
    label: 'AI Operations Centre',
    icon: <Sparkles className="h-4 w-4" />,
    to: '/ai-intelligence',
    roles: ['owner', 'manager', 'supervisor', 'super_admin'],
  },
  {
    label: 'Analytics & Reports',
    icon: <BarChart3 className="h-4 w-4" />,
    to: '/analytics',
    roles: ['owner', 'manager', 'super_admin'],
  },
  {
    label: 'Notifications',
    icon: <Bell className="h-4 w-4" />,
    to: '/notifications',
  },
  {
    label: 'Settings',
    icon: <Settings className="h-4 w-4" />,
    to: '/settings',
    roles: ['owner', 'super_admin'],
  },
];

export const AdminLayout: React.FC = () => {
  const { user, organization, logout } = useAuth();
  const { t, isTa } = useLanguage();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({
    'Orders & Customers': true,
    'Production Management': true,
  });

  const tenantId = user?.role === 'super_admin' ? getSelectedTenantId() : user?.organizationId;

  const { data: notifData } = useQuery({
    queryKey: ['notifications-badge', tenantId],
    queryFn: () => apiFetch<{ unreadCount: number }>('/notifications'),
    enabled: Boolean(tenantId),
    refetchInterval: 5000,
  });

  const toggleGroup = (label: string) => {
    setOpenGroups((prev) => ({ ...prev, [label]: !prev[label] }));
  };

  const sidebarContent = (
    <div className="flex h-full flex-col border-r border-[#EAE1E8] bg-white">
      <div className="flex items-center justify-between border-b border-[#EAE1E8] px-5 py-4">
        <Link
          to={
            user?.role === 'super_admin'
              ? '/super-admin'
              : user?.role && ['cluster_head', 'manager', 'supervisor'].includes(user.role)
                ? '/workforce-analytics'
                : '/dashboard'
          }
          className="flex flex-col gap-0.5"
        >
          <img
            src={kottravaiLogo}
            alt="Kottrav.ai"
            className="h-7 w-auto object-contain object-left"
          />
          <p className="text-[11px] text-[#746773]">{t('Rural Manufacturing ERP')}</p>
        </Link>
        <button className="lg:hidden text-[#746773]" onClick={() => setMobileOpen(false)}>
          <X className="h-5 w-5" />
        </button>
      </div>

      {user?.role === 'super_admin' && (
        <div className="border-b border-[#EAE1E8] bg-[#FAF7F2] px-4 py-2.5">
          <Link
            to="/super-admin"
            onClick={() => setMobileOpen(false)}
            className="flex items-center gap-2 rounded-lg bg-[#8E2485] px-3 py-2 text-xs font-medium text-white hover:bg-[#731B6B]"
          >
            <Building2 className="h-3.5 w-3.5" />
            {t('Platform Super Admin')}
          </Link>
        </div>
      )}

      <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-1">
        {tenantId ? (
          NAV_ITEMS.filter(
            (item) => !item.roles || (user?.role && item.roles.includes(user.role))
          ).map((group) => {
            if (group.to) {
              return (
                <NavLink
                  key={group.label}
                  to={group.to}
                  onClick={() => setMobileOpen(false)}
                  className={({ isActive }) =>
                    `flex items-center justify-between rounded-md px-3 py-2 text-[13px] transition-colors ${
                      isActive
                        ? 'bg-[#F7EDF6] font-semibold text-[#8E2485] shadow-[inset_2px_0_0_#8E2485]'
                        : 'font-medium text-[#3A2D39] hover:bg-[#FAF7F2] hover:text-[#2A1F29]'
                    }`
                  }
                >
                  <span className="flex items-center gap-2.5">
                    {group.icon}
                    {t(group.label)}
                  </span>
                  {group.label === 'Notifications' && (notifData?.unreadCount || 0) > 0 && (
                    <span className="rounded-full bg-[#C94D4D] px-1.5 py-0.5 text-[10px] font-semibold text-white">
                      {notifData?.unreadCount}
                    </span>
                  )}
                </NavLink>
              );
            }

            const isOpen = Boolean(openGroups[group.label]);
            return (
              <div key={group.label}>
                <button
                  type="button"
                  onClick={() => toggleGroup(group.label)}
                  className="flex w-full items-center justify-between rounded-md px-3 py-2 text-[13px] font-medium text-[#3A2D39] transition-colors hover:bg-[#FAF7F2] hover:text-[#2A1F29]"
                >
                  <span className="flex items-center gap-2.5">
                    {group.icon}
                    {t(group.label)}
                  </span>
                  {isOpen ? (
                    <ChevronDown className="h-3.5 w-3.5 text-[#746773]" />
                  ) : (
                    <ChevronRight className="h-3.5 w-3.5 text-[#746773]" />
                  )}
                </button>
                {isOpen && group.children && (
                  <div className="mt-0.5 ml-6 space-y-0.5 border-l border-[#EAE1E8] pl-3">
                    {group.children
                      .filter((child) => !child.roles || (user?.role && child.roles.includes(user.role)))
                      .map((child) => (
                      <NavLink
                        key={child.to}
                        to={child.to}
                        end
                        onClick={() => setMobileOpen(false)}
                        className={({ isActive }) =>
                          `block rounded-md px-2.5 py-1.5 text-xs transition-colors ${
                            isActive
                              ? 'bg-[#F7EDF6] font-semibold text-[#8E2485]'
                              : 'text-[#746773] hover:text-[#2A1F29]'
                          }`
                        }
                      >
                        {t(child.label)}
                      </NavLink>
                    ))}
                  </div>
                )}
              </div>
            );
          })
        ) : (
          <div className="rounded-lg border border-[#EAE1E8] bg-[#FAF7F2] p-3 text-xs text-[#746773]">
            Select an organization in the Super Admin Console to inspect its ERP workspace.
          </div>
        )}
      </nav>

      <div className="border-t border-[#EAE1E8] p-4">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="truncate text-xs font-semibold text-[#2A1F29]">{user?.name}</p>
            <p className="truncate text-[11px] capitalize text-[#746773]">
              {isTa ? t(user?.role || '') : user?.role.replace('_', ' ')}
            </p>
          </div>
          <button
            onClick={() => {
              logout();
              navigate('/login');
            }}
            title={t('Sign out')}
            className="rounded-lg p-1.5 text-[#746773] hover:bg-[#FAF7F2] hover:text-[#C94D4D]"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#FAF7F2] lg:flex">
      {/* Desktop Sidebar */}
      <aside className="no-print hidden lg:block lg:w-64 lg:shrink-0 lg:sticky lg:top-0 lg:h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="w-72">{sidebarContent}</div>
          <div className="flex-1 bg-black/30" onClick={() => setMobileOpen(false)} />
        </div>
      )}

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="no-print h-1 w-full bg-[#8E2485]" />
        <header className="no-print sticky top-0 z-30 flex items-center justify-between border-b border-[#EAE1E8] bg-white/95 px-4 py-3 backdrop-blur lg:px-6">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setMobileOpen(true)}
              className="rounded-md border border-[#DED3DC] p-1.5 text-[#2A1F29] lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <button
              type="button"
              onClick={() => {
                if (window.history.state && window.history.state.idx > 0) {
                  navigate(-1);
                } else {
                  const fallback =
                    user?.role === 'super_admin'
                      ? '/super-admin'
                      : user?.role && ['cluster_head', 'manager', 'supervisor'].includes(user.role)
                        ? '/workforce-analytics'
                        : '/dashboard';
                  navigate(fallback);
                }
              }}
              className="inline-flex h-7 items-center gap-1 rounded-md border border-[#DED3DC] bg-white px-2.5 text-xs font-medium text-[#3A2D39] shadow-[0_1px_1px_rgba(42,31,41,0.03)] transition-colors hover:bg-[#FAF7F2] hover:border-[#C9B7C6]"
              title="Go back to previous page"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              {t('Back')}
            </button>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-sm font-semibold text-[#2A1F29]">
                  {organization?.name || t('Kottrav.ai Platform Administration')}
                </span>
                {organization && (
                  <span className="hidden sm:inline-block rounded-full bg-[#F7EDF6] px-2 py-0.5 text-[11px] font-medium text-[#8E2485]">
                    {organization.location}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <LanguageSwitch />
            {user?.role === 'super_admin' && getSelectedTenantId() && (
              <button
                onClick={() => {
                  setSelectedTenantId(null);
                  navigate('/super-admin');
                }}
                className="rounded-lg border border-[#EAE1E8] px-2.5 py-1 text-xs font-medium text-[#8E2485] hover:bg-[#FAF7F2]"
              >
                {t('Exit Tenant View')}
              </button>
            )}
            {tenantId && (
              <>
                {(user?.role === 'owner' || user?.role === 'supervisor' || user?.role === 'super_admin') && (
                  <Link
                    to="/orders/create"
                    className="hidden sm:inline-flex h-8 items-center rounded-md border border-[#7D1D75] bg-[#8E2485] px-3 text-xs font-medium text-white shadow-[0_1px_1px_rgba(42,31,41,0.12),inset_0_1px_0_rgba(255,255,255,0.16)] transition-colors hover:bg-[#731B6B]"
                  >
                    {t('+ New Order')}
                  </Link>
                )}
                <Link
                  to="/notifications"
                  className="relative rounded-md border border-[#DED3DC] bg-white p-1.5 text-[#3A2D39] shadow-[0_1px_1px_rgba(42,31,41,0.03)] transition-colors hover:bg-[#FAF7F2]"
                >
                  <Bell className="h-4 w-4" />
                  {(notifData?.unreadCount || 0) > 0 && (
                    <span className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-[#C94D4D] text-[10px] font-bold text-white">
                      {notifData?.unreadCount}
                    </span>
                  )}
                </Link>
              </>
            )}
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
};
