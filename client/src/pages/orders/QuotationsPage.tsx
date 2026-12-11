import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { Plus, Printer, ArrowRightCircle } from 'lucide-react';
import { apiFetch } from '../../services/api';
import { useToast } from '../../context/ToastContext';
import { Card, CardBody, CardHeader } from '../../components/ui/Card';
import { DataTable, Column } from '../../components/ui/DataTable';
import { StatusBadge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Modal';
import { LoadingState, ErrorState } from '../../components/common/StateViews';
import { formatCurrency, formatNumber } from '../../utils/format';

export const QuotationsPage: React.FC = () => {
  const { notify } = useToast();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);

  const [customerId, setCustomerId] = useState('');
  const [productId, setProductId] = useState('');
  const [quantity, setQuantity] = useState(2000);
  const [unitSellingPrice, setUnitSellingPrice] = useState(240);
  const [costs, setCosts] = useState({
    materialCost: 42000,
    artisanWages: 110000,
    packagingCost: 28000,
    transportationCost: 9000,
    operationalExpenses: 12000,
    otherCosts: 0,
  });

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['quotations'],
    queryFn: () => apiFetch<{ quotations: any[] }>('/quotations'),
  });
  const { data: custData } = useQuery({
    queryKey: ['customers-q'],
    queryFn: () => apiFetch<{ customers: any[] }>('/customers'),
  });
  const { data: prodData } = useQuery({
    queryKey: ['products-q'],
    queryFn: () => apiFetch<{ products: any[] }>('/inventory/products'),
  });

  const customers = custData?.customers || [];
  const products = prodData?.products || [];
  const activeCustomerId = customerId || customers[0]?._id || '';
  const activeProductId = productId || products[0]?._id || '';

  const autoEstimate = async () => {
    if (!activeProductId) return;
    try {
      const res = await apiFetch<any>(
        `/quotations/estimate?productId=${activeProductId}&quantity=${quantity}`
      );
      setUnitSellingPrice(res.unitSellingPrice);
      setCosts(res.costs);
      notify('Cost estimation populated from product BOM & labor rates');
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  const createMut = useMutation({
    mutationFn: () =>
      apiFetch('/quotations', {
        method: 'POST',
        body: JSON.stringify({
          customerId: activeCustomerId,
          productId: activeProductId,
          quantity: Number(quantity),
          unitSellingPrice: Number(unitSellingPrice),
          costs,
        }),
      }),
    onSuccess: () => {
      notify('Quotation drafted (orders are not auto-confirmed until approved & converted)');
      setOpen(false);
      qc.invalidateQueries({ queryKey: ['quotations'] });
    },
    onError: (err: any) => notify(err.message, 'error'),
  });

  const decisionMut = useMutation({
    mutationFn: ({ id, decision }: { id: string; decision: string }) =>
      apiFetch(`/quotations/${id}/decision`, {
        method: 'POST',
        body: JSON.stringify({ decision }),
      }),
    onSuccess: () => {
      notify('Quotation status updated');
      qc.invalidateQueries({ queryKey: ['quotations'] });
    },
    onError: (err: any) => notify(err.message, 'error'),
  });

  const convertMut = useMutation({
    mutationFn: (id: string) => apiFetch<any>(`/quotations/${id}/convert`, { method: 'POST' }),
    onSuccess: (res) => {
      notify(`Converted to ${res.order.orderNumber}`);
      qc.invalidateQueries({ queryKey: ['quotations'] });
      navigate(`/orders/${res.order._id}`);
    },
    onError: (err: any) => notify(err.message, 'error'),
  });

  if (isLoading) return <LoadingState />;
  if (error) return <ErrorState message={(error as Error).message} onRetry={refetch} />;

  const totalSell = unitSellingPrice * quantity;
  const totalCost =
    costs.materialCost +
    costs.artisanWages +
    costs.packagingCost +
    costs.transportationCost +
    costs.operationalExpenses +
    costs.otherCosts;
  const grossContribution = totalSell - totalCost;

  const columns: Column<any>[] = [
    {
      key: 'num',
      header: 'Quotation #',
      render: (r) => <span className="font-semibold text-[#8E2485]">{r.quotationNumber}</span>,
    },
    {
      key: 'cust',
      header: 'Customer & Product',
      render: (r) => (
        <div>
          <p className="font-medium text-[#2A1F29]">{r.customerId?.name}</p>
          <p className="text-xs text-[#746773]">
            {r.productId?.name} × {formatNumber(r.quantity)}
          </p>
        </div>
      ),
    },
    {
      key: 'sell',
      header: 'Selling Price',
      render: (r) => formatCurrency(r.totalSellingPrice),
    },
    {
      key: 'cost',
      header: 'Mfg Cost',
      render: (r) => formatCurrency(r.totalManufacturingCost),
    },
    {
      key: 'contrib',
      header: 'Gross Contribution',
      render: (r) => (
        <div>
          <span className="font-semibold text-[#249A57]">{formatCurrency(r.grossContribution)}</span>
          <span className="block text-[11px] text-[#746773]">{r.marginPercent}% margin</span>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (r) => <StatusBadge status={r.status} />,
    },
    {
      key: 'actions',
      header: 'Actions',
      render: (r) => (
        <div className="flex flex-wrap gap-1.5">
          {r.status === 'draft' && (
            <>
              <Button
                size="sm"
                onClick={() => decisionMut.mutate({ id: r._id, decision: 'approved' })}
              >
                Approve
              </Button>
              <Button
                size="sm"
                variant="danger"
                onClick={() => decisionMut.mutate({ id: r._id, decision: 'rejected' })}
              >
                Reject
              </Button>
            </>
          )}
          {r.status === 'approved' && (
            <Button size="sm" onClick={() => convertMut.mutate(r._id)}>
              <ArrowRightCircle className="h-3.5 w-3.5" /> Convert to Order
            </Button>
          )}
          <Button size="sm" variant="outline" onClick={() => window.print()}>
            <Printer className="h-3.5 w-3.5" /> PDF
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#2A1F29]">Quotations & Cost Estimation</h1>
          <p className="text-xs text-[#746773]">
            Estimate manufacturing costs and gross contribution before confirming bulk orders.
          </p>
        </div>
        <Button size="sm" onClick={() => setOpen(true)}>
          <Plus className="h-4 w-4" /> Generate Quotation
        </Button>
      </div>

      <Card>
        <CardHeader title="Quotation Ledger" />
        <CardBody>
          <DataTable
            data={data?.quotations || []}
            columns={columns}
            searchPlaceholder="Search quotations..."
            searchFilter={(r, q) =>
              r.quotationNumber.toLowerCase().includes(q) ||
              (r.customerId?.name || '').toLowerCase().includes(q)
            }
          />
        </CardBody>
      </Card>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Generate Cost Estimation & Quotation"
        maxWidth="max-w-2xl"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createMut.mutate();
          }}
          className="space-y-4"
        >
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="text-xs font-medium">Customer</label>
              <select
                value={activeCustomerId}
                onChange={(e) => setCustomerId(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#EAE1E8] px-3 py-2 text-sm"
              >
                {customers.map((c) => (
                  <option key={c._id} value={c._id}>{c.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-xs font-medium">Product</label>
              <select
                value={activeProductId}
                onChange={(e) => setProductId(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#EAE1E8] px-3 py-2 text-sm"
              >
                {products.map((p) => (
                  <option key={p._id} value={p._id}>{p.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-xs font-medium">Quantity</label>
              <input
                type="number"
                min={1}
                value={quantity}
                onChange={(e) => setQuantity(Number(e.target.value))}
                className="mt-1 w-full rounded-lg border border-[#EAE1E8] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="text-xs font-medium">Unit Selling Price (₹)</label>
              <div className="mt-1 flex gap-2">
                <input
                  type="number"
                  min={0}
                  value={unitSellingPrice}
                  onChange={(e) => setUnitSellingPrice(Number(e.target.value))}
                  className="flex-1 rounded-lg border border-[#EAE1E8] px-3 py-2 text-sm"
                />
                <Button type="button" variant="outline" size="sm" onClick={autoEstimate}>
                  Auto-Estimate
                </Button>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 rounded-lg border border-[#EAE1E8] bg-[#FAF7F2] p-3 sm:grid-cols-3">
            {Object.entries({
              materialCost: 'Raw Materials (₹)',
              artisanWages: 'Artisan Wages (₹)',
              packagingCost: 'Packaging (₹)',
              transportationCost: 'Transportation (₹)',
              operationalExpenses: 'Operational (₹)',
              otherCosts: 'Other Costs (₹)',
            }).map(([key, label]) => (
              <div key={key}>
                <label className="text-[11px] font-medium text-[#746773]">{label}</label>
                <input
                  type="number"
                  min={0}
                  value={(costs as any)[key]}
                  onChange={(e) =>
                    setCosts({ ...costs, [key]: Number(e.target.value) })
                  }
                  className="mt-1 w-full rounded border border-[#EAE1E8] bg-white px-2.5 py-1.5 text-sm"
                />
              </div>
            ))}
          </div>

          <div className="grid grid-cols-3 gap-3 rounded-lg border border-[#E5CFE3] bg-[#F7EDF6] p-3 text-xs">
            <div>
              <span className="text-[#746773]">Total Selling Price</span>
              <p className="text-sm font-bold text-[#2A1F29]">{formatCurrency(totalSell)}</p>
            </div>
            <div>
              <span className="text-[#746773]">Total Manufacturing Cost</span>
              <p className="text-sm font-bold text-[#2A1F29]">{formatCurrency(totalCost)}</p>
            </div>
            <div>
              <span className="text-[#746773]">Gross Contribution</span>
              <p className={`text-sm font-bold ${grossContribution >= 0 ? 'text-[#249A57]' : 'text-[#C94D4D]'}`}>
                {formatCurrency(grossContribution)}
              </p>
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={createMut.isPending}>Save Draft Quotation</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
