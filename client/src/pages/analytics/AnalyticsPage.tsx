import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Download, Printer, IndianRupee, Factory, ShieldCheck, CheckCircle2 } from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { apiFetch, downloadCsv } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { useLanguage } from '../../utils/i18n';
import { KPICard } from '../../components/common/KPICard';
import { Card, CardBody, CardHeader } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { StatusBadge } from '../../components/ui/Badge';
import { LoadingState, ErrorState } from '../../components/common/StateViews';
import { formatCurrency, formatNumber } from '../../utils/format';

export const AnalyticsPage: React.FC = () => {
  const { user } = useAuth();
  const { notify } = useToast();
  const { t, isTa } = useLanguage();
  const canExportRevenue = Boolean(user && ['owner', 'super_admin'].includes(user.role));

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['analytics-reports'],
    queryFn: () => apiFetch<any>('/analytics/reports'),
  });

  const handleExport = async (dataset: string) => {
    try {
      await downloadCsv(dataset);
      notify(`Exported ${dataset} CSV`);
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  if (isLoading) return <LoadingState />;
  if (error) return <ErrorState message={(error as Error).message} onRetry={refetch} />;

  const {
    orders,
    production,
    artisans,
    inventory,
    financial,
    revenueByMonth = [],
    topCustomers = [],
    topProducts = [],
    orderLedger = [],
  } = data;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#2A1F29]">{t('Admin Revenue & Analytics Report')}</h1>
          <p className="text-xs text-[#746773]">
            {t(
              'Verified revenue, cash collections, cost breakdown, production telemetry, artisan performance, and CSV exports.',
              'சரிபார்க்கப்பட்ட வருவாய், வசூல், செலவு விவரம், உற்பத்தி தரவு, கைவினைஞர் செயல்திறன் & CSV ஏற்றுமதி.'
            )}
          </p>
        </div>
        <div className="flex flex-wrap gap-2 print:hidden">
          {canExportRevenue && (
            <Button size="sm" onClick={() => handleExport('revenue')}>
              <Download className="h-3.5 w-3.5" /> {t('Export Revenue Report', 'வருவாய் அறிக்கை ஏற்றுமதி')}
            </Button>
          )}
          {['orders', 'artisans', 'inventory', ...(canExportRevenue ? ['payments'] : [])].map((ds) => {
            const dsTa =
              ds === 'orders'
                ? 'ஆர்டர்கள்'
                : ds === 'artisans'
                  ? 'கைவினைஞர்கள்'
                  : ds === 'inventory'
                    ? 'சரக்கு'
                    : 'கட்டணங்கள்';
            return (
              <Button key={ds} size="sm" variant="outline" onClick={() => handleExport(ds)}>
                <Download className="h-3.5 w-3.5" /> {isTa ? `${dsTa} CSV` : `${ds.toUpperCase()} CSV`}
              </Button>
            );
          })}
          <Button size="sm" variant="outline" onClick={() => window.print()}>
            <Printer className="h-3.5 w-3.5" /> {t('Print Report')}
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KPICard
          title="Order Completion Rate"
          value={`${orders.completionRate}%`}
          badge={`${orders.bulkOrders} ${t('Bulk')}`}
          subtitle={
            isTa
              ? `மொத்தம் ${orders.totalOrders} • தாமதம் ${orders.delayedOrders}`
              : `${orders.totalOrders} total • ${orders.delayedOrders} delayed`
          }
          icon={<CheckCircle2 />}
        />
        <KPICard
          title="Batch Completion Rate"
          value={`${production.batchCompletionRate}%`}
          badge={`${production.qualityAcceptanceRate}% ${isTa ? 'தரம்' : 'QA'}`}
          subtitle={`${formatNumber(production.totalVolumeProduced)} / ${formatNumber(production.totalVolumeAllocated)} ${t('units', 'அலகுகள்')}`}
          accent="success"
          icon={<Factory />}
        />
        <KPICard
          title="Capacity Utilization"
          value={`${production.capacityUtilization}%`}
          badge="Active Load"
          subtitle={
            isTa
              ? `தர தேர்ச்சி விகிதம்: ${production.qualityAcceptanceRate}%`
              : `Quality Pass Rate: ${production.qualityAcceptanceRate}%`
          }
          icon={<ShieldCheck />}
        />
        <KPICard
          title="Gross Contribution"
          value={formatCurrency(financial.grossContribution)}
          badge={`${financial.grossMarginPct ?? 0}% ${t('margin', 'வரம்பு')}`}
          subtitle={
            isTa
              ? `வருவாய்: ${formatCurrency(financial.revenue)} • வசூல்: ${formatCurrency(financial.collectedCash ?? 0)}`
              : `Revenue: ${formatCurrency(financial.revenue)} • Collected: ${formatCurrency(financial.collectedCash ?? 0)}`
          }
          accent="success"
          icon={<IndianRupee />}
        />
      </div>

      {/* Revenue Statement & Monthly Revenue Trend */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader title="Revenue & Margin Breakdown" subtitle="Revenue vs recorded manufacturing costs" />
          <CardBody className="space-y-2.5 text-xs">
            <div className="flex items-center justify-between border-b border-[#F1EBF0] pb-2">
              <span className="text-[#746773]">{t('Gross Order Revenue', 'மொத்த ஆர்டர் வருவாய்')}</span>
              <span className="font-bold text-[#2A1F29] tabular-nums">{formatCurrency(financial.revenue)}</span>
            </div>
            <div className="flex items-center justify-between border-b border-[#F1EBF0] pb-2">
              <span className="text-[#746773]">{t('Bulk B2B Revenue', 'மொத்த B2B வருவாய்')}</span>
              <span className="font-semibold text-[#8E2485] tabular-nums">{formatCurrency(financial.bulkRevenue ?? 0)}</span>
            </div>
            <div className="flex items-center justify-between border-b border-[#F1EBF0] pb-2">
              <span className="text-[#746773]">{t('Individual B2C Revenue', 'தனிப்பட்ட B2C வருவாய்')}</span>
              <span className="font-semibold text-[#2A1F29] tabular-nums">{formatCurrency(financial.individualRevenue ?? 0)}</span>
            </div>
            <div className="flex items-center justify-between border-b border-[#F1EBF0] pb-2">
              <span className="text-[#1E7E47]">{t('Cash Collected (Paid)', 'வசூலிக்கப்பட்ட ரொக்கம்')}</span>
              <span className="font-bold text-[#1E7E47] tabular-nums">{formatCurrency(financial.collectedCash ?? 0)}</span>
            </div>
            <div className="flex items-center justify-between border-b border-[#F1EBF0] pb-2">
              <span className="text-[#9A600D]">{t('Pending Customer Receivables', 'வரவேண்டிய வாடிக்கையாளர் நிலுவை')}</span>
              <span className="font-bold text-[#9A600D] tabular-nums">{formatCurrency(financial.pendingCustomerCollections)}</span>
            </div>
            <div className="flex items-center justify-between border-b border-[#F1EBF0] pb-2">
              <span className="text-[#746773]">{t('Artisan Wages Recorded', 'பதிவான கைவினைஞர் ஊதியம்')}</span>
              <span className="font-medium text-[#2A1F29] tabular-nums">{formatCurrency(financial.artisanWages)}</span>
            </div>
            <div className="flex items-center justify-between border-b border-[#F1EBF0] pb-2">
              <span className="text-[#746773]">{t('Procurement + Operational', 'கொள்முதல் + நிர்வாகச் செலவு')}</span>
              <span className="font-medium text-[#2A1F29] tabular-nums">
                {formatCurrency((financial.procurementExpenses || 0) + (financial.operationalExpenses || 0))}
              </span>
            </div>
            <div className="flex items-center justify-between rounded-lg bg-[#F7EDF6] px-3 py-2 font-bold text-[#7D1E75]">
              <span>{t('Estimated Gross Contribution', 'மதிப்பிடப்பட்ட மொத்த பங்களிப்பு')} ({financial.grossMarginPct ?? 0}%)</span>
              <span className="tabular-nums">{formatCurrency(financial.grossContribution)}</span>
            </div>
          </CardBody>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader title="Monthly Revenue Analytics" subtitle="Bulk vs Individual order revenue (INR)" />
          <CardBody className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={revenueByMonth}>
                <CartesianGrid strokeDasharray="3 3" stroke="#EAE1E8" />
                <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#746773' }} />
                <YAxis tick={{ fontSize: 11, fill: '#746773' }} />
                <Tooltip formatter={(val: any) => formatCurrency(Number(val))} />
                <Bar dataKey="bulkRevenue" name={t('Bulk B2B Revenue')} fill="#8E2485" radius={[4, 4, 0, 0]} />
                <Bar dataKey="individualRevenue" name={t('Individual Revenue')} fill="#B07D4F" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardBody>
        </Card>
      </div>

      {/* Top Products & Top Customers Revenue Report */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title="Product-Wise Revenue Report" subtitle="Units sold and revenue by SKU" />
          <CardBody className="overflow-x-auto p-0">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#EAE1E8] bg-[#FAF7F2] uppercase text-[#746773]">
                <tr>
                  <th className="px-4 py-2.5">{t('Product')}</th>
                  <th className="px-4 py-2.5 text-right">{t('Orders')}</th>
                  <th className="px-4 py-2.5 text-right">{t('Units Sold')}</th>
                  <th className="px-4 py-2.5 text-right">{t('Revenue')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EAE1E8]">
                {topProducts.map((p: any) => (
                  <tr key={p.sku || p.productName}>
                    <td className="px-4 py-2.5 font-medium text-[#2A1F29]">
                      {t(p.productName)} <span className="text-[11px] text-[#746773]">({p.sku})</span>
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums">{p.ordersCount}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums">{formatNumber(p.unitsSold)}</td>
                    <td className="px-4 py-2.5 text-right font-semibold text-[#8E2485] tabular-nums">
                      {formatCurrency(p.revenue)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Customer & Enterprise Revenue Report" subtitle="Billed revenue vs collected payments" />
          <CardBody className="overflow-x-auto p-0">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#EAE1E8] bg-[#FAF7F2] uppercase text-[#746773]">
                <tr>
                  <th className="px-4 py-2.5">{t('Customer')}</th>
                  <th className="px-4 py-2.5">{t('Type')}</th>
                  <th className="px-4 py-2.5 text-right">{t('Orders')}</th>
                  <th className="px-4 py-2.5 text-right">{t('Collected')}</th>
                  <th className="px-4 py-2.5 text-right">{t('Total Revenue')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EAE1E8]">
                {topCustomers.map((c: any) => (
                  <tr key={c.customerName}>
                    <td className="px-4 py-2.5 font-medium text-[#2A1F29]">{c.customerName}</td>
                    <td className="px-4 py-2.5 capitalize text-[#746773]">{c.customerType}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums">{c.ordersCount}</td>
                    <td className="px-4 py-2.5 text-right text-[#1E7E47] tabular-nums">{formatCurrency(c.collected)}</td>
                    <td className="px-4 py-2.5 text-right font-semibold tabular-nums">{formatCurrency(c.revenue)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardBody>
        </Card>
      </div>

      {/* Order Revenue Ledger */}
      {orderLedger.length > 0 && (
        <Card>
          <CardHeader title="Order-Wise Revenue Ledger" subtitle="Billed total, received amount, and outstanding balance per order" />
          <CardBody className="overflow-x-auto p-0">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#EAE1E8] bg-[#FAF7F2] uppercase text-[#746773]">
                <tr>
                  <th className="px-4 py-2.5">{t('Order #')}</th>
                  <th className="px-4 py-2.5">{t('Type')}</th>
                  <th className="px-4 py-2.5">{t('Customer')}</th>
                  <th className="px-4 py-2.5">{t('Product')}</th>
                  <th className="px-4 py-2.5 text-right">{t('Quantity')}</th>
                  <th className="px-4 py-2.5 text-right">{t('Order Value')}</th>
                  <th className="px-4 py-2.5 text-right">{t('Collected')}</th>
                  <th className="px-4 py-2.5 text-right">{t('Pending', 'நிலுவை')}</th>
                  <th className="px-4 py-2.5">{t('Status')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EAE1E8]">
                {orderLedger.map((row: any) => (
                  <tr key={row.orderNumber}>
                    <td className="px-4 py-2.5 font-semibold text-[#2A1F29]">{row.orderNumber}</td>
                    <td className="px-4 py-2.5 uppercase text-[11px] text-[#746773]">{row.orderType}</td>
                    <td className="px-4 py-2.5">{row.customerName}</td>
                    <td className="px-4 py-2.5 text-[#746773]">{t(row.productName)}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums">{formatNumber(row.quantity)}</td>
                    <td className="px-4 py-2.5 text-right font-semibold tabular-nums">{formatCurrency(row.totalAmount)}</td>
                    <td className="px-4 py-2.5 text-right text-[#1E7E47] tabular-nums">{formatCurrency(row.paidAmount)}</td>
                    <td className="px-4 py-2.5 text-right text-[#9A600D] tabular-nums">{formatCurrency(row.pendingAmount)}</td>
                    <td className="px-4 py-2.5"><StatusBadge status={row.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardBody>
        </Card>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title="Artisan Performance Comparison" subtitle="Overall Score vs Quality & Delivery" />
          <CardBody className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={artisans}>
                <CartesianGrid strokeDasharray="3 3" stroke="#EAE1E8" />
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#746773' }} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#746773' }} />
                <Tooltip />
                <Bar dataKey="currentRating" name={t('Overall Rating')} fill="#8E2485" radius={[4, 4, 0, 0]} />
                <Bar dataKey="qualityScore" name={t('Quality')} fill="#B07D4F" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Inventory Stock & Consumption" />
          <CardBody className="overflow-x-auto p-0">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#EAE1E8] bg-[#FAF7F2] uppercase text-[#746773]">
                <tr>
                  <th className="px-4 py-2.5">{t('Material')}</th>
                  <th className="px-4 py-2.5">{t('Available')}</th>
                  <th className="px-4 py-2.5">{t('Reserved')}</th>
                  <th className="px-4 py-2.5">{t('Consumed')}</th>
                  <th className="px-4 py-2.5">{t('Stock Value')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EAE1E8]">
                {inventory.map((m: any) => (
                  <tr key={m.materialCode}>
                    <td className="px-4 py-2.5 font-medium">{m.name}</td>
                    <td className="px-4 py-2.5">{formatNumber(m.availableQuantity)} {m.unit}</td>
                    <td className="px-4 py-2.5">{formatNumber(m.reservedQuantity)} {m.unit}</td>
                    <td className="px-4 py-2.5">{formatNumber(m.consumedQuantity)} {m.unit}</td>
                    <td className="px-4 py-2.5 font-semibold">{formatCurrency(m.stockValue)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardBody>
        </Card>
      </div>
    </div>
  );
};
