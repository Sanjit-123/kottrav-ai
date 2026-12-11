import React, { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Link, Navigate } from 'react-router-dom';
import {
  Sparkles,
  Send,
  IndianRupee,
  TrendingUp,
  ShoppingBag,
  AlertTriangle,
  CheckCircle2,
  Info,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { apiFetch, getSelectedTenantId } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { KPICard } from '../../components/common/KPICard';
import { Card, CardBody, CardHeader } from '../../components/ui/Card';
import { StatusBadge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { LoadingState, ErrorState } from '../../components/common/StateViews';
import { formatCurrency, formatNumber } from '../../utils/format';
import { useLanguage } from '../../utils/i18n';

const OWNER_PROMPTS = [
  'What are my total sales this month?',
  'Which products generate the highest revenue?',
  'Which customers contribute the most revenue?',
  'What is my pending order value?',
  'How much money have I spent on raw materials?',
  'Which orders are at risk of delay?',
  'Which cluster performs the best?',
  'What is my total profit?',
  'Which products have low stock?',
  'How much do I owe artisans?',
  'Why has production slowed down?',
  'How did my business perform this quarter?',
];

interface ChatTurn {
  role: 'user' | 'assistant';
  text: string;
  response?: any;
}

export const OwnerBusinessIntelligencePage: React.FC = () => {
  const { user } = useAuth();
  const { t, isTa } = useLanguage();
  const isAuthorized = Boolean(user && ['owner', 'super_admin'].includes(user.role));
  const hasTenant = user?.role !== 'super_admin' || Boolean(getSelectedTenantId());
  const [granularity, setGranularity] = useState<string>('all');
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');
  const [question, setQuestion] = useState('');
  const [chatContext, setChatContext] = useState<{ lastTopic?: string; lastGranularity?: string }>({});
  const [turns, setTurns] = useState<ChatTurn[]>([
    {
      role: 'assistant',
      text: 'Welcome to Kottrav.ai Business Intelligence. Ask any question about sales, revenue vs profit, expenses, customer contribution, inventory shortages, delayed orders, or cluster performance. Every figure is retrieved directly from your verified database records.',
    },
  ]);

  const queryParams = new URLSearchParams({ granularity });
  if (granularity === 'custom' && startDate && endDate) {
    queryParams.set('startDate', startDate);
    queryParams.set('endDate', endDate);
  }

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['owner-bi', user?.id, getSelectedTenantId(), granularity, startDate, endDate],
    queryFn: () => apiFetch<any>(`/analytics/owner/overview?${queryParams.toString()}`),
    enabled: isAuthorized && hasTenant,
  });

  if (user && !isAuthorized) {
    if (user.role === 'artisan') return <Navigate to="/artisan/home" replace />;
    return <Navigate to="/workforce-analytics" replace />;
  }
  if (user?.role === 'super_admin' && !hasTenant) {
    return <Navigate to="/super-admin" replace />;
  }

  const chatMut = useMutation({
    mutationFn: (qText: string) =>
      apiFetch<any>('/ai/business-chat', {
        method: 'POST',
        body: JSON.stringify({
          question: qText,
          granularity: granularity !== 'all' ? granularity : undefined,
          startDate: granularity === 'custom' ? startDate : undefined,
          endDate: granularity === 'custom' ? endDate : undefined,
          context: chatContext,
        }),
      }),
    onSuccess: (res) => {
      setChatContext(res.context || {});
      setTurns((prev) => [
        ...prev,
        { role: 'assistant', text: res.answer, response: res },
      ]);
    },
    onError: (err: any) => {
      setTurns((prev) => [
        ...prev,
        { role: 'assistant', text: `Unable to query analytics: ${err.message}` },
      ]);
    },
  });

  const askQuestion = (qText: string) => {
    const trimmed = qText.trim();
    if (!trimmed) return;
    setTurns((prev) => [...prev, { role: 'user', text: trimmed }]);
    setQuestion('');
    chatMut.mutate(trimmed);
  };

  if (isLoading) return <LoadingState message="Loading Owner Business Intelligence..." />;
  if (error) return <ErrorState message={(error as Error).message} onRetry={refetch} />;

  const { sales, finance, operations, products, customers, inventory, clusters, timePeriod } = data;

  return (
    <div className="space-y-6">
      {/* Header & Time Filter Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Sparkles className="h-5 w-5 text-[#8E2485]" />
            <h1 className="text-xl font-bold text-[#2A1F29]">
              {t('Owner Business Intelligence & AI Assistant', 'உரிமையாளர் வணிக நுண்ணறிவு & AI உதவியாளர்')}
            </h1>
          </div>
          <p className="text-xs text-[#746773]">
            {t('Period:', 'கால அளவு:')} <strong>{t(timePeriod.label)}</strong> •{' '}
            {t('Connected to Central Analytics Engine', 'மைய பகுப்பாய்வு இயந்திரத்துடன் இணைக்கப்பட்டது')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(['all', 'daily', 'weekly', 'monthly', 'quarterly', 'yearly', 'custom'] as const).map((g) => {
            const taPeriodMap: Record<string, string> = {
              all: 'அனைத்து காலம்',
              daily: 'இன்று',
              weekly: 'வாரம்',
              monthly: 'மாதம்',
              quarterly: 'காலாண்டு',
              yearly: 'ஆண்டு',
              custom: 'தனிப்பயன்',
            };
            return (
              <button
                key={g}
                type="button"
                onClick={() => setGranularity(g)}
                className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium capitalize ${
                  granularity === g
                    ? 'border-[#8E2485] bg-[#8E2485] text-white'
                    : 'border-[#EAE1E8] bg-white text-[#2A1F29] hover:bg-[#FAF7F2]'
                }`}
              >
                {isTa ? taPeriodMap[g] : g === 'all' ? 'All Time' : g}
              </button>
            );
          })}
          {granularity === 'custom' && (
            <div className="flex items-center gap-1.5">
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="rounded border border-[#EAE1E8] bg-white px-2 py-1 text-xs"
              />
              <span className="text-xs text-[#746773]">to</span>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="rounded border border-[#EAE1E8] bg-white px-2 py-1 text-xs"
              />
            </div>
          )}
        </div>
      </div>

      {/* Controlled AI Business Intelligence Chatbot */}
      <Card>
        <CardHeader
          title="AI Business Intelligence Chatbot"
          subtitle="Controlled natural-language analytics (RBAC-verified • Calculation basis & time period shown on every answer)"
        />
        <CardBody className="space-y-4">
          <div className="flex flex-wrap gap-1.5">
            {OWNER_PROMPTS.map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => askQuestion(p)}
                className="rounded-full border border-[#EAE1E8] bg-[#FAF7F2] px-3 py-1 text-[11px] font-medium text-[#8E2485] hover:bg-[#F7EDF6]"
              >
                {p}
              </button>
            ))}
          </div>

          <div className="max-h-[420px] space-y-3 overflow-y-auto rounded-xl border border-[#EAE1E8] bg-[#FAF7F2] p-4">
            {turns.map((turn, idx) => (
              <div
                key={idx}
                className={`rounded-xl p-3.5 text-xs ${
                  turn.role === 'user'
                    ? 'ml-auto max-w-xl bg-[#8E2485] text-white'
                    : 'max-w-4xl border border-[#EAE1E8] bg-white text-[#2A1F29]'
                }`}
              >
                <p className="leading-relaxed">{turn.text}</p>

                {turn.response && (
                  <div className="mt-3 space-y-3 border-t border-[#EAE1E8] pt-3">
                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#746773]">
                      <span className="rounded bg-[#F7EDF6] px-2 py-0.5 font-medium text-[#8E2485]">
                        Period: {turn.response.timePeriod}
                      </span>
                      <span>Basis: {turn.response.calculationBasis}</span>
                    </div>

                    {turn.response.metrics?.length > 0 && (
                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                        {turn.response.metrics.map((m: any, mIdx: number) => (
                          <div key={mIdx} className="rounded-lg border border-[#EAE1E8] bg-[#FAF7F2] p-2.5">
                            <p className="text-[10px] text-[#746773]">{m.label}</p>
                            <p className="mt-0.5 text-sm font-bold text-[#2A1F29]">{m.value}</p>
                            {m.subtext && <p className="text-[10px] text-[#746773]">{m.subtext}</p>}
                          </div>
                        ))}
                      </div>
                    )}

                    {turn.response.table && turn.response.table.rows?.length > 0 && (
                      <div className="overflow-x-auto rounded-lg border border-[#EAE1E8]">
                        <table className="w-full text-left text-[11px]">
                          <thead className="bg-[#FAF7F2] text-[#746773]">
                            <tr>
                              {turn.response.table.columns.map((c: string) => (
                                <th key={c} className="px-3 py-2 font-semibold">{c}</th>
                              ))}
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#EAE1E8]">
                            {turn.response.table.rows.map((row: any[], rIdx: number) => (
                              <tr key={rIdx}>
                                {row.map((cell, cIdx) => (
                                  <td key={cIdx} className="px-3 py-1.5">{cell}</td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}

                    {turn.response.recommendations?.length > 0 && (
                      <div className="space-y-2">
                        <p className="text-[11px] font-semibold uppercase tracking-wide text-[#8E2485]">
                          Recommended Actions (Confirmation Required)
                        </p>
                        {turn.response.recommendations.map((rec: any, recIdx: number) => (
                          <div
                            key={recIdx}
                            className="rounded-lg border border-[#F2DFB6] bg-[#FDF6E9]/60 p-3 text-[11px]"
                          >
                            <div className="flex items-center justify-between">
                              <span className="font-semibold text-[#2A1F29]">{rec.title}</span>
                              <StatusBadge
                                status={rec.severity === 'danger' ? 'shortage' : rec.severity === 'warning' ? 'pending' : 'confirmed'}
                                label={rec.severity}
                              />
                            </div>
                            <p className="mt-1 text-[#746773]">{rec.evidence}</p>
                            <ul className="mt-1.5 list-disc pl-4 text-[#2A1F29]">
                              {rec.suggestedActions.map((act: string, aIdx: number) => (
                                <li key={aIdx}>{act}</li>
                              ))}
                            </ul>
                          </div>
                        ))}
                      </div>
                    )}

                    {turn.response.missingDataNotes?.length > 0 && (
                      <p className="flex items-center gap-1.5 text-[11px] text-[#746773]">
                        <Info className="h-3.5 w-3.5 shrink-0" />
                        {turn.response.missingDataNotes.join(' ')}
                      </p>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              askQuestion(question);
            }}
            className="flex gap-2"
          >
            <input
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder={
                isTa
                  ? "விற்பனை, வருவாய், லாபம், தாமத ஆர்டர்கள் அல்லது தொகுப்பு திறன் பற்றி கேளுங்கள்..."
                  : "Ask a follow-up or business question (e.g. 'Why is production delayed this month?' or 'What is my total profit?')..."
              }
              className="flex-1 rounded-lg border border-[#EAE1E8] px-3 py-2 text-sm focus:border-[#8E2485] focus:outline-none"
            />
            <Button type="submit" disabled={chatMut.isPending}>
              <Send className="h-4 w-4" /> {chatMut.isPending ? (isTa ? 'பகுப்பாய்வு...' : 'Analyzing...') : isTa ? 'கேள்' : 'Ask BI'}
            </Button>
          </form>
        </CardBody>
      </Card>

      {/* Sales & Financial KPI Separation */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KPICard
          title="Total Revenue (Sales)"
          value={formatCurrency(finance.totalRevenue)}
          subtitle={
            isTa
              ? `வளர்ச்சி: ${sales.salesGrowthPct >= 0 ? '+' : ''}${sales.salesGrowthPct}% • சராசரி ஆர்டர் ${formatCurrency(sales.averageOrderValue)}`
              : `Growth: ${sales.salesGrowthPct >= 0 ? '+' : ''}${sales.salesGrowthPct}% vs prior • AOV ${formatCurrency(sales.averageOrderValue)}`
          }
          icon={<TrendingUp className="h-5 w-5" />}
        />
        <KPICard
          title="Cash Received"
          value={formatCurrency(finance.cashReceived)}
          subtitle={
            isTa
              ? `வரவேண்டிய நிலுவை: ${formatCurrency(finance.outstandingCustomerPayments)}`
              : `Outstanding Receivables: ${formatCurrency(finance.outstandingCustomerPayments)}`
          }
          icon={<IndianRupee className="h-5 w-5" />}
          accent="success"
        />
        <KPICard
          title="Recorded Expenses & Wages"
          value={formatCurrency(finance.recordedExpenses)}
          subtitle={
            isTa
              ? `பொருட்கள்: ${formatCurrency(finance.procurementCosts)} • கைவினைஞர் நிலுவை: ${formatCurrency(finance.artisanWagesPending)}`
              : `Materials: ${formatCurrency(finance.procurementCosts)} • Owed Artisans: ${formatCurrency(finance.artisanWagesPending)}`
          }
          icon={<ShoppingBag className="h-5 w-5" />}
          accent="warning"
        />
        <KPICard
          title="Estimated Net Profit"
          value={formatCurrency(finance.estimatedNetProfit)}
          subtitle={finance.hasSufficientCostData ? 'Based on recorded vouchers' : 'Includes BOM + labor estimates'}
          icon={<CheckCircle2 className="h-5 w-5" />}
          accent={finance.estimatedNetProfit >= 0 ? 'success' : 'danger'}
        />
      </div>

      {/* Sales Trends & Cluster Comparison */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader
            title="Sales Trend — Individual vs Enterprise Bulk"
            subtitle={
              isTa
                ? `தனிப்பட்ட: ${formatCurrency(sales.individualSales.revenue)} (${sales.individualSales.count}) • நிறுவனம்: ${formatCurrency(sales.enterpriseSales.revenue)} (${sales.enterpriseSales.count})`
                : `Individual: ${formatCurrency(sales.individualSales.revenue)} (${sales.individualSales.count}) • Enterprise: ${formatCurrency(sales.enterpriseSales.revenue)} (${sales.enterpriseSales.count})`
            }
          />
          <CardBody className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={sales.trends}>
                <CartesianGrid strokeDasharray="3 3" stroke="#EAE1E8" />
                <XAxis dataKey="period" tick={{ fontSize: 11, fill: '#746773' }} />
                <YAxis tick={{ fontSize: 11, fill: '#746773' }} />
                <Tooltip />
                <Bar dataKey="bulkRevenue" name={isTa ? 'நிறுவன மொத்தம் (₹)' : 'Enterprise Bulk (₹)'} fill="#8E2485" radius={[4, 4, 0, 0]} />
                <Bar dataKey="individualRevenue" name={isTa ? 'தனிப்பட்ட (₹)' : 'Individual (₹)'} fill="#B07D4F" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="Cluster Production & Capacity Comparison"
            action={
              <Link to="/workforce-analytics" className="text-xs font-medium text-[#8E2485] hover:underline">
                {t('Open Workforce Dashboard →', 'பணியாளர் பலகையைத் திற →')}
              </Link>
            }
          />
          <CardBody className="overflow-x-auto p-0">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#EAE1E8] bg-[#FAF7F2] uppercase text-[#746773]">
                <tr>
                  <th className="px-4 py-2.5">{t('Cluster', 'தொகுப்பு')}</th>
                  <th className="px-4 py-2.5">{t('Completed / Pending', 'முடிந்தது / நிலுவை')}</th>
                  <th className="px-4 py-2.5">{t('Avail Cap', 'கிடைக்கும் திறன்')}</th>
                  <th className="px-4 py-2.5">{t('Delayed', 'தாமதம்')}</th>
                  <th className="px-4 py-2.5">{t('QA Pass', 'தர தேர்ச்சி')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EAE1E8]">
                {clusters.map((c: any) => (
                  <tr key={c.clusterName}>
                    <td className="px-4 py-2.5 font-semibold text-[#8E2485]">{t(c.clusterName)}</td>
                    <td className="px-4 py-2.5">
                      {formatNumber(c.completedUnits)} / {formatNumber(c.pendingUnits)}
                    </td>
                    <td className="px-4 py-2.5">{formatNumber(c.availableCapacity)}</td>
                    <td className="px-4 py-2.5">
                      {c.delayedBatches > 0 ? (
                        <span className="font-semibold text-[#C94D4D]">{c.delayedBatches}</span>
                      ) : (
                        '0'
                      )}
                    </td>
                    <td className="px-4 py-2.5 font-medium">{c.qualityPassRate}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardBody>
        </Card>
      </div>

      {/* Product & Customer Revenue Breakdowns + Delayed Orders */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader title="Product Revenue Ranking" />
          <CardBody className="space-y-2 text-xs">
            {products.map((p: any) => (
              <div key={p.productId} className="flex items-center justify-between rounded border border-[#EAE1E8] p-2.5">
                <div>
                  <p className="font-semibold text-[#2A1F29]">{t(p.name)}</p>
                  <p className="text-[#746773]">
                    {formatNumber(p.unitsSold)} {t('units', 'அலகுகள்')} • {p.ordersCount} {t('orders', 'ஆர்டர்கள்')}
                  </p>
                </div>
                <span className="font-bold text-[#8E2485]">{formatCurrency(p.revenue)}</span>
              </div>
            ))}
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Top Revenue Customers" />
          <CardBody className="space-y-2 text-xs">
            {customers.map((c: any) => (
              <div key={c.customerId} className="flex items-center justify-between rounded border border-[#EAE1E8] p-2.5">
                <div>
                  <p className="font-semibold text-[#2A1F29]">{c.name}</p>
                  <p className="capitalize text-[#746773]">
                    {c.type} • {c.ordersCount} {t('orders', 'ஆர்டர்கள்')}
                  </p>
                </div>
                <span className="font-bold text-[#8E2485]">{formatCurrency(c.revenue)}</span>
              </div>
            ))}
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="Operational Risks & Shortages"
            subtitle={
              isTa
                ? `நிலுவை ஆர்டர் மதிப்பு: ${formatCurrency(operations.pendingOrderValue)}`
                : `Pending Order Value: ${formatCurrency(operations.pendingOrderValue)}`
            }
          />
          <CardBody className="space-y-2 text-xs">
            {operations.atRiskOrders.map((o: any) => (
              <Link
                key={o.orderId}
                to={`/orders/${o.orderId}`}
                className="flex items-center justify-between rounded border border-[#F1CACA] bg-[#FBEDED]/50 p-2.5"
              >
                <div>
                  <p className="font-semibold text-[#2A1F29]">{o.orderNumber}</p>
                  <p className="text-[#746773]">
                    {o.daysLeft <= 0
                      ? `${Math.abs(o.daysLeft)}${isTa ? 'நா தாமதம்' : 'd overdue'}`
                      : `${o.daysLeft}${isTa ? 'நா மீதம்' : 'd left'}`}{' '}
                    • {o.completionPct}% {isTa ? 'முடிவு' : 'done'}
                  </p>
                </div>
                <StatusBadge status={o.materialStatus === 'shortage' ? 'shortage' : 'pending'} label="At Risk" />
              </Link>
            ))}
            {inventory.lowStockItems.map((m: any) => (
              <div key={m.materialId} className="flex items-center justify-between rounded border border-[#F2DFB6] bg-[#FDF6E9]/60 p-2.5">
                <div className="flex items-center gap-2">
                  <AlertTriangle className="h-3.5 w-3.5 text-[#A8721A]" />
                  <span>{m.name}</span>
                </div>
                <span className="font-semibold text-[#A8721A]">
                  {m.availableQuantity}/{m.minimumStockLevel} {m.unit}
                </span>
              </div>
            ))}
          </CardBody>
        </Card>
      </div>
    </div>
  );
};
