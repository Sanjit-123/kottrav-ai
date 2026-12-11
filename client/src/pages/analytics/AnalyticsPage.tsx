import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Download } from 'lucide-react';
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
import { useToast } from '../../context/ToastContext';
import { KPICard } from '../../components/common/KPICard';
import { Card, CardBody, CardHeader } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { LoadingState, ErrorState } from '../../components/common/StateViews';
import { formatCurrency, formatNumber } from '../../utils/format';

export const AnalyticsPage: React.FC = () => {
  const { notify } = useToast();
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

  const { orders, production, artisans, inventory, financial } = data;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#2A1F29]">Analytics & Reports</h1>
          <p className="text-xs text-[#746773]">
            Order, production, artisan performance, inventory, and financial analytics with CSV export.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {['orders', 'artisans', 'inventory', 'payments'].map((ds) => (
            <Button key={ds} size="sm" variant="outline" onClick={() => handleExport(ds)}>
              <Download className="h-3.5 w-3.5" /> Export {ds} CSV
            </Button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <KPICard
          title="Order Completion Rate"
          value={`${orders.completionRate}%`}
          subtitle={`${orders.totalOrders} total • ${orders.delayedOrders} delayed`}
        />
        <KPICard
          title="Batch Completion Rate"
          value={`${production.batchCompletionRate}%`}
          subtitle={`${formatNumber(production.totalVolumeProduced)} / ${formatNumber(production.totalVolumeAllocated)} units`}
          accent="success"
        />
        <KPICard
          title="Capacity Utilization"
          value={`${production.capacityUtilization}%`}
          subtitle={`QA Acceptance: ${production.qualityAcceptanceRate}%`}
        />
        <KPICard
          title="Gross Contribution"
          value={formatCurrency(financial.grossContribution)}
          subtitle={`Revenue: ${formatCurrency(financial.revenue)}`}
          accent="success"
        />
      </div>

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
                <Bar dataKey="currentRating" name="Overall Rating" fill="#8E2485" radius={[4, 4, 0, 0]} />
                <Bar dataKey="qualityScore" name="Quality" fill="#B07D4F" radius={[4, 4, 0, 0]} />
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
                  <th className="px-4 py-2.5">Material</th>
                  <th className="px-4 py-2.5">Available</th>
                  <th className="px-4 py-2.5">Reserved</th>
                  <th className="px-4 py-2.5">Consumed</th>
                  <th className="px-4 py-2.5">Stock Value</th>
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
