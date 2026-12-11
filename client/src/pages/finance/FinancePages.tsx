import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, IndianRupee } from 'lucide-react';
import { apiFetch } from '../../services/api';
import { useToast } from '../../context/ToastContext';
import { KPICard } from '../../components/common/KPICard';
import { Card, CardBody, CardHeader } from '../../components/ui/Card';
import { StatusBadge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Modal';
import { LoadingState, ErrorState } from '../../components/common/StateViews';
import { formatCurrency, formatDate } from '../../utils/format';
import { useLanguage } from '../../utils/i18n';

export const FinancePage: React.FC<{ section?: string }> = ({ section = 'overview' }) => {
  const { notify } = useToast();
  const { t, isTa } = useLanguage();
  const qc = useQueryClient();
  const [artisanPayOpen, setArtisanPayOpen] = useState(false);
  const [custPayOpen, setCustPayOpen] = useState(false);
  const [expenseOpen, setExpenseOpen] = useState(false);
  const [batchId, setBatchId] = useState('');
  const [orderId, setOrderId] = useState('');
  const [custPayType, setCustPayType] = useState<'advance' | 'partial' | 'milestone' | 'final'>('partial');
  const [custAmount, setCustAmount] = useState(10000);
  const [expAmount, setExpAmount] = useState(2500);
  const [expNotes, setExpNotes] = useState('Cluster electricity & packaging consumables');

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['finance-summary'],
    queryFn: () => apiFetch<any>('/finance/summary'),
  });
  const { data: prodData } = useQuery({
    queryKey: ['batches-fin'],
    queryFn: () => apiFetch<any>('/production/overview'),
  });
  const { data: ordData } = useQuery({
    queryKey: ['orders-fin'],
    queryFn: () => apiFetch<any>('/orders'),
  });

  const verifiedBatches = (prodData?.batches || []).filter(
    (b: any) => b.approvedQuantity > 0 || b.verifiedQuantity > 0
  );
  const orders = ordData?.orders || [];

  const createArtisanPayMut = useMutation({
    mutationFn: () =>
      apiFetch('/finance/artisan-payments', {
        method: 'POST',
        body: JSON.stringify({ batchId: batchId || verifiedBatches[0]?._id }),
      }),
    onSuccess: () => {
      notify('Artisan payment generated from verified quantities');
      setArtisanPayOpen(false);
      qc.invalidateQueries({ queryKey: ['finance-summary'] });
    },
    onError: (err: any) => notify(err.message, 'error'),
  });

  const markPaidMut = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) =>
      apiFetch(`/finance/payments/${id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      }),
    onSuccess: () => {
      notify('Payment status updated');
      qc.invalidateQueries({ queryKey: ['finance-summary'] });
    },
    onError: (err: any) => notify(err.message, 'error'),
  });

  const createCustPayMut = useMutation({
    mutationFn: () =>
      apiFetch('/finance/customer-payments', {
        method: 'POST',
        body: JSON.stringify({
          orderId: orderId || orders[0]?._id,
          paymentType: custPayType,
          amount: Number(custAmount),
        }),
      }),
    onSuccess: () => {
      notify('Customer payment recorded');
      setCustPayOpen(false);
      qc.invalidateQueries({ queryKey: ['finance-summary'] });
    },
    onError: (err: any) => notify(err.message, 'error'),
  });

  const createInvMut = useMutation({
    mutationFn: (ordId: string) =>
      apiFetch('/finance/invoices', {
        method: 'POST',
        body: JSON.stringify({ orderId: ordId }),
      }),
    onSuccess: () => {
      notify('Invoice generated');
      qc.invalidateQueries({ queryKey: ['finance-summary'] });
    },
    onError: (err: any) => notify(err.message, 'error'),
  });

  const expenseMut = useMutation({
    mutationFn: () =>
      apiFetch('/finance/expenses', {
        method: 'POST',
        body: JSON.stringify({ amount: Number(expAmount), notes: expNotes }),
      }),
    onSuccess: () => {
      notify('Expense recorded');
      setExpenseOpen(false);
      qc.invalidateQueries({ queryKey: ['finance-summary'] });
    },
    onError: (err: any) => notify(err.message, 'error'),
  });

  if (isLoading) return <LoadingState />;
  if (error) return <ErrorState message={(error as Error).message} onRetry={refetch} />;

  const { summary, payments, invoices } = data;
  const filteredPayments =
    section === 'artisan-payments'
      ? payments.filter((p: any) => p.direction === 'artisan_outbound')
      : section === 'customer-payments'
        ? payments.filter((p: any) => p.direction === 'customer_inbound')
        : section === 'expenses'
          ? payments.filter((p: any) => p.direction === 'expense')
          : payments;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#2A1F29]">{t('Financial Management')}</h1>
          <p className="text-xs text-[#746773]">
            {t(
              'Verified artisan payouts, customer settlements, invoices, and procurement expenses.',
              'சரிபார்க்கப்பட்ட கைவினைஞர் ஊதியங்கள், வாடிக்கையாளர் வசூல், விலைப்பட்டியல்கள் & செலவுகள்.'
            )}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={() => setExpenseOpen(true)}>
            {t('+ Log Expense', '+ செலவு பதிவு')}
          </Button>
          <Button size="sm" variant="outline" onClick={() => setCustPayOpen(true)}>
            {t('+ Customer Payment', '+ வாடிக்கையாளர் கட்டணம்')}
          </Button>
          <Button size="sm" disabled={verifiedBatches.length === 0} onClick={() => setArtisanPayOpen(true)}>
            <Plus className="h-4 w-4" /> {t('Pay Artisan (Verified)', 'ஊதியம் செலுத்து (சரிபார்த்தது)')}
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <KPICard
          title="Total Order Revenue"
          value={formatCurrency(summary.totalRevenue)}
          subtitle={
            isTa
              ? `பெற்றது: ${formatCurrency(summary.receivedCustomerPayments)}`
              : `Received: ${formatCurrency(summary.receivedCustomerPayments)}`
          }
          icon={<IndianRupee className="h-5 w-5" />}
          accent="success"
        />
        <KPICard
          title="Artisan Wages Paid"
          value={formatCurrency(summary.artisanWagesPaid)}
          subtitle={
            isTa
              ? `நிலுவை: ${formatCurrency(summary.artisanWagesPending)}`
              : `Pending: ${formatCurrency(summary.artisanWagesPending)}`
          }
        />
        <KPICard
          title="Outstanding Invoices"
          value={formatCurrency(summary.outstandingCustomerInvoices)}
          accent="warning"
        />
        <KPICard
          title="Net Contribution"
          value={formatCurrency(summary.netContribution)}
          subtitle={
            isTa
              ? `செலவுகள்: ${formatCurrency(summary.totalExpenses)}`
              : `Expenses: ${formatCurrency(summary.totalExpenses)}`
          }
          accent="primary"
        />
      </div>

      {section !== 'invoices' && (
        <Card>
          <CardHeader title="Payment Transactions" />
          <CardBody className="overflow-x-auto p-0">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#EAE1E8] bg-[#FAF7F2] uppercase text-[#746773]">
                <tr>
                  <th className="px-4 py-3">Ref #</th>
                  <th className="px-4 py-3">Direction & Type</th>
                  <th className="px-4 py-3">Party</th>
                  <th className="px-4 py-3">Verified Units × Rate</th>
                  <th className="px-4 py-3">Amount</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EAE1E8]">
                {filteredPayments.map((p: any) => (
                  <tr key={p._id}>
                    <td className="px-4 py-3 font-semibold text-[#8E2485]">
                      {p.paymentNumber}
                      <span className="block text-[10px] text-[#746773]">{formatDate(p.createdAt)}</span>
                    </td>
                    <td className="px-4 py-3 capitalize">
                      {p.direction.replace('_', ' ')} • {p.paymentType.replace('_', ' ')}
                    </td>
                    <td className="px-4 py-3">
                      {p.artisanId?.name || p.customerId?.name || p.notes || 'Expense'}
                    </td>
                    <td className="px-4 py-3 text-[#746773]">
                      {p.verifiedUnits > 0 ? `${p.verifiedUnits} × ₹${p.ratePerUnit}` : '—'}
                    </td>
                    <td className="px-4 py-3 font-bold">{formatCurrency(p.amount)}</td>
                    <td className="px-4 py-3"><StatusBadge status={p.status} /></td>
                    <td className="px-4 py-3 text-right">
                      {p.status !== 'paid' && p.status !== 'cancelled' && (
                        <Button
                          size="sm"
                          onClick={() => markPaidMut.mutate({ id: p._id, status: 'paid' })}
                        >
                          Mark Paid
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardBody>
        </Card>
      )}

      <Card>
        <CardHeader
          title="Customer Invoices"
          action={
            orders.length > 0 && (
              <Button size="sm" variant="outline" onClick={() => createInvMut.mutate(orders[0]._id)}>
                + Generate Invoice ({orders[0].orderNumber})
              </Button>
            )
          }
        />
        <CardBody className="overflow-x-auto p-0">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#EAE1E8] bg-[#FAF7F2] uppercase text-[#746773]">
              <tr>
                <th className="px-4 py-3">Invoice #</th>
                <th className="px-4 py-3">Order & Customer</th>
                <th className="px-4 py-3">Total (incl. tax)</th>
                <th className="px-4 py-3">Paid / Due</th>
                <th className="px-4 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EAE1E8]">
              {invoices.map((inv: any) => (
                <tr key={inv._id}>
                  <td className="px-4 py-3 font-semibold text-[#8E2485]">{inv.invoiceNumber}</td>
                  <td className="px-4 py-3">
                    {inv.orderId?.orderNumber} • {inv.customerId?.name}
                  </td>
                  <td className="px-4 py-3 font-semibold">{formatCurrency(inv.totalAmount)}</td>
                  <td className="px-4 py-3">
                    {formatCurrency(inv.paidAmount)} /{' '}
                    <span className="text-[#C94D4D]">{formatCurrency(inv.dueAmount)}</span>
                  </td>
                  <td className="px-4 py-3"><StatusBadge status={inv.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardBody>
      </Card>

      <Modal open={artisanPayOpen} onClose={() => setArtisanPayOpen(false)} title="Generate Verified Artisan Payment">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createArtisanPayMut.mutate();
          }}
          className="space-y-3"
        >
          <p className="text-xs text-[#746773]">
            Only supervisor-verified and quality-approved production units are eligible for payment.
          </p>
          <select
            value={batchId || verifiedBatches[0]?._id || ''}
            onChange={(e) => setBatchId(e.target.value)}
            className="w-full rounded-lg border border-[#EAE1E8] px-3 py-2 text-sm"
          >
            {verifiedBatches.map((b: any) => (
              <option key={b._id} value={b._id}>
                {b.batchNumber} — {b.artisanId?.name} ({b.approvedQuantity || b.verifiedQuantity} eligible units)
              </option>
            ))}
          </select>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setArtisanPayOpen(false)}>Cancel</Button>
            <Button type="submit">Create Payout</Button>
          </div>
        </form>
      </Modal>

      <Modal open={custPayOpen} onClose={() => setCustPayOpen(false)} title="Record Customer Payment">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createCustPayMut.mutate();
          }}
          className="space-y-3"
        >
          <select
            value={orderId || orders[0]?._id || ''}
            onChange={(e) => setOrderId(e.target.value)}
            className="w-full rounded-lg border border-[#EAE1E8] px-3 py-2 text-sm"
          >
            {orders.map((o: any) => (
              <option key={o._id} value={o._id}>
                {o.orderNumber} — {o.customerId?.name} (Total: {formatCurrency(o.totalAmount)})
              </option>
            ))}
          </select>
          <select
            value={custPayType}
            onChange={(e) => setCustPayType(e.target.value as any)}
            className="w-full rounded-lg border border-[#EAE1E8] px-3 py-2 text-sm"
          >
            <option value="advance">Advance Payment</option>
            <option value="partial">Partial Payment</option>
            <option value="milestone">Milestone Payment</option>
            <option value="final">Final Settlement</option>
          </select>
          <input
            type="number"
            min={1}
            value={custAmount}
            onChange={(e) => setCustAmount(Number(e.target.value))}
            className="w-full rounded-lg border border-[#EAE1E8] px-3 py-2 text-sm"
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setCustPayOpen(false)}>Cancel</Button>
            <Button type="submit">Record Payment</Button>
          </div>
        </form>
      </Modal>

      <Modal open={expenseOpen} onClose={() => setExpenseOpen(false)} title="Log Operational Expense">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            expenseMut.mutate();
          }}
          className="space-y-3"
        >
          <input
            type="number"
            min={1}
            value={expAmount}
            onChange={(e) => setExpAmount(Number(e.target.value))}
            className="w-full rounded-lg border border-[#EAE1E8] px-3 py-2 text-sm"
          />
          <input
            required
            value={expNotes}
            onChange={(e) => setExpNotes(e.target.value)}
            className="w-full rounded-lg border border-[#EAE1E8] px-3 py-2 text-sm"
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setExpenseOpen(false)}>Cancel</Button>
            <Button type="submit">Save Expense</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
