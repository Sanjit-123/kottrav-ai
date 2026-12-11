import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  Users,
  CheckCircle2,
  Clock,
  AlertTriangle,
  Award,
  ShieldCheck,
  ArrowUpRight,
  Flag,
  BellRing,
  Download,
  Printer,
  PackageCheck,
  Hammer,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Legend,
} from 'recharts';
import { apiFetch, downloadCsv } from '../../services/api';
import { useToast } from '../../context/ToastContext';
import { KPICard } from '../../components/common/KPICard';
import { Card, CardBody, CardHeader } from '../../components/ui/Card';
import { StatusBadge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Modal';
import { LoadingState, ErrorState } from '../../components/common/StateViews';
import { formatCurrency, formatDate, formatNumber } from '../../utils/format';
import { useLanguage } from '../../utils/i18n';

const MONITORING_BADGE_MAP: Record<string, string> = {
  Completed: 'completed',
  'On Track': 'confirmed',
  'Approaching Deadline': 'pending',
  'Awaiting Verification': 'pending_verification',
  'Rework Required': 'rework_required',
  Delayed: 'shortage',
};

export const WorkforceIntelligencePage: React.FC = () => {
  const { notify } = useToast();
  const { lang, t } = useLanguage();
  const isTa = lang === 'ta';
  const qc = useQueryClient();

  const [cluster, setCluster] = useState('all');
  const [search, setSearch] = useState('');
  const [minRating, setMinRating] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [hasPending, setHasPending] = useState(false);
  const [hasDelayed, setHasDelayed] = useState(false);
  const [granularity, setGranularity] = useState('all');
  const [monitorFilter, setMonitorFilter] = useState('all');
  const [selectedArtisan, setSelectedArtisan] = useState<any>(null);
  const [verifyTarget, setVerifyTarget] = useState<any>(null);
  const [verifyQty, setVerifyQty] = useState(0);
  const [delayReason, setDelayReason] = useState('none');
  const [escalateOpen, setEscalateOpen] = useState(false);
  const [escalateForm, setEscalateForm] = useState({
    clusterName: '',
    batchNumber: '',
    issueType: 'delay_escalation',
    message: '',
  });

  const qs = new URLSearchParams();
  if (cluster !== 'all') qs.set('cluster', cluster);
  if (search.trim()) qs.set('search', search.trim());
  if (minRating) qs.set('minRating', minRating);
  if (statusFilter) qs.set('status', statusFilter);
  if (hasPending) qs.set('hasPending', 'true');
  if (hasDelayed) qs.set('hasDelayed', 'true');
  if (granularity !== 'all') qs.set('granularity', granularity);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: [
      'cluster-workforce',
      cluster,
      search,
      minRating,
      statusFilter,
      hasPending,
      hasDelayed,
      granularity,
    ],
    queryFn: () => apiFetch<any>(`/analytics/cluster/overview?${qs.toString()}`),
  });

  const verifyMut = useMutation({
    mutationFn: () =>
      apiFetch(`/production/batches/${verifyTarget.batchId}/verify`, {
        method: 'POST',
        body: JSON.stringify({ verifiedQuantity: Number(verifyQty), delayReason }),
      }),
    onSuccess: () => {
      notify('Completed work verified');
      setVerifyTarget(null);
      qc.invalidateQueries({ queryKey: ['cluster-workforce'] });
    },
    onError: (err: any) => notify(err.message, 'error'),
  });

  const escalateMut = useMutation({
    mutationFn: () =>
      apiFetch('/analytics/cluster/escalate', {
        method: 'POST',
        body: JSON.stringify({
          ...escalateForm,
          clusterName: escalateForm.clusterName || data?.scope?.allowedClusters?.[0] || 'Main Cluster',
        }),
      }),
    onSuccess: () => {
      notify('Issue escalated to Organization Owner and logged');
      setEscalateOpen(false);
      setEscalateForm({ clusterName: '', batchNumber: '', issueType: 'delay_escalation', message: '' });
    },
    onError: (err: any) => notify(err.message, 'error'),
  });

  const remindMut = useMutation({
    mutationFn: (payload: { batchId?: string; sendAllPending?: boolean }) =>
      apiFetch<{ sentCount: number; message: string }>('/ai/task-reminders/send', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onSuccess: (res) => {
      notify(res.message);
      qc.invalidateQueries({ queryKey: ['ai-task-reminders'] });
    },
    onError: (err: any) => notify(err.message, 'error'),
  });

  if (isLoading) return <LoadingState message="Loading Cluster Workforce Intelligence..." />;
  if (error) return <ErrorState message={(error as Error).message} onRetry={refetch} />;

  const { scope, overview, artisans, pendingWorkMonitoring, charts, artisanPayments } = data;
  const visibleWorkItems = (pendingWorkMonitoring.items || []).filter((w: any) =>
    monitorFilter === 'all' ? true : w.monitoringStatus === monitorFilter
  );

  const avgQualityScore =
    artisans.length > 0
      ? (artisans.reduce((s: number, a: any) => s + (a.qualityScore || 0), 0) / artisans.length).toFixed(1)
      : '0';
  const avgOnTimeScore =
    artisans.length > 0
      ? (artisans.reduce((s: number, a: any) => s + (a.onTimeScore || 0), 0) / artisans.length).toFixed(1)
      : '0';
  const avgEfficiencyScore =
    artisans.length > 0
      ? (artisans.reduce((s: number, a: any) => s + (a.efficiencyScore || 0), 0) / artisans.length).toFixed(1)
      : '0';
  const completionPct =
    overview.assignedWork > 0 ? Math.round((overview.completedWork / overview.assignedWork) * 100) : 0;
  const clusterWagesPaid = (artisanPayments || [])
    .filter((p: any) => p.status === 'paid')
    .reduce((s: number, p: any) => s + (p.amount || 0), 0);
  const clusterWagesPending = (artisanPayments || [])
    .filter((p: any) => ['pending', 'approved'].includes(p.status))
    .reduce((s: number, p: any) => s + (p.amount || 0), 0);

  const handleExportArtisanReport = async () => {
    try {
      await downloadCsv('cluster-artisans', qs.toString(), 'kottrav-cluster-artisan-report.csv');
      notify('Downloaded Cluster Artisan Analytics Report (CSV)');
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Scope Badge */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Users className="h-5 w-5 text-[#8E2485]" />
            <h1 className="text-xl font-bold text-[#2A1F29]">
              {t('Workforce & Cluster Head Analytics Dashboard')}
            </h1>
          </div>
          <p className="text-xs text-[#746773]">
            {t('Authorized Scope:', 'அங்கீகரிக்கப்பட்ட வரம்பு:')}{' '}
            <strong className="text-[#8E2485]">{scope.allowedClusters.map((c: string) => t(c)).join(', ')}</strong> •{' '}
            {t(scope.timePeriod)}
          </p>
        </div>

        <div className="flex flex-wrap gap-2 print:hidden">
          <Button size="sm" onClick={handleExportArtisanReport}>
            <Download className="h-3.5 w-3.5" /> {t('Export Artisan Report (CSV)')}
          </Button>
          <Button size="sm" variant="outline" onClick={() => window.print()}>
            <Printer className="h-3.5 w-3.5" /> {t('Print Report')}
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              setEscalateForm((f) => ({ ...f, clusterName: scope.allowedClusters[0] || '' }));
              setEscalateOpen(true);
            }}
          >
            <Flag className="h-3.5 w-3.5" /> {t('Escalate / Request Reallocation')}
          </Button>
          <Link to="/quality">
            <Button size="sm" variant="outline">
              {t('Quality Inspections')}
            </Button>
          </Link>
        </div>
      </div>

      {/* Filters Bar */}
      <Card className="p-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('Search artisan name or code...', 'கைவினைஞர் பெயர் அல்லது குறியீட்டைத் தேடுங்கள்...')}
            className="rounded-lg border border-[#EAE1E8] px-3 py-1.5 text-xs"
          />
          <select
            value={cluster}
            onChange={(e) => setCluster(e.target.value)}
            className="rounded-lg border border-[#EAE1E8] bg-white px-3 py-1.5 text-xs"
          >
            {scope.availableClusterFilters.length > 1 && (
              <option value="all">{t('All Allowed Clusters', 'அனைத்து தொகுப்புகள்')}</option>
            )}
            {scope.availableClusterFilters.map((c: string) => (
              <option key={c} value={c}>{t(c)}</option>
            ))}
          </select>
          <select
            value={minRating}
            onChange={(e) => setMinRating(e.target.value)}
            className="rounded-lg border border-[#EAE1E8] bg-white px-3 py-1.5 text-xs"
          >
            <option value="">{t('All Ratings', 'அனைத்து மதிப்பீடுகள்')}</option>
            <option value="90">{t('Rating 90+', 'மதிப்பீடு 90+')}</option>
            <option value="85">{t('Rating 85+', 'மதிப்பீடு 85+')}</option>
            <option value="75">{t('Rating 75+', 'மதிப்பீடு 75+')}</option>
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-lg border border-[#EAE1E8] bg-white px-3 py-1.5 text-xs"
          >
            <option value="">{t('All Statuses')}</option>
            <option value="active">{t('Active (Available/Busy)', 'செயலில் (கிடைக்கும்/பணியில்)')}</option>
            <option value="inactive">{t('Inactive / Suspended', 'செயலற்றது / இடைநிறுத்தம்')}</option>
          </select>
          <select
            value={granularity}
            onChange={(e) => setGranularity(e.target.value)}
            className="rounded-lg border border-[#EAE1E8] bg-white px-3 py-1.5 text-xs"
          >
            <option value="all">{t('All Dates', 'அனைத்து தேதிகள்')}</option>
            <option value="weekly">{t('Last 7 Days')}</option>
            <option value="monthly">{t('This Month')}</option>
            <option value="quarterly">{t('This Quarter')}</option>
          </select>
          <div className="flex items-center gap-3 text-xs">
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input type="checkbox" checked={hasPending} onChange={(e) => setHasPending(e.target.checked)} />
              {t('Pending', 'நிலுவை')}
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input type="checkbox" checked={hasDelayed} onChange={(e) => setHasDelayed(e.target.checked)} />
              {t('Delayed')}
            </label>
          </div>
        </div>
      </Card>

      {/* A. 8 Executive Cluster Performance KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KPICard
          title="Total Artisans"
          value={overview.totalArtisans}
          badge={isTa ? `${overview.capacityUtilizationPct}% பயன்பாடு` : `${overview.capacityUtilizationPct}% Utilized`}
          subtitle={
            isTa
              ? `${scope.allowedClusters.map((c: string) => t(c)).join(', ')} தொகுப்பில் ${overview.activeArtisans} செயலில்`
              : `${overview.activeArtisans} active in ${scope.allowedClusters.join(', ')}`
          }
          icon={<Users />}
        />
        <KPICard
          title="Active Artisans"
          value={overview.activeArtisans}
          badge="Ready / Busy"
          subtitle={
            isTa
              ? `${Math.max(0, overview.totalArtisans - overview.activeArtisans)} பேர் கிடைக்கவில்லை`
              : `${Math.max(0, overview.totalArtisans - overview.activeArtisans)} unavailable or off-duty`
          }
          icon={<CheckCircle2 />}
          accent="success"
        />
        <KPICard
          title="Assigned Work"
          value={formatNumber(overview.assignedWork)}
          badge={isTa ? `${completionPct}% முடிவு` : `${completionPct}% done`}
          subtitle={
            isTa
              ? `முடிந்தது: ${formatNumber(overview.completedWork)} அலகுகள்`
              : `Completed: ${formatNumber(overview.completedWork)} units`
          }
          icon={<Hammer />}
        />
        <KPICard
          title="Completed Work (Verified)"
          value={formatNumber(overview.completedWork)}
          badge="Supervisor Verified"
          subtitle={
            isTa
              ? `மீதமுள்ள வேலை: ${formatNumber(overview.pendingWork)} அலகுகள்`
              : `${formatNumber(overview.pendingWork)} units still remaining`
          }
          icon={<PackageCheck />}
          accent="success"
        />
        <KPICard
          title="Pending Work"
          value={formatNumber(overview.pendingWork)}
          badge="Open Balance"
          subtitle={
            isTa
              ? `${pendingWorkMonitoring.items?.length || 0} செயலில் உள்ள தொகுதிகள்`
              : `${pendingWorkMonitoring.items?.length || 0} active cluster batches`
          }
          icon={<Clock />}
          accent="warning"
        />
        <KPICard
          title="Delayed Work"
          value={formatNumber(overview.delayedWork)}
          badge={overview.delayedWork > 0 ? 'At Risk' : 'On Schedule'}
          subtitle={
            overview.delayedWork > 0
              ? t('Requires supervisor follow-up', 'மேற்பார்வையாளர் கண்காணிப்பு தேவை')
              : t('Zero overdue cluster units', 'தாமதமான அலகுகள் எதுவும் இல்லை')
          }
          icon={<AlertTriangle />}
          accent={overview.delayedWork > 0 ? 'danger' : 'success'}
        />
        <KPICard
          title="Avg Artisan Rating"
          value={`${overview.averageArtisanRating}/100`}
          badge="Weighted 100-pt"
          subtitle={
            isTa
              ? `தரம் ${avgQualityScore} • நேரத்திற்கு ${avgOnTimeScore}`
              : `Quality avg ${avgQualityScore} • On-Time avg ${avgOnTimeScore}`
          }
          icon={<Award />}
        />
        <KPICard
          title="Quality Pass Rate"
          value={`${overview.qualityPassRate}%`}
          badge="Inspected"
          subtitle={
            isTa
              ? `தொகுப்பு செயல்திறன் சராசரி: ${avgEfficiencyScore}/100`
              : `Cluster efficiency avg: ${avgEfficiencyScore}/100`
          }
          icon={<ShieldCheck />}
          accent="success"
        />
      </div>

      {/* Cluster Head Artisan Analytics Report Summary */}
      <Card>
        <CardHeader
          title="Cluster Artisan Analytics Report"
          subtitle={
            isTa
              ? `${scope.allowedClusters.map((c: string) => t(c)).join(', ')} வரம்பிற்கு மட்டும் • எடையுள்ள மதிப்பீடு, உற்பத்தி & ஊதியம்`
              : `Scoped solely to ${scope.allowedClusters.join(', ')} • Weighted scoring, yield & cluster wage liability`
          }
          action={
            <Button size="sm" variant="outline" onClick={handleExportArtisanReport} className="print:hidden">
              <Download className="h-3.5 w-3.5" /> {t('Download CSV Report')}
            </Button>
          }
        />
        <CardBody>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            <div className="rounded-lg border border-[#EDE5EC] bg-[#FAF7F9] px-3.5 py-2.5">
              <p className="text-[11px] font-medium uppercase tracking-wide text-[#746773]">
                {t('Cluster Yield Rate', 'தொகுப்பு உற்பத்தி விகிதம்')}
              </p>
              <p className="mt-1 text-base font-bold text-[#2A1F29] tabular-nums">{completionPct}%</p>
              <p className="mt-0.5 text-[11px] text-[#746773]">
                {formatNumber(overview.completedWork)} / {formatNumber(overview.assignedWork)} {t('units', 'அலகுகள்')}
              </p>
            </div>
            <div className="rounded-lg border border-[#D5ECDF] bg-[#F4FBF7] px-3.5 py-2.5">
              <p className="text-[11px] font-medium uppercase tracking-wide text-[#1E7E47]">
                {t('Cluster Quality Avg (30%)', 'தொகுப்பு தரம் சராசரி (30%)')}
              </p>
              <p className="mt-1 text-base font-bold text-[#1E7E47] tabular-nums">{avgQualityScore} / 100</p>
              <p className="mt-0.5 text-[11px] text-[#4C7F61]">
                {t('Pass Rate:', 'தேர்ச்சி விகிதம்:')} {overview.qualityPassRate}%
              </p>
            </div>
            <div className="rounded-lg border border-[#EDE5EC] bg-white px-3.5 py-2.5">
              <p className="text-[11px] font-medium uppercase tracking-wide text-[#746773]">
                {t('On-Time Avg (25%)', 'சரியான நேர சராசரி (25%)')}
              </p>
              <p className="mt-1 text-base font-bold text-[#2A1F29] tabular-nums">{avgOnTimeScore} / 100</p>
              <p className="mt-0.5 text-[11px] text-[#746773]">
                {t('Efficiency avg:', 'திறன் சராசரி:')} {avgEfficiencyScore}
              </p>
            </div>
            <div className="rounded-lg border border-[#F3DFB4] bg-[#FEF9EE] px-3.5 py-2.5">
              <p className="text-[11px] font-medium uppercase tracking-wide text-[#9A600D]">
                {t('Cluster Wages Pending', 'நிலுவை தொகுப்பு ஊதியம்')}
              </p>
              <p className="mt-1 text-base font-bold text-[#9A600D] tabular-nums">
                {formatCurrency(clusterWagesPending)}
              </p>
              <p className="mt-0.5 text-[11px] text-[#9A600D]">{t('Awaiting settlement', 'செலுத்த காத்திருப்பு')}</p>
            </div>
            <div className="rounded-lg border border-[#EAD3E7] bg-[#F7EDF6] px-3.5 py-2.5">
              <p className="text-[11px] font-medium uppercase tracking-wide text-[#7D1E75]">
                {t('Cluster Wages Paid', 'செலுத்திய தொகுப்பு ஊதியம்')}
              </p>
              <p className="mt-1 text-base font-bold text-[#7D1E75] tabular-nums">
                {formatCurrency(clusterWagesPaid)}
              </p>
              <p className="mt-0.5 text-[11px] text-[#8E2485]">{t('Verified output payouts', 'சரிபார்க்கப்பட்ட ஊதியம்')}</p>
            </div>
          </div>
        </CardBody>
      </Card>

      {/* B & C. Artisan Performance Table + Transparent 100-point Scoring */}
      <Card>
        <CardHeader
          title="Artisan Performance Leaderboard & Breakdown"
          subtitle="Click any artisan row to view their transparent 100-point weighted calculation report"
        />
        <CardBody className="overflow-x-auto p-0">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#EAE1E8] bg-[#FAF7F2] uppercase text-[#746773]">
              <tr>
                <th className="px-3 py-2.5">{t('Artisan')}</th>
                <th className="px-2.5 py-2.5 text-right">{t('Assigned', 'ஒதுக்கீடு')}</th>
                <th className="px-2.5 py-2.5 text-right">{t('Completed', 'முடிந்தது')}</th>
                <th className="px-2.5 py-2.5 text-right">{t('Pending', 'நிலுவை')}</th>
                <th className="px-2.5 py-2.5 text-right">{t('Quality', 'தரம்')}</th>
                <th className="px-2.5 py-2.5 text-right">{t('On-Time', 'சரியான நேரம்')}</th>
                <th className="px-2.5 py-2.5 text-right">{t('Efficiency', 'திறன்')}</th>
                <th className="px-2.5 py-2.5 text-right">{t('Completion', 'முடிவு விகிதம்')}</th>
                <th className="px-2.5 py-2.5 text-right">{t('Feedback', 'கருத்து')}</th>
                <th className="px-2.5 py-2.5 text-right">{t('Overall', 'மொத்தம்')}</th>
                <th className="px-3 py-2.5 text-right">{t('Profile', 'சுயவிவரம்')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EAE1E8]">
              {artisans.length === 0 ? (
                <tr>
                  <td colSpan={11} className="px-4 py-8 text-center text-[#746773]">
                    {t('No artisans match the selected cluster or filters.', 'தேர்ந்தெடுத்த தொகுப்புக்கு கைவினைஞர்கள் இல்லை.')}
                  </td>
                </tr>
              ) : (
                artisans.map((a: any) => (
                  <tr
                    key={a.artisanId}
                    onClick={() => setSelectedArtisan(a)}
                    className="cursor-pointer hover:bg-[#FAF7F2]"
                  >
                    <td className="px-4 py-3">
                      <p className="font-semibold text-[#2A1F29]">
                        {t(a.name)}{' '}
                        {a.isProvisional && (
                          <span className="ml-1 rounded bg-[#FDF6E9] px-1.5 py-0.5 text-[10px] text-[#A8721A]">
                            {t('Provisional', 'தற்காலிக')}
                          </span>
                        )}
                      </p>
                      <p className="text-[11px] text-[#746773]">
                        {a.artisanCode} • {t(a.clusterName)}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-right">{formatNumber(a.assignedWork)}</td>
                    <td className="px-4 py-3 text-right text-[#249A57] font-medium">
                      {formatNumber(a.completedWork)}
                    </td>
                    <td className="px-4 py-3 text-right font-medium">
                      {formatNumber(a.pendingWork)}
                      {a.delayedWork > 0 && (
                        <span className="block text-[10px] text-[#C94D4D]">
                          ({a.delayedWork} {t('delayed', 'தாமதம்')})
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">{a.qualityScore}%</td>
                    <td className="px-4 py-3 text-right">{a.onTimeScore}%</td>
                    <td className="px-4 py-3 text-right">{a.efficiencyScore}%</td>
                    <td className="px-4 py-3 text-right">{a.completionScore}%</td>
                    <td className="px-4 py-3 text-right">{a.feedbackScore}</td>
                    <td className="px-4 py-3 text-right">
                      <span className="rounded-full bg-[#F7EDF6] px-2.5 py-0.5 font-bold text-[#8E2485]">
                        {a.overallRating}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right" onClick={(e) => e.stopPropagation()}>
                      <Link
                        to={`/artisans/${a.artisanId}`}
                        className="inline-flex items-center gap-0.5 text-[#8E2485] hover:underline"
                      >
                        {t('Full', 'முழு')} <ArrowUpRight className="h-3 w-3" />
                      </Link>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </CardBody>
      </Card>

      {/* D. Pending Work & Deadline Monitoring */}
      <Card>
        <CardHeader
          title="Pending Work & Deadline Monitoring"
          subtitle="Track On Track, Approaching Deadline, Delayed, Awaiting Verification, Rework Required, and Unassigned Quantities"
          action={
            <Button
              size="sm"
              variant="secondary"
              disabled={remindMut.isPending}
              onClick={() => remindMut.mutate({ sendAllPending: true })}
            >
              <BellRing className="h-3.5 w-3.5" />
              {remindMut.isPending ? '...' : t('Send AI Task Reminders')}
            </Button>
          }
        />
        <CardBody className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {[
              { key: 'all', label: `${t('All', 'அனைத்தும்')} (${pendingWorkMonitoring.items.length})` },
              { key: 'Delayed', label: `${t('Delayed')} (${pendingWorkMonitoring.summary.delayed})` },
              { key: 'Approaching Deadline', label: `${t('Approaching Deadline')} (${pendingWorkMonitoring.summary.approachingDeadline})` },
              { key: 'Awaiting Verification', label: `${t('Awaiting Verification')} (${pendingWorkMonitoring.summary.awaitingVerification})` },
              { key: 'Rework Required', label: `${t('Rework Required')} (${pendingWorkMonitoring.summary.reworkRequired})` },
              { key: 'On Track', label: `${t('On Track')} (${pendingWorkMonitoring.summary.onTrack})` },
              { key: 'Completed', label: `${t('Completed')} (${pendingWorkMonitoring.summary.completed})` },
            ].map((pill) => (
              <button
                key={pill.key}
                type="button"
                onClick={() => setMonitorFilter(pill.key)}
                className={`rounded-full border px-3 py-1 text-xs font-medium ${
                  monitorFilter === pill.key
                    ? 'border-[#8E2485] bg-[#8E2485] text-white'
                    : 'border-[#EAE1E8] bg-[#FAF7F2] text-[#2A1F29]'
                }`}
              >
                {pill.label}
              </button>
            ))}
          </div>

          <div className="overflow-x-auto rounded-lg border border-[#EAE1E8]">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#EAE1E8] bg-[#FAF7F2] uppercase text-[#746773]">
                <tr>
                  <th className="px-4 py-2.5">{t('Batch / Order')}</th>
                  <th className="px-4 py-2.5">{t('Artisan')}</th>
                  <th className="px-4 py-2.5">{t('Product')}</th>
                  <th className="px-4 py-2.5">{t('Done / Alloc (Pending)')}</th>
                  <th className="px-4 py-2.5">{t('Deadline')}</th>
                  <th className="px-4 py-2.5">{t('Status Indicator')}</th>
                  <th className="px-4 py-2.5 text-right">{t('Cluster Action')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EAE1E8]">
                {visibleWorkItems.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-6 text-center text-[#746773]">
                      {t('No batches in this monitoring category.', 'இந்த நிலையில் தொகுதிகள் எதுவும் இல்லை.')}
                    </td>
                  </tr>
                ) : (
                  visibleWorkItems.map((w: any) => (
                    <tr key={w.batchId}>
                      <td className="px-4 py-2.5 font-semibold text-[#8E2485]">
                        {w.batchNumber}
                        <span className="block text-[10px] font-normal text-[#746773]">{w.orderNumber}</span>
                      </td>
                      <td className="px-4 py-2.5">{t(w.artisanName)}</td>
                      <td className="px-4 py-2.5">{t(w.productName)}</td>
                      <td className="px-4 py-2.5">
                        {w.completedQuantity} / {w.allocatedQuantity} ({w.pendingQuantity} {t('pending')})
                      </td>
                      <td className="px-4 py-2.5 text-[#746773]">{formatDate(w.expectedCompletionDate)}</td>
                      <td className="px-4 py-2.5">
                        <StatusBadge
                          status={MONITORING_BADGE_MAP[w.monitoringStatus] || 'draft'}
                          label={w.monitoringStatus}
                        />
                      </td>
                      <td className="px-4 py-2.5 text-right space-x-1.5 whitespace-nowrap">
                        {w.monitoringStatus !== 'Completed' && (
                          <>
                            <Button
                              size="sm"
                              variant="ghost"
                              disabled={remindMut.isPending}
                              onClick={() => remindMut.mutate({ batchId: w.batchId })}
                            >
                              <BellRing className="h-3.5 w-3.5" />
                              {t('Remind')}
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                setVerifyTarget(w);
                                setVerifyQty(w.completedQuantity || w.allocatedQuantity);
                                setDelayReason(w.delayReason || 'none');
                              }}
                            >
                              {t('Verify / Log Delay')}
                            </Button>
                          </>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {pendingWorkMonitoring.unassignedOrders?.length > 0 && (
            <div className="rounded-lg border border-[#F2DFB6] bg-[#FDF6E9]/50 p-3 text-xs">
              <p className="font-semibold text-[#A8721A]">
                {t('Unassigned Order Production Quantities', 'ஒதுக்கப்படாத ஆர்டர் உற்பத்தி அளவுகள்')}
              </p>
              <div className="mt-1.5 flex flex-wrap gap-3">
                {pendingWorkMonitoring.unassignedOrders.map((u: any) => (
                  <Link
                    key={u.orderId}
                    to={`/orders/${u.orderId}`}
                    className="rounded border border-[#EAE1E8] bg-white px-2.5 py-1 hover:border-[#8E2485]"
                  >
                    <strong>{u.orderNumber}</strong> ({t(u.productName)}): {formatNumber(u.unassignedQuantity)}{' '}
                    {t('unassigned', 'ஒதுக்கப்படாதது')}
                  </Link>
                ))}
              </div>
            </div>
          )}
        </CardBody>
      </Card>

      {/* E. Cluster Production & Quality Analytics Charts */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title="Artisan-Wise Production Comparison" subtitle="Verified Completed vs Pending Units" />
          <CardBody className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={charts.artisanComparison.map((d: any) => ({ ...d, name: t(d.name) }))}>
                <CartesianGrid strokeDasharray="3 3" stroke="#EAE1E8" />
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#746773' }} />
                <YAxis tick={{ fontSize: 11, fill: '#746773' }} />
                <Tooltip />
                <Legend />
                <Bar dataKey="completed" name={t('Completed', 'முடிந்தது')} fill="#8E2485" radius={[4, 4, 0, 0]} />
                <Bar dataKey="pending" name={t('Pending', 'நிலுவை')} fill="#D99126" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Quality Pass vs Rejection Trends" subtitle="Verified inspections within cluster scope" />
          <CardBody className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={charts.qualityTrends}>
                <CartesianGrid strokeDasharray="3 3" stroke="#EAE1E8" />
                <XAxis dataKey="period" tick={{ fontSize: 11, fill: '#746773' }} />
                <YAxis tick={{ fontSize: 11, fill: '#746773' }} />
                <Tooltip />
                <Legend />
                <Bar dataKey="approved" name={t('Approved Units', 'அங்கீகரிக்கப்பட்டவை')} fill="#249A57" radius={[4, 4, 0, 0]} />
                <Bar dataKey="rejected" name={t('Rejected Units', 'நிராகரிக்கப்பட்டவை')} fill="#C94D4D" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardBody>
        </Card>
      </div>

      {/* F. Cluster Artisan Payment Status */}
      <Card>
        <CardHeader title="Cluster Artisan Payment Status" />
        <CardBody className="overflow-x-auto p-0">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#EAE1E8] bg-[#FAF7F2] uppercase text-[#746773]">
              <tr>
                <th className="px-4 py-2.5">{t('Payment #', 'கட்டண எண்')}</th>
                <th className="px-4 py-2.5">{t('Artisan')}</th>
                <th className="px-4 py-2.5">{t('Batch', 'தொகுதி')}</th>
                <th className="px-4 py-2.5">{t('Verified Units', 'சரிபார்த்த அலகுகள்')}</th>
                <th className="px-4 py-2.5">{t('Amount', 'தொகை')}</th>
                <th className="px-4 py-2.5">{t('Status')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EAE1E8]">
              {artisanPayments.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-6 text-center text-[#746773]">
                    {t('No artisan payout records in this cluster yet.', 'இந்த தொகுப்பில் இதுவரை ஊதியப் பதிவுகள் இல்லை.')}
                  </td>
                </tr>
              ) : (
                artisanPayments.map((p: any) => (
                  <tr key={p._id}>
                    <td className="px-4 py-2.5 font-semibold text-[#8E2485]">{p.paymentNumber}</td>
                    <td className="px-4 py-2.5">{t(p.artisanId?.name)}</td>
                    <td className="px-4 py-2.5">{p.batchId?.batchNumber || '—'}</td>
                    <td className="px-4 py-2.5">{p.verifiedUnits}</td>
                    <td className="px-4 py-2.5 font-semibold">{formatCurrency(p.amount)}</td>
                    <td className="px-4 py-2.5"><StatusBadge status={p.status} /></td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </CardBody>
      </Card>

      {/* Transparent 100-Point Rating Drill-Down Modal */}
      <Modal
        open={Boolean(selectedArtisan)}
        onClose={() => setSelectedArtisan(null)}
        title={`${t(selectedArtisan?.name) || ''} — ${t('Performance Report', 'செயல்திறன் அறிக்கை')}`}
        subtitle={`${selectedArtisan?.artisanCode || ''} • ${t(selectedArtisan?.clusterName) || ''} • ${t('Formula', 'சூத்திரம்')}: (Q×0.30)+(D×0.25)+(E×0.20)+(C×0.15)+(F×0.10)`}
      >
        {selectedArtisan && (
          <div className="space-y-4">
            <div className="overflow-hidden rounded-lg border border-[#EAE1E8]">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#FAF7F2] uppercase text-[#746773]">
                  <tr>
                    <th className="px-3 py-2">{t('Parameter', 'கூறு')}</th>
                    <th className="px-3 py-2 text-right">{t('Weight', 'எடை')}</th>
                    <th className="px-3 py-2 text-right">{t('Score', 'மதிப்பெண்')}</th>
                    <th className="px-3 py-2 text-right">{t('Weighted Score', 'எடையுள்ள மதிப்பெண்')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EAE1E8]">
                  {selectedArtisan.weightedBreakdown.map((row: any) => (
                    <tr key={row.parameter}>
                      <td className="px-3 py-2 font-medium">{t(row.parameter)}</td>
                      <td className="px-3 py-2 text-right text-[#746773]">{row.weight}</td>
                      <td className="px-3 py-2 text-right">{row.score}</td>
                      <td className="px-3 py-2 text-right font-semibold text-[#8E2485]">
                        {row.weightedScore}
                      </td>
                    </tr>
                  ))}
                  <tr className="bg-[#F7EDF6] font-bold">
                    <td className="px-3 py-2" colSpan={3}>{t('Overall Verified Rating', 'சரிபார்க்கப்பட்ட மொத்த மதிப்பீடு')}</td>
                    <td className="px-3 py-2 text-right text-[#8E2485]">
                      {selectedArtisan.overallRating}/100
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
            {selectedArtisan.isProvisional && (
              <p className="rounded bg-[#FDF6E9] p-2.5 text-xs text-[#A8721A]">
                {t(
                  'Provisional Rating: Fewer than 3 verified batches recorded. External delays (material shortages / customer changes) are excluded from delivery penalties.',
                  'தற்காலிக மதிப்பீடு: 3-க்கும் குறைவான சரிபார்க்கப்பட்ட தொகுதிகள் உள்ளன. மூலப்பொருள் பற்றாக்குறை அல்லது வாடிக்கையாளர் மாற்றங்களால் ஏற்படும் தாமதங்களுக்கு அபராதம் இல்லை.'
                )}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <Link to={`/artisans/${selectedArtisan.artisanId}`}>
                <Button size="sm">{t('View Full Historical Profile', 'முழு வரலாற்று சுயவிவரத்தைக் காண்க')}</Button>
              </Link>
            </div>
          </div>
        )}
      </Modal>

      {/* Verify / Delay Modal */}
      <Modal
        open={Boolean(verifyTarget)}
        onClose={() => setVerifyTarget(null)}
        title={`${t('Verify / Update', 'சரிபார் / புதுப்பி')} ${verifyTarget?.batchNumber || ''}`}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            verifyMut.mutate();
          }}
          className="space-y-3"
        >
          <div>
            <label className="text-xs font-medium">
              {t('Verified Quantity', 'சரிபார்க்கப்பட்ட அளவு')} ({t('Max', 'அதிகபட்சம்')} {verifyTarget?.allocatedQuantity})
            </label>
            <input
              type="number"
              min={0}
              max={verifyTarget?.allocatedQuantity}
              value={verifyQty}
              onChange={(e) => setVerifyQty(Number(e.target.value))}
              className="mt-1 w-full rounded-lg border border-[#EAE1E8] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="text-xs font-medium">{t('Delay Attribution', 'தாமதக் காரணம்')}</label>
            <select
              value={delayReason}
              onChange={(e) => setDelayReason(e.target.value)}
              className="mt-1 w-full rounded-lg border border-[#EAE1E8] px-3 py-2 text-sm"
            >
              <option value="none">{t('On Time / No Delay', 'சரியான நேரம் / தாமதமில்லை')}</option>
              <option value="material_shortage">{t('Material Shortage (Excluded from Artisan Penalty)', 'மூலப்பொருள் பற்றாக்குறை (கைவினைஞருக்கு அபராதம் இல்லை)')}</option>
              <option value="customer_change">{t('Customer Change (Excluded from Artisan Penalty)', 'வாடிக்கையாளர் மாற்றம் (கைவினைஞருக்கு அபராதம் இல்லை)')}</option>
              <option value="artisan_delay">{t('Artisan Delay', 'கைவினைஞர் தாமதம்')}</option>
              <option value="equipment">{t('Equipment Issue', 'கருவி கோளாறு')}</option>
            </select>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setVerifyTarget(null)}>{t('Cancel')}</Button>
            <Button type="submit">{t('Save Verification', 'சரிபார்ப்பை சேமி')}</Button>
          </div>
        </form>
      </Modal>

      {/* Escalate / Request Reallocation Modal */}
      <Modal
        open={escalateOpen}
        onClose={() => setEscalateOpen(false)}
        title={t('Escalate Issue / Request Reallocation', 'பிரச்சனை மேல்முறையீடு / மறு ஒதுக்கீடு கோரு')}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            escalateMut.mutate();
          }}
          className="space-y-3"
        >
          <div>
            <label className="text-xs font-medium">{t('Issue Type', 'பிரச்சனை வகை')}</label>
            <select
              value={escalateForm.issueType}
              onChange={(e) => setEscalateForm({ ...escalateForm, issueType: e.target.value })}
              className="mt-1 w-full rounded-lg border border-[#EAE1E8] px-3 py-2 text-sm"
            >
              <option value="delay_escalation">{t('Production Delay Escalation', 'உற்பத்தி தாமத மேல்முறையீடு')}</option>
              <option value="reallocation_request">{t('Request Cross-Cluster Reallocation', 'வேறு தொகுப்பு மறு ஒதுக்கீடு கோரிக்கை')}</option>
              <option value="quality_alert">{t('Quality Inspection Alert', 'தர ஆய்வு எச்சரிக்கை')}</option>
              <option value="material_shortage">{t('Raw Material Shortage', 'மூலப்பொருள் பற்றாக்குறை')}</option>
            </select>
          </div>
          <div>
            <label className="text-xs font-medium">{t('Batch # (optional)', 'தொகுதி எண் (விருப்பம்)')}</label>
            <input
              value={escalateForm.batchNumber}
              onChange={(e) => setEscalateForm({ ...escalateForm, batchNumber: e.target.value })}
              placeholder="e.g. BATCH-003"
              className="mt-1 w-full rounded-lg border border-[#EAE1E8] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="text-xs font-medium">{t('Details for Organization Owner *', 'நிறுவன உரிமையாளருக்கான விவரங்கள் *')}</label>
            <textarea
              required
              minLength={5}
              rows={3}
              value={escalateForm.message}
              onChange={(e) => setEscalateForm({ ...escalateForm, message: e.target.value })}
              className="mt-1 w-full rounded-lg border border-[#EAE1E8] p-2.5 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setEscalateOpen(false)}>{t('Cancel')}</Button>
            <Button type="submit">{t('Send Escalation', 'மேல்முறையீட்டை அனுப்பு')}</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
