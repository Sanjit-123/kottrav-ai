import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, AlertTriangle } from 'lucide-react';
import { apiFetch } from '../../services/api';
import { useToast } from '../../context/ToastContext';
import { Card, CardBody, CardHeader } from '../../components/ui/Card';
import { DataTable, Column } from '../../components/ui/DataTable';
import { StatusBadge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Modal';
import { LoadingState, ErrorState } from '../../components/common/StateViews';
import { formatCurrency, formatDate, formatNumber } from '../../utils/format';

export const RawMaterialsPage: React.FC = () => {
  const { notify } = useToast();
  const qc = useQueryClient();
  const [addOpen, setAddOpen] = useState(false);
  const [stockTarget, setStockTarget] = useState<any>(null);
  const [stockForm, setStockForm] = useState({ type: 'add', quantity: 100, notes: '' });
  const [matForm, setMatForm] = useState({
    name: '',
    category: 'Natural Fiber',
    unit: 'kg',
    availableQuantity: 500,
    minimumStockLevel: 100,
    unitPurchasePrice: 40,
  });

  const { data: matData, isLoading, error, refetch } = useQuery({
    queryKey: ['materials'],
    queryFn: () => apiFetch<{ materials: any[] }>('/inventory/materials'),
  });
  const { data: txData } = useQuery({
    queryKey: ['inventory-tx'],
    queryFn: () => apiFetch<{ transactions: any[] }>('/inventory/transactions'),
  });

  const createMut = useMutation({
    mutationFn: () => apiFetch('/inventory/materials', { method: 'POST', body: JSON.stringify(matForm) }),
    onSuccess: () => {
      notify('Raw material added');
      setAddOpen(false);
      qc.invalidateQueries({ queryKey: ['materials'] });
      qc.invalidateQueries({ queryKey: ['inventory-tx'] });
    },
    onError: (err: any) => notify(err.message, 'error'),
  });

  const adjustMut = useMutation({
    mutationFn: () =>
      apiFetch(`/inventory/materials/${stockTarget._id}/stock`, {
        method: 'POST',
        body: JSON.stringify(stockForm),
      }),
    onSuccess: () => {
      notify('Stock movement recorded');
      setStockTarget(null);
      qc.invalidateQueries({ queryKey: ['materials'] });
      qc.invalidateQueries({ queryKey: ['inventory-tx'] });
    },
    onError: (err: any) => notify(err.message, 'error'),
  });

  if (isLoading) return <LoadingState />;
  if (error) return <ErrorState message={(error as Error).message} onRetry={refetch} />;

  const materials = matData?.materials || [];
  const transactions = txData?.transactions || [];

  const columns: Column<any>[] = [
    {
      key: 'code',
      header: 'Material',
      render: (r) => (
        <div>
          <span className="font-semibold text-[#8E2485]">{r.name}</span>
          <span className="block text-[11px] text-[#746773]">{r.materialCode} • {r.category}</span>
        </div>
      ),
    },
    {
      key: 'avail',
      header: 'Available',
      render: (r) => (
        <span className={r.availableQuantity <= r.minimumStockLevel ? 'font-bold text-[#C94D4D]' : 'font-semibold'}>
          {formatNumber(r.availableQuantity)} {r.unit}
        </span>
      ),
    },
    {
      key: 'reserved',
      header: 'Reserved',
      render: (r) => `${formatNumber(r.reservedQuantity)} ${r.unit}`,
    },
    {
      key: 'min',
      header: 'Min Level',
      render: (r) => `${formatNumber(r.minimumStockLevel)} ${r.unit}`,
    },
    {
      key: 'price',
      header: 'Unit Price',
      render: (r) => formatCurrency(r.unitPurchasePrice),
    },
    {
      key: 'status',
      header: 'Stock Status',
      render: (r) =>
        r.availableQuantity <= 0 ? (
          <StatusBadge status="shortage" label="Out of Stock" />
        ) : r.availableQuantity <= r.minimumStockLevel ? (
          <StatusBadge status="pending" label="Low Stock" />
        ) : (
          <StatusBadge status="reserved" label="Healthy" />
        ),
    },
    {
      key: 'actions',
      header: 'Stock Action',
      render: (r) => (
        <Button size="sm" variant="outline" onClick={() => setStockTarget(r)}>
          Adjust Stock
        </Button>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#2A1F29]">Raw Materials & Stock Management</h1>
          <p className="text-xs text-[#746773]">
            Track available vs reserved inventory, minimum thresholds, and stock movement ledger.
          </p>
        </div>
        <Button size="sm" onClick={() => setAddOpen(true)}>
          <Plus className="h-4 w-4" /> Add Raw Material
        </Button>
      </div>

      <Card>
        <CardHeader title="Raw Material Inventory" />
        <CardBody>
          <DataTable
            data={materials}
            columns={columns}
            searchPlaceholder="Search materials..."
            searchFilter={(r, q) =>
              r.name.toLowerCase().includes(q) || r.materialCode.toLowerCase().includes(q)
            }
          />
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Recent Stock Movement History" />
        <CardBody className="overflow-x-auto p-0">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#EAE1E8] bg-[#FAF7F2] uppercase text-[#746773]">
              <tr>
                <th className="px-4 py-2.5">Material</th>
                <th className="px-4 py-2.5">Movement</th>
                <th className="px-4 py-2.5">Qty</th>
                <th className="px-4 py-2.5">Available (Before → After)</th>
                <th className="px-4 py-2.5">Reference</th>
                <th className="px-4 py-2.5">Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EAE1E8]">
              {transactions.slice(0, 15).map((tx: any) => (
                <tr key={tx._id}>
                  <td className="px-4 py-2.5 font-medium">{tx.rawMaterialId?.name}</td>
                  <td className="px-4 py-2.5">
                    <StatusBadge status={tx.type === 'damage' ? 'rejected' : 'confirmed'} label={tx.type} />
                  </td>
                  <td className="px-4 py-2.5 font-semibold">{tx.quantity}</td>
                  <td className="px-4 py-2.5">
                    {tx.previousAvailable} → {tx.newAvailable}
                  </td>
                  <td className="px-4 py-2.5 text-[#746773]">{tx.referenceId || tx.notes}</td>
                  <td className="px-4 py-2.5 text-[#746773]">{formatDate(tx.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardBody>
      </Card>

      <Modal open={addOpen} onClose={() => setAddOpen(false)} title="Add Raw Material">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createMut.mutate();
          }}
          className="grid grid-cols-1 gap-3 sm:grid-cols-2"
        >
          <div>
            <label className="text-xs font-medium">Material Name *</label>
            <input
              required
              value={matForm.name}
              onChange={(e) => setMatForm({ ...matForm, name: e.target.value })}
              className="mt-1 w-full rounded-lg border border-[#EAE1E8] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="text-xs font-medium">Category *</label>
            <input
              required
              value={matForm.category}
              onChange={(e) => setMatForm({ ...matForm, category: e.target.value })}
              className="mt-1 w-full rounded-lg border border-[#EAE1E8] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="text-xs font-medium">Unit *</label>
            <input
              required
              value={matForm.unit}
              onChange={(e) => setMatForm({ ...matForm, unit: e.target.value })}
              className="mt-1 w-full rounded-lg border border-[#EAE1E8] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="text-xs font-medium">Opening Stock</label>
            <input
              type="number"
              min={0}
              value={matForm.availableQuantity}
              onChange={(e) => setMatForm({ ...matForm, availableQuantity: Number(e.target.value) })}
              className="mt-1 w-full rounded-lg border border-[#EAE1E8] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="text-xs font-medium">Minimum Stock Level</label>
            <input
              type="number"
              min={0}
              value={matForm.minimumStockLevel}
              onChange={(e) => setMatForm({ ...matForm, minimumStockLevel: Number(e.target.value) })}
              className="mt-1 w-full rounded-lg border border-[#EAE1E8] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="text-xs font-medium">Unit Purchase Price (₹)</label>
            <input
              type="number"
              min={0}
              value={matForm.unitPurchasePrice}
              onChange={(e) => setMatForm({ ...matForm, unitPurchasePrice: Number(e.target.value) })}
              className="mt-1 w-full rounded-lg border border-[#EAE1E8] px-3 py-2 text-sm"
            />
          </div>
          <div className="sm:col-span-2 flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setAddOpen(false)}>Cancel</Button>
            <Button type="submit">Save Material</Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(stockTarget)}
        onClose={() => setStockTarget(null)}
        title={`Adjust Stock — ${stockTarget?.name || ''}`}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            adjustMut.mutate();
          }}
          className="space-y-3"
        >
          <div>
            <label className="text-xs font-medium">Movement Type</label>
            <select
              value={stockForm.type}
              onChange={(e) => setStockForm({ ...stockForm, type: e.target.value })}
              className="mt-1 w-full rounded-lg border border-[#EAE1E8] px-3 py-2 text-sm"
            >
              <option value="add">Add Inventory (+)</option>
              <option value="remove">Remove Inventory (-)</option>
              <option value="damage">Damaged Material (-)</option>
              <option value="adjust">Set Exact Available Qty</option>
            </select>
          </div>
          <div>
            <label className="text-xs font-medium">Quantity ({stockTarget?.unit})</label>
            <input
              type="number"
              min={1}
              required
              value={stockForm.quantity}
              onChange={(e) => setStockForm({ ...stockForm, quantity: Number(e.target.value) })}
              className="mt-1 w-full rounded-lg border border-[#EAE1E8] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="text-xs font-medium">Notes</label>
            <input
              value={stockForm.notes}
              onChange={(e) => setStockForm({ ...stockForm, notes: e.target.value })}
              className="mt-1 w-full rounded-lg border border-[#EAE1E8] px-3 py-2 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setStockTarget(null)}>Cancel</Button>
            <Button type="submit">Apply Adjustment</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

export const ProductsCatalogPage: React.FC = () => {
  const { notify } = useToast();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({
    name: '',
    category: 'Handcrafted Goods',
    unitPrice: 220,
    requiredSkills: 'Textile Weaving, Finishing',
    laborCostPerUnit: 50,
    packagingCostPerUnit: 15,
    rawMaterialId: '',
    quantityPerUnit: 0.3,
  });

  const { data: prodData, isLoading, error, refetch } = useQuery({
    queryKey: ['products'],
    queryFn: () => apiFetch<{ products: any[] }>('/inventory/products'),
  });
  const { data: matData } = useQuery({
    queryKey: ['materials-for-bom'],
    queryFn: () => apiFetch<{ materials: any[] }>('/inventory/materials'),
  });

  const createMut = useMutation({
    mutationFn: () => {
      const mat = (matData?.materials || []).find((m) => m._id === (form.rawMaterialId || matData?.materials?.[0]?._id));
      return apiFetch('/inventory/products', {
        method: 'POST',
        body: JSON.stringify({
          name: form.name,
          category: form.category,
          unitPrice: Number(form.unitPrice),
          requiredSkills: form.requiredSkills.split(',').map((s) => s.trim()).filter(Boolean),
          laborCostPerUnit: Number(form.laborCostPerUnit),
          packagingCostPerUnit: Number(form.packagingCostPerUnit),
          billOfMaterials: mat
            ? [
                {
                  rawMaterialId: mat._id,
                  materialName: mat.name,
                  quantityPerUnit: Number(form.quantityPerUnit),
                  unit: mat.unit,
                },
              ]
            : [],
        }),
      });
    },
    onSuccess: () => {
      notify('Product added to catalog');
      setOpen(false);
      qc.invalidateQueries({ queryKey: ['products'] });
    },
    onError: (err: any) => notify(err.message, 'error'),
  });

  if (isLoading) return <LoadingState />;
  if (error) return <ErrorState message={(error as Error).message} onRetry={refetch} />;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-[#2A1F29]">Products & Bill of Materials (BOM)</h1>
          <p className="text-xs text-[#746773]">Define SKU pricing, required artisan skills, and material recipes.</p>
        </div>
        <Button size="sm" onClick={() => setOpen(true)}>
          <Plus className="h-4 w-4" /> Add Product
        </Button>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {(prodData?.products || []).map((p: any) => (
          <Card key={p._id} className="p-5">
            <div className="flex items-start justify-between">
              <div>
                <span className="text-xs font-semibold text-[#8E2485]">{p.sku}</span>
                <h3 className="text-base font-semibold text-[#2A1F29]">{p.name}</h3>
                <p className="text-xs text-[#746773]">{p.category}</p>
              </div>
              <span className="text-base font-bold text-[#2A1F29]">{formatCurrency(p.unitPrice)}</span>
            </div>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {(p.requiredSkills || []).map((sk: string) => (
                <span key={sk} className="rounded-full bg-[#F7EDF6] px-2.5 py-0.5 text-[11px] font-medium text-[#8E2485]">
                  {sk}
                </span>
              ))}
            </div>
            <div className="mt-3 border-t border-[#EAE1E8] pt-3 text-xs text-[#746773]">
              <strong>BOM:</strong>{' '}
              {p.billOfMaterials?.length
                ? p.billOfMaterials.map((b: any) => `${b.materialName} (${b.quantityPerUnit} ${b.unit}/unit)`).join(', ')
                : 'No BOM items'}
            </div>
          </Card>
        ))}
      </div>

      <Modal open={open} onClose={() => setOpen(false)} title="Create Product SKU">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createMut.mutate();
          }}
          className="space-y-3"
        >
          <div>
            <label className="text-xs font-medium">Product Name *</label>
            <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="mt-1 w-full rounded-lg border border-[#EAE1E8] px-3 py-2 text-sm" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-medium">Category</label>
              <input value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className="mt-1 w-full rounded-lg border border-[#EAE1E8] px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="text-xs font-medium">Selling Price (₹)</label>
              <input type="number" value={form.unitPrice} onChange={(e) => setForm({ ...form, unitPrice: Number(e.target.value) })} className="mt-1 w-full rounded-lg border border-[#EAE1E8] px-3 py-2 text-sm" />
            </div>
          </div>
          <div>
            <label className="text-xs font-medium">Required Skills (comma separated)</label>
            <input value={form.requiredSkills} onChange={(e) => setForm({ ...form, requiredSkills: e.target.value })} className="mt-1 w-full rounded-lg border border-[#EAE1E8] px-3 py-2 text-sm" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-medium">Primary Raw Material</label>
              <select value={form.rawMaterialId || matData?.materials?.[0]?._id || ''} onChange={(e) => setForm({ ...form, rawMaterialId: e.target.value })} className="mt-1 w-full rounded-lg border border-[#EAE1E8] px-3 py-2 text-sm">
                {(matData?.materials || []).map((m) => (
                  <option key={m._id} value={m._id}>{m.name} ({m.unit})</option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-xs font-medium">Qty per Unit</label>
              <input type="number" step="0.05" min="0.01" value={form.quantityPerUnit} onChange={(e) => setForm({ ...form, quantityPerUnit: Number(e.target.value) })} className="mt-1 w-full rounded-lg border border-[#EAE1E8] px-3 py-2 text-sm" />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit">Save Product</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

export const ProcurementPage: React.FC = () => {
  const { notify } = useToast();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [supplierId, setSupplierId] = useState('');
  const [rawMaterialId, setRawMaterialId] = useState('');
  const [quantity, setQuantity] = useState(500);
  const [unitPrice, setUnitPrice] = useState(180);

  const { data: poData, isLoading, error, refetch } = useQuery({
    queryKey: ['purchase-orders'],
    queryFn: () => apiFetch<{ purchaseOrders: any[] }>('/procurement/purchase-orders'),
  });
  const { data: supData } = useQuery({
    queryKey: ['suppliers'],
    queryFn: () => apiFetch<{ suppliers: any[] }>('/procurement/suppliers'),
  });
  const { data: matData } = useQuery({
    queryKey: ['materials-po'],
    queryFn: () => apiFetch<{ materials: any[] }>('/inventory/materials'),
  });

  const createMut = useMutation({
    mutationFn: () =>
      apiFetch('/procurement/purchase-orders', {
        method: 'POST',
        body: JSON.stringify({
          supplierId: supplierId || supData?.suppliers?.[0]?._id,
          items: [
            {
              rawMaterialId: rawMaterialId || matData?.materials?.[0]?._id,
              quantity: Number(quantity),
              unitPrice: Number(unitPrice),
            },
          ],
          expectedDeliveryDate: new Date(Date.now() + 5 * 86400000).toISOString(),
        }),
      }),
    onSuccess: () => {
      notify('Purchase request created');
      setOpen(false);
      qc.invalidateQueries({ queryKey: ['purchase-orders'] });
    },
    onError: (err: any) => notify(err.message, 'error'),
  });

  const statusMut = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) =>
      apiFetch(`/procurement/purchase-orders/${id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      }),
    onSuccess: (_res, vars) => {
      notify(
        vars.status === 'delivered'
          ? 'PO delivered & raw material inventory automatically restocked'
          : `PO marked ${vars.status}`
      );
      qc.invalidateQueries({ queryKey: ['purchase-orders'] });
      qc.invalidateQueries({ queryKey: ['materials'] });
    },
    onError: (err: any) => notify(err.message, 'error'),
  });

  if (isLoading) return <LoadingState />;
  if (error) return <ErrorState message={(error as Error).message} onRetry={refetch} />;

  const lowMaterials = (matData?.materials || []).filter(
    (m: any) => m.availableQuantity <= m.minimumStockLevel
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#2A1F29]">Purchase Requests & Procurement</h1>
          <p className="text-xs text-[#746773]">
            Manage purchase orders, supplier deliveries, and automatic stock replenishment.
          </p>
        </div>
        <Button size="sm" onClick={() => setOpen(true)}>
          <Plus className="h-4 w-4" /> Create Purchase Request
        </Button>
      </div>

      {lowMaterials.length > 0 && (
        <div className="rounded-xl border border-[#F2DFB6] bg-[#FDF6E9] p-4 text-xs">
          <div className="flex items-center gap-2 font-semibold text-[#A8721A]">
            <AlertTriangle className="h-4 w-4" /> Recommended Procurement
          </div>
          <p className="mt-1 text-[#2A1F29]">
            Low stock materials:{' '}
            {lowMaterials
              .map((m: any) => `${m.name} (${m.availableQuantity}/${m.minimumStockLevel} ${m.unit})`)
              .join(' • ')}
          </p>
        </div>
      )}

      <Card>
        <CardHeader title="Purchase Orders" />
        <CardBody className="overflow-x-auto p-0">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#EAE1E8] bg-[#FAF7F2] uppercase text-[#746773]">
              <tr>
                <th className="px-4 py-3">PO #</th>
                <th className="px-4 py-3">Supplier</th>
                <th className="px-4 py-3">Items</th>
                <th className="px-4 py-3">Amount</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Workflow Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EAE1E8]">
              {(poData?.purchaseOrders || []).map((po: any) => (
                <tr key={po._id}>
                  <td className="px-4 py-3 font-semibold text-[#8E2485]">{po.poNumber}</td>
                  <td className="px-4 py-3">{po.supplierId?.name || 'Supplier'}</td>
                  <td className="px-4 py-3">
                    {po.items.map((i: any) => `${i.materialName} (${i.quantity})`).join(', ')}
                  </td>
                  <td className="px-4 py-3 font-semibold">{formatCurrency(po.totalAmount)}</td>
                  <td className="px-4 py-3">
                    <StatusBadge status={po.status === 'delivered' ? 'delivered' : 'pending'} label={po.status} />
                  </td>
                  <td className="px-4 py-3 text-right space-x-1.5">
                    {po.status === 'requested' && (
                      <Button size="sm" variant="outline" onClick={() => statusMut.mutate({ id: po._id, status: 'approved' })}>
                        Approve
                      </Button>
                    )}
                    {['approved', 'ordered', 'in_transit'].includes(po.status) && (
                      <Button size="sm" onClick={() => statusMut.mutate({ id: po._id, status: 'delivered' })}>
                        Mark Delivered & Restock
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardBody>
      </Card>

      <Modal open={open} onClose={() => setOpen(false)} title="Create Purchase Request">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createMut.mutate();
          }}
          className="space-y-3"
        >
          <div>
            <label className="text-xs font-medium">Supplier</label>
            <select
              value={supplierId || supData?.suppliers?.[0]?._id || ''}
              onChange={(e) => setSupplierId(e.target.value)}
              className="mt-1 w-full rounded-lg border border-[#EAE1E8] px-3 py-2 text-sm"
            >
              {(supData?.suppliers || []).map((s) => (
                <option key={s._id} value={s._id}>{s.name} ({s.leadTimeDays}d lead)</option>
              ))}
            </select>
          </div>
          <div>
            <label className="text-xs font-medium">Raw Material</label>
            <select
              value={rawMaterialId || matData?.materials?.[0]?._id || ''}
              onChange={(e) => setRawMaterialId(e.target.value)}
              className="mt-1 w-full rounded-lg border border-[#EAE1E8] px-3 py-2 text-sm"
            >
              {(matData?.materials || []).map((m) => (
                <option key={m._id} value={m._id}>{m.name} (Avail: {m.availableQuantity} {m.unit})</option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-medium">Quantity</label>
              <input type="number" min={1} value={quantity} onChange={(e) => setQuantity(Number(e.target.value))} className="mt-1 w-full rounded-lg border border-[#EAE1E8] px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="text-xs font-medium">Unit Price (₹)</label>
              <input type="number" min={0} value={unitPrice} onChange={(e) => setUnitPrice(Number(e.target.value))} className="mt-1 w-full rounded-lg border border-[#EAE1E8] px-3 py-2 text-sm" />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit">Submit Purchase Request</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

export const SuppliersPage: React.FC = () => {
  const { notify } = useToast();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({
    name: '',
    contactPerson: '',
    phone: '',
    email: '',
    address: '',
    leadTimeDays: 4,
  });

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['suppliers'],
    queryFn: () => apiFetch<{ suppliers: any[] }>('/procurement/suppliers'),
  });

  const createMut = useMutation({
    mutationFn: () => apiFetch('/procurement/suppliers', { method: 'POST', body: JSON.stringify(form) }),
    onSuccess: () => {
      notify('Supplier registered');
      setOpen(false);
      qc.invalidateQueries({ queryKey: ['suppliers'] });
    },
    onError: (err: any) => notify(err.message, 'error'),
  });

  if (isLoading) return <LoadingState />;
  if (error) return <ErrorState message={(error as Error).message} onRetry={refetch} />;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-[#2A1F29]">Supplier Directory</h1>
          <p className="text-xs text-[#746773]">Raw material suppliers, lead times, and reliability ratings.</p>
        </div>
        <Button size="sm" onClick={() => setOpen(true)}>
          <Plus className="h-4 w-4" /> Add Supplier
        </Button>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {(data?.suppliers || []).map((s: any) => (
          <Card key={s._id} className="p-5">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="font-semibold text-[#2A1F29]">{s.name}</h3>
                <p className="text-xs text-[#746773]">{s.contactPerson} • {s.phone}</p>
              </div>
              <span className="rounded-full bg-[#F7EDF6] px-2.5 py-0.5 text-xs font-semibold text-[#8E2485]">
                Lead: {s.leadTimeDays} days
              </span>
            </div>
            <p className="mt-2 text-xs text-[#746773]">{s.address}</p>
          </Card>
        ))}
      </div>

      <Modal open={open} onClose={() => setOpen(false)} title="Add Supplier">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createMut.mutate();
          }}
          className="space-y-3"
        >
          <input required placeholder="Supplier Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="w-full rounded-lg border border-[#EAE1E8] px-3 py-2 text-sm" />
          <input required placeholder="Contact Person" value={form.contactPerson} onChange={(e) => setForm({ ...form, contactPerson: e.target.value })} className="w-full rounded-lg border border-[#EAE1E8] px-3 py-2 text-sm" />
          <input required placeholder="Phone" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="w-full rounded-lg border border-[#EAE1E8] px-3 py-2 text-sm" />
          <input required placeholder="Address" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} className="w-full rounded-lg border border-[#EAE1E8] px-3 py-2 text-sm" />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit">Save Supplier</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
