import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { apiFetch } from '../../services/api';
import { Card, CardBody, CardHeader } from '../../components/ui/Card';
import { DataTable, Column } from '../../components/ui/DataTable';
import { StatusBadge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { LoadingState, ErrorState } from '../../components/common/StateViews';
import { formatCurrency, formatDate, formatNumber } from '../../utils/format';
import { useLanguage } from '../../utils/i18n';

export const OrdersListPage: React.FC<{ orderType?: 'all' | 'individual' | 'bulk' }> = ({
  orderType = 'all',
}) => {
  const navigate = useNavigate();
  const { t, isTa } = useLanguage();
  const [statusFilter, setStatusFilter] = useState('all');

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['orders', orderType, statusFilter],
    queryFn: () =>
      apiFetch<{ orders: any[] }>(
        `/orders?orderType=${orderType}&status=${statusFilter}`
      ),
    refetchInterval: 5000,
  });

  if (isLoading) return <LoadingState message="Loading orders..." />;
  if (error) return <ErrorState message={(error as Error).message} onRetry={refetch} />;

  const orders = data?.orders || [];
  const title =
    orderType === 'bulk'
      ? 'Enterprise Bulk Orders'
      : orderType === 'individual'
        ? 'Individual Customer Orders'
        : 'All Manufacturing Orders';

  const columns: Column<any>[] = [
    {
      key: 'orderNumber',
      header: 'Order ID',
      render: (r) => (
        <div>
          <div className="flex items-center gap-1.5">
            <span className="font-semibold text-[#8E2485]">{r.orderNumber}</span>
            {r.source === 'kottravai_storefront' && (
              <span className="rounded bg-[#F7EDF6] px-1.5 py-0.5 text-[10px] font-semibold text-[#8E2485] border border-[#E5CFE3]">
                {t('Storefront')}
              </span>
            )}
          </div>
          <span className="block text-[11px] capitalize text-[#746773]">
            {r.orderType}
            {r.externalOrderRef ? ` • ${r.externalOrderRef}` : ''}
          </span>
        </div>
      ),
    },
    {
      key: 'customer',
      header: 'Customer',
      render: (r) => (
        <div>
          <span className="font-medium text-[#2A1F29]">{r.customerId?.name || 'Customer'}</span>
          <span className="block text-[11px] capitalize text-[#746773]">{r.customerCategory}</span>
        </div>
      ),
    },
    {
      key: 'product',
      header: 'Product',
      render: (r) => r.productId?.name || 'Product',
    },
    {
      key: 'quantity',
      header: 'Quantity & Progress',
      render: (r) => {
        const pct = r.quantity > 0 ? Math.round((r.producedQuantity / r.quantity) * 100) : 0;
        return (
          <div className="min-w-[120px]">
            <span className="text-xs font-medium">
              {formatNumber(r.producedQuantity)} / {formatNumber(r.quantity)} ({pct}%)
            </span>
            <div className="mt-1 h-1.5 w-full rounded-full bg-[#EAE1E8]">
              <div
                className="h-1.5 rounded-full bg-[#8E2485]"
                style={{ width: `${Math.min(100, pct)}%` }}
              />
            </div>
          </div>
        );
      },
    },
    {
      key: 'totalAmount',
      header: 'Value',
      render: (r) => (
        <div>
          <span className="font-medium">{formatCurrency(r.totalAmount)}</span>
          <span className="block text-[11px] capitalize text-[#746773]">
            {r.paymentStatus.replace(/_/g, ' ')}
          </span>
        </div>
      ),
    },
    {
      key: 'materials',
      header: 'Materials',
      render: (r) => <StatusBadge status={r.materialReservationStatus} />,
    },
    {
      key: 'status',
      header: 'Status',
      render: (r) => <StatusBadge status={r.status} />,
    },
    {
      key: 'deadline',
      header: 'Deadline',
      className: 'whitespace-nowrap tabular-nums',
      render: (r) => <span className="text-xs text-[#746773] whitespace-nowrap">{formatDate(r.deliveryDeadline)}</span>,
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-serif-brand text-2xl font-semibold tracking-[-0.01em] text-[#2A1F29]">{t(title)}</h1>
          <p className="text-xs text-[#746773]">
            {t('Track individual and enterprise bulk orders from confirmation to final settlement.')}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-lg border border-[#EAE1E8] bg-white px-3 py-2 text-xs"
          >
            <option value="all">{t('All Statuses')}</option>
            <option value="draft">{t('draft')}</option>
            <option value="confirmed">{t('confirmed')}</option>
            <option value="awaiting_materials">{t('awaiting_materials')}</option>
            <option value="in_production">{t('in_production')}</option>
            <option value="quality_check">{t('quality_check')}</option>
            <option value="ready_for_dispatch">{t('ready_for_dispatch')}</option>
            <option value="partially_delivered">{t('partially_delivered')}</option>
            <option value="completed">{t('completed')}</option>
          </select>
          <Link to={`/orders/create?type=${orderType === 'bulk' ? 'bulk' : 'individual'}`}>
            <Button size="sm">
              <Plus className="h-4 w-4" /> {t('Create Order')}
            </Button>
          </Link>
        </div>
      </div>

      <Card>
        <CardHeader title={isTa ? `${orders.length} ஆர்டர்கள்` : `${orders.length} Orders`} />
        <CardBody>
          <DataTable
            data={orders}
            columns={columns}
            searchPlaceholder="Search by order ID, customer, or product..."
            searchFilter={(r, q) =>
              r.orderNumber.toLowerCase().includes(q) ||
              (r.customerId?.name || '').toLowerCase().includes(q) ||
              (r.productId?.name || '').toLowerCase().includes(q)
            }
            onRowClick={(r) => navigate(`/orders/${r._id}`)}
          />
        </CardBody>
      </Card>
    </div>
  );
};
