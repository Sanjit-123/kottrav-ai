import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, Navigate } from 'react-router-dom';
import {
  ShoppingBag,
  Clock,
  CheckCircle2,
  Factory,
  Users,
  IndianRupee,
  AlertTriangle,
  Sparkles,
  Plus,
  Activity,
  Download,
  TrendingUp,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  PieChart,
  Pie,
  Cell,
  CartesianGrid,
} from 'recharts';
import { apiFetch, downloadCsv, getSelectedTenantId } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { useLanguage } from '../../utils/i18n';
import { KPICard } from '../../components/common/KPICard';
import { Card, CardBody, CardHeader } from '../../components/ui/Card';
import { StatusBadge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { LoadingState, ErrorState } from '../../components/common/StateViews';
import { formatCurrency, formatDate } from '../../utils/format';

const COLORS = ['#8E2485', '#B07D4F', '#D99126', '#C94D4D'];

export const DashboardPage: React.FC = () => {
  const { user } = useAuth();
  const { notify } = useToast();
  const { t, isTa } = useLanguage();
  const isAuthorized = Boolean(user && ['owner', 'super_admin'].includes(user.role));
  const hasTenant = user?.role !== 'super_admin' || Boolean(getSelectedTenantId());

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['main-dashboard', user?.id, getSelectedTenantId()],
    queryFn: () => apiFetch<any>('/analytics/dashboard'),
    enabled: isAuthorized && hasTenant,
    refetchInterval: 5000,
  });

  if (user && !isAuthorized) {
    if (user.role === 'artisan') return <Navigate to="/artisan/home" replace />;
    return <Navigate to="/workforce-analytics" replace />;
  }
  if (user?.role === 'super_admin' && !hasTenant) {
    return <Navigate to="/super-admin" replace />;
  }

  if (isLoading) return <LoadingState message="Loading organization ERP telemetry..." />;
  if (error) return <ErrorState message={(error as Error).message} onRetry={refetch} />;

  const {
    kpis,
    orderAnalytics,
    productionAnalytics,
    inventoryAlerts,
    artisanOverview,
    revenueReport,
    aiInsights,
    recentActivities,
  } = data;

  const bulkCount =
    orderAnalytics.individualVsBulk.find((x: any) => x.name === 'Bulk Orders')?.value || 0;
  const individualCount =
    orderAnalytics.individualVsBulk.find((x: any) => x.name === 'Individual Orders')?.value || 0;
  const fulfillmentRate =
    kpis.totalOrders > 0 ? Math.round((kpis.completedOrders / kpis.totalOrders) * 100) : 0;

  const handleDownloadRevenueReport = async () => {
    try {
      await downloadCsv('revenue', '', 'kottrav-admin-revenue-report.csv');
      notify(t('Downloaded Admin Revenue & Analytics Report (CSV)', 'நிர்வாக வருவாய் அறிக்கை (CSV) பதிவிறக்கம் செய்யப்பட்டது'));
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  const orderStatusLabel = `${kpis.activeOrders} ${t('active')} • ${kpis.pendingOrders} ${t('pending')}`;

  return (
    <div className="space-y-6">
      {/* Header & Quick Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#2A1F29]">{t('Operations Dashboard')}</h1>
          <p className="text-xs text-[#746773]">
            {t('Live manufacturing overview across orders, inventory, artisan clusters, and finance.')}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            to="/orders/create?type=individual"
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#EAE1E8] bg-white px-3 py-1.5 text-xs font-medium text-[#2A1F29] hover:bg-[#FAF7F2]"
          >
            <Plus className="h-3.5 w-3.5" /> {t('Create Order')}
          </Link>
          <Link
            to="/orders/create?type=bulk"
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#8E2485] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#731B6B]"
          >
            <Plus className="h-3.5 w-3.5" /> {t('Create Bulk Order')}
          </Link>
          <Link
            to="/artisans"
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#EAE1E8] bg-white px-3 py-1.5 text-xs font-medium text-[#2A1F29] hover:bg-[#FAF7F2]"
          >
            {t('Register Artisan')}
          </Link>
          <Link
            to="/inventory/materials"
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#EAE1E8] bg-white px-3 py-1.5 text-xs font-medium text-[#2A1F29] hover:bg-[#FAF7F2]"
          >
            {t('Add Inventory')}
          </Link>
          <Link
            to="/production/allocation"
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#8E2485]/30 bg-[#F7EDF6] px-3 py-1.5 text-xs font-medium text-[#8E2485] hover:bg-[#EFDCEE]"
          >
            <Sparkles className="h-3.5 w-3.5" /> {t('Bulk Allocation')}
          </Link>
        </div>
      </div>

      {/* 8 Executive KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KPICard
          title="Total Orders"
          value={kpis.totalOrders}
          badge={`${bulkCount} ${t('Bulk', 'மொத்தம்')}`}
          subtitle={orderStatusLabel}
          icon={<ShoppingBag />}
          to="/orders"
        />
        <KPICard
          title="Active Production Batches"
          value={kpis.activeProductionBatches}
          badge={
            productionAnalytics.delayedBatches > 0
              ? `${productionAnalytics.delayedBatches} ${t('delayed', 'தாமதம்')}`
              : t('On Track')
          }
          subtitle={`${productionAnalytics.completionPercentage}% ${t('verified unit completion', 'சரிபார்க்கப்பட்ட அலகு முடிவு')}`}
          icon={<Factory />}
          accent={productionAnalytics.delayedBatches > 0 ? 'warning' : 'primary'}
          to="/production/batches"
        />
        <KPICard
          title="Completed Orders"
          value={kpis.completedOrders}
          badge={`${fulfillmentRate}% ${t('rate', 'விகிதம்')}`}
          subtitle={`${kpis.pendingOrders} ${t('orders awaiting material/action', 'பொருள்/நடவடிக்கை காத்திருக்கும் ஆர்டர்கள்')}`}
          icon={<CheckCircle2 />}
          accent="success"
          to="/orders"
        />
        <KPICard
          title="Registered Artisans"
          value={kpis.registeredArtisans}
          badge={`${t('Avg', 'சராசரி')} ${artisanOverview.averageRating}`}
          subtitle={`${artisanOverview.availableArtisans} ${t('available')} • ${artisanOverview.activeArtisans} ${t('active')}`}
          icon={<Users />}
          to="/artisans"
        />
        <KPICard
          title="Active Orders"
          value={kpis.activeOrders}
          badge="In Progress"
          subtitle={`${bulkCount} ${t('enterprise bulk', 'நிறுவன மொத்தம்')} • ${individualCount} ${t('individual', 'தனிப்பட்ட')}`}
          icon={<Clock />}
          to="/orders"
        />
        <KPICard
          title="Pending Orders"
          value={kpis.pendingOrders}
          badge={kpis.pendingOrders > 0 ? 'Action Needed' : 'Clear'}
          subtitle={`${productionAnalytics.upcomingDeadlines.length} ${t('upcoming deadline(s)', 'வரவிருக்கும் காலக்கெடு')}`}
          accent={kpis.pendingOrders > 0 ? 'warning' : 'success'}
          icon={<AlertTriangle />}
          to="/orders"
        />
        <KPICard
          title="Total Revenue"
          value={formatCurrency(kpis.totalRevenue)}
          badge={`${revenueReport?.grossMarginPct ?? 0}% ${t('margin', 'லாபம்')}`}
          subtitle={`${formatCurrency(revenueReport?.collectedCash ?? 0)} ${t('cash collected', 'ரொக்கம் வசூல்')}`}
          accent="success"
          icon={<IndianRupee />}
          to="/analytics"
        />
        <KPICard
          title="Pending Payments"
          value={formatCurrency(kpis.pendingPayments)}
          badge="Due Balance"
          subtitle={`${formatCurrency(revenueReport?.pendingReceivables ?? 0)} ${t('customer', 'வாடிக்கையாளர்')} • ${formatCurrency(revenueReport?.pendingArtisanWages ?? 0)} ${t('artisan')}`}
          accent="warning"
          icon={<IndianRupee />}
          to="/finance"
        />
      </div>

      {/* Admin Revenue & Financial Analytics Report */}
      {revenueReport && (
        <Card>
          <CardHeader
            title="Admin Revenue & Analytics Report"
            subtitle="Verified revenue, collections, recorded production costs, and estimated contribution"
            action={
              <div className="flex flex-wrap items-center gap-2">
                <Button size="sm" variant="outline" onClick={handleDownloadRevenueReport}>
                  <Download className="h-3.5 w-3.5" /> {t('Export Revenue CSV', 'வருவாய் CSV ஏற்றுமதி')}
                </Button>
                <Link to="/analytics">
                  <Button size="sm">
                    <TrendingUp className="h-3.5 w-3.5" /> {t('Full Analytics Report')}
                  </Button>
                </Link>
              </div>
            }
          />
          <CardBody>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
              <div className="rounded-lg border border-[#EDE5EC] bg-[#FAF7F9] px-3.5 py-2.5">
                <p className="text-[11px] font-medium uppercase tracking-wide text-[#746773]">
                  {t('Gross Order Revenue', 'மொத்த ஆர்டர் வருவாய்')}
                </p>
                <p className="mt-1 text-base font-bold text-[#2A1F29] tabular-nums">{formatCurrency(revenueReport.totalRevenue)}</p>
                <p className="mt-0.5 text-[11px] text-[#746773]">{t('Bulk', 'மொத்தம்')}: {formatCurrency(revenueReport.bulkRevenue)}</p>
              </div>
              <div className="rounded-lg border border-[#D5ECDF] bg-[#F4FBF7] px-3.5 py-2.5">
                <p className="text-[11px] font-medium uppercase tracking-wide text-[#1E7E47]">
                  {t('Cash Collected', 'வசூலித்த தொகை')}
                </p>
                <p className="mt-1 text-base font-bold text-[#1E7E47] tabular-nums">{formatCurrency(revenueReport.collectedCash)}</p>
                <p className="mt-0.5 text-[11px] text-[#4C7F61]">{t('Individual', 'தனிப்பட்ட')}: {formatCurrency(revenueReport.individualRevenue)}</p>
              </div>
              <div className="rounded-lg border border-[#F3DFB4] bg-[#FEF9EE] px-3.5 py-2.5">
                <p className="text-[11px] font-medium uppercase tracking-wide text-[#9A600D]">
                  {t('Receivables Pending', 'வரவேண்டிய நிலுவை')}
                </p>
                <p className="mt-1 text-base font-bold text-[#9A600D] tabular-nums">{formatCurrency(revenueReport.pendingReceivables)}</p>
                <p className="mt-0.5 text-[11px] text-[#9A600D]">{t('Awaiting settlement', 'கட்டணம் காத்திருப்பு')}</p>
              </div>
              <div className="rounded-lg border border-[#EDE5EC] bg-white px-3.5 py-2.5">
                <p className="text-[11px] font-medium uppercase tracking-wide text-[#746773]">
                  {t('Recorded Costs', 'பதிவான செலவுகள்')}
                </p>
                <p className="mt-1 text-base font-bold text-[#2A1F29] tabular-nums">{formatCurrency(revenueReport.totalExpenses)}</p>
                <p className="mt-0.5 text-[11px] text-[#746773]">{t('Wages + Procurement + Ops', 'ஊதியம் + கொள்முதல் + நிர்வாகம்')}</p>
              </div>
              <div className="rounded-lg border border-[#EDE5EC] bg-white px-3.5 py-2.5">
                <p className="text-[11px] font-medium uppercase tracking-wide text-[#746773]">
                  {t('Artisan Wages Due', 'கைவினைஞர் ஊதிய நிலுவை')}
                </p>
                <p className="mt-1 text-base font-bold text-[#8E2485] tabular-nums">{formatCurrency(revenueReport.pendingArtisanWages)}</p>
                <p className="mt-0.5 text-[11px] text-[#746773]">{t('Total wages', 'மொத்த ஊதியம்')}: {formatCurrency(revenueReport.artisanWages)}</p>
              </div>
              <div className="rounded-lg border border-[#EAD3E7] bg-[#F7EDF6] px-3.5 py-2.5">
                <p className="text-[11px] font-medium uppercase tracking-wide text-[#7D1E75]">
                  {t('Est. Gross Contribution', 'மதிப்பிடப்பட்ட மொத்த லாபம்')}
                </p>
                <p className="mt-1 text-base font-bold text-[#7D1E75] tabular-nums">{formatCurrency(revenueReport.grossContribution)}</p>
                <p className="mt-0.5 text-[11px] font-medium text-[#8E2485]">{t('Margin', 'வரம்பு')}: {revenueReport.grossMarginPct}%</p>
              </div>
            </div>
          </CardBody>
        </Card>
      )}

      {/* Section A & B: Order Analytics & Production Analytics */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader
            title="Order Analytics — Monthly Trends"
            subtitle="Individual vs Enterprise Bulk order volume"
          />
          <CardBody className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={orderAnalytics.monthlyTrends}>
                <CartesianGrid strokeDasharray="3 3" stroke="#EAE1E8" />
                <XAxis dataKey="month" tick={{ fontSize: 12, fill: '#746773' }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#746773' }} />
                <Tooltip />
                <Bar dataKey="bulk" name={t('Bulk Orders')} fill="#8E2485" radius={[4, 4, 0, 0]} />
                <Bar dataKey="individual" name={t('Individual Orders')} fill="#B07D4F" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Order Mix" subtitle="Individual vs Bulk Orders" />
          <CardBody className="h-64 flex flex-col items-center justify-center">
            <ResponsiveContainer width="100%" height="80%">
              <PieChart>
                <Pie
                  data={orderAnalytics.individualVsBulk}
                  dataKey="value"
                  nameKey="name"
                  innerRadius={45}
                  outerRadius={72}
                  paddingAngle={4}
                >
                  {orderAnalytics.individualVsBulk.map((_: any, index: number) => (
                    <Cell key={index} fill={COLORS[index % COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
            <div className="flex gap-4 text-xs text-[#746773]">
              {orderAnalytics.individualVsBulk.map((entry: any, idx: number) => (
                <span key={entry.name} className="flex items-center gap-1.5">
                  <span
                    className="h-2.5 w-2.5 rounded-full"
                    style={{ backgroundColor: COLORS[idx % COLORS.length] }}
                  />
                  {t(entry.name)}: <strong className="text-[#2A1F29]">{entry.value}</strong>
                </span>
              ))}
            </div>
          </CardBody>
        </Card>
      </div>

      {/* Section B, C, D: Production Deadlines, Inventory Alerts, Artisan Overview */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader
            title="Production & Deadlines"
            subtitle={
              isTa
                ? `${productionAnalytics.activeBatches} செயல் • ${productionAnalytics.delayedBatches} தாமதம்`
                : `${productionAnalytics.activeBatches} active • ${productionAnalytics.delayedBatches} delayed`
            }
          />
          <CardBody className="space-y-3">
            {productionAnalytics.upcomingDeadlines.length === 0 ? (
              <p className="text-xs text-[#746773]">{t('No upcoming active deadlines.')}</p>
            ) : (
              productionAnalytics.upcomingDeadlines.map((d: any) => (
                <Link
                  key={d.id}
                  to={`/orders/${d.id}`}
                  className="block rounded-lg border border-[#EAE1E8] p-3 hover:bg-[#FAF7F2]"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-[#2A1F29]">{d.orderNumber}</span>
                    <StatusBadge status={d.status} />
                  </div>
                  <p className="mt-1 text-xs text-[#746773]">{d.customerName}</p>
                  <div className="mt-2 flex items-center justify-between text-[11px] text-[#746773]">
                    <span>{t('Due', 'கெடு')} {formatDate(d.deadline)}</span>
                    <span className="font-medium text-[#8E2485]">{d.progressPct}% {t('produced', 'உற்பத்தி')}</span>
                  </div>
                </Link>
              ))
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="Inventory Alerts"
            subtitle={
              isTa
                ? `${inventoryAlerts.lowStockCount} குறைவு • ${inventoryAlerts.outOfStockCount} தீர்ந்தது • ${inventoryAlerts.pendingProcurementCount} கொள்முதல்`
                : `${inventoryAlerts.lowStockCount} low • ${inventoryAlerts.outOfStockCount} out • ${inventoryAlerts.pendingProcurementCount} POs`
            }
          />
          <CardBody className="space-y-2.5">
            {inventoryAlerts.lowMaterials.length === 0 ? (
              <div className="rounded-lg bg-[#E9F5EE] p-3 text-xs text-[#249A57]">
                {t('All raw materials are currently above minimum stock levels.')}
              </div>
            ) : (
              inventoryAlerts.lowMaterials.map((m: any) => (
                <div
                  key={m._id}
                  className="flex items-center justify-between rounded-lg border border-[#F1CACA] bg-[#FBEDED]/50 p-3"
                >
                  <div>
                    <p className="text-xs font-semibold text-[#2A1F29]">{m.name}</p>
                    <p className="text-[11px] text-[#746773]">
                      {t('Min:', 'குறைந்தபட்சம்:')} {m.minimumStockLevel} {m.unit}
                    </p>
                  </div>
                  <span className="text-xs font-bold text-[#C94D4D]">
                    {m.availableQuantity} {m.unit}
                  </span>
                </div>
              ))
            )}
            <Link
              to="/inventory/procurement"
              className="block text-center text-xs font-medium text-[#8E2485] hover:underline pt-1"
            >
              {t('Open Procurement & Purchase Requests →')}
            </Link>
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="Artisan Cluster Overview"
            subtitle={
              isTa
                ? `சராசரி மதிப்பீடு: ${artisanOverview.averageRating}/100`
                : `Avg Rating: ${artisanOverview.averageRating}/100`
            }
          />
          <CardBody className="space-y-2.5">
            {artisanOverview.topPerformers.map((a: any) => (
              <Link
                key={a._id}
                to={`/artisans/${a._id}`}
                className="flex items-center justify-between rounded-lg border border-[#EAE1E8] p-2.5 hover:bg-[#FAF7F2]"
              >
                <div>
                  <p className="text-xs font-semibold text-[#2A1F29]">{t(a.name)}</p>
                  <p className="text-[11px] text-[#746773]">
                    {t(a.clusterName)} • {t('Cap:', 'திறன்:')} {Math.max(0, a.maxCapacity - a.currentCommittedLoad)}/{a.maxCapacity}
                  </p>
                </div>
                <span className="rounded-full bg-[#F7EDF6] px-2.5 py-1 text-xs font-bold text-[#8E2485]">
                  {a.currentRating}
                </span>
              </Link>
            ))}
          </CardBody>
        </Card>
      </div>

      {/* Section E & F: AI Insights & Recent Activities */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader
            title="AI Operations Insights"
            subtitle="Rule-based & live telemetry recommendations"
            action={
              <Link to="/ai-intelligence" className="text-xs font-medium text-[#8E2485] hover:underline">
                {t('Open AI Centre')}
              </Link>
            }
          />
          <CardBody className="space-y-2.5">
            {aiInsights.map((insight: any, idx: number) => (
              <Link
                key={idx}
                to={insight.link}
                className="block rounded-lg border border-[#EAE1E8] p-3 hover:bg-[#FAF7F2]"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#8E2485]">{t(insight.category)}</span>
                  <StatusBadge status={insight.severity === 'danger' ? 'shortage' : insight.severity === 'warning' ? 'pending' : 'confirmed'} label={insight.severity} />
                </div>
                <p className="mt-1 text-xs text-[#2A1F29]">{insight.message}</p>
              </Link>
            ))}
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Recent Activities" subtitle="Audited ERP events" />
          <CardBody className="space-y-2.5">
            {recentActivities.length === 0 ? (
              <p className="text-xs text-[#746773]">{t('No recent audit activity recorded.')}</p>
            ) : (
              recentActivities.slice(0, 6).map((log: any) => (
                <div key={log._id} className="flex items-start gap-2.5 border-b border-[#EAE1E8] pb-2.5 last:border-0 last:pb-0">
                  <Activity className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#B07D4F]" />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs text-[#2A1F29]">{log.summary}</p>
                    <p className="text-[11px] text-[#746773]">
                      {log.actorName} ({log.actorRole}) • {formatDate(log.createdAt)}
                    </p>
                  </div>
                </div>
              ))
            )}
          </CardBody>
        </Card>
      </div>
    </div>
  );
};
