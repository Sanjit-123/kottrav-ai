import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Truck } from 'lucide-react';
import { apiFetch } from '../../services/api';
import { useToast } from '../../context/ToastContext';
import { Card, CardBody, CardHeader } from '../../components/ui/Card';
import { StatusBadge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Modal';
import { LoadingState, ErrorState } from '../../components/common/StateViews';
import { formatDate, formatNumber } from '../../utils/format';

export const LogisticsPage: React.FC = () => {
  const { notify } = useToast();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [orderId, setOrderId] = useState('');
  const [quantity, setQuantity] = useState(100);
  const [transporterName, setTransporterName] = useState('Southern Eco Logistics');
  const [deliveryLocation, setDeliveryLocation] = useState('');

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['shipments'],
    queryFn: () => apiFetch<{ shipments: any[] }>('/logistics/shipments'),
  });
  const { data: ordData } = useQuery({
    queryKey: ['orders-log'],
    queryFn: () => apiFetch<{ orders: any[] }>('/orders'),
  });

  const dispatchableOrders = (ordData?.orders || []).filter(
    (o: any) => o.approvedQuantity > o.dispatchedQuantity
  );
  const activeOrder =
    dispatchableOrders.find((o: any) => o._id === orderId) || dispatchableOrders[0];

  const createMut = useMutation({
    mutationFn: () =>
      apiFetch('/logistics/shipments', {
        method: 'POST',
        body: JSON.stringify({
          orderId: activeOrder?._id,
          quantity: Number(quantity),
          deliveryLocation: deliveryLocation || activeOrder?.deliveryLocation || 'Customer Hub',
          transporterName,
          dispatchDate: new Date().toISOString(),
          expectedDeliveryDate: new Date(Date.now() + 3 * 86400000).toISOString(),
        }),
      }),
    onSuccess: () => {
      notify('Shipment dispatched');
      setOpen(false);
      qc.invalidateQueries({ queryKey: ['shipments'] });
      qc.invalidateQueries({ queryKey: ['orders-log'] });
    },
    onError: (err: any) => notify(err.message, 'error'),
  });

  const deliverMut = useMutation({
    mutationFn: (id: string) =>
      apiFetch(`/logistics/shipments/${id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({
          status: 'delivered',
          proofOfDelivery: 'POD-Signed-Electronic',
        }),
      }),
    onSuccess: () => {
      notify('Delivery confirmed & Proof of Delivery recorded');
      qc.invalidateQueries({ queryKey: ['shipments'] });
    },
    onError: (err: any) => notify(err.message, 'error'),
  });

  if (isLoading) return <LoadingState />;
  if (error) return <ErrorState message={(error as Error).message} onRetry={refetch} />;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#2A1F29]">Logistics & Partial Deliveries</h1>
          <p className="text-xs text-[#746773]">
            Dispatch scheduling and multi-shipment tracking. Dispatched quantity is strictly capped by quality-approved units.
          </p>
        </div>
        <Button
          size="sm"
          disabled={dispatchableOrders.length === 0}
          onClick={() => {
            if (activeOrder) {
              setQuantity(activeOrder.approvedQuantity - activeOrder.dispatchedQuantity);
              setDeliveryLocation(activeOrder.deliveryLocation);
            }
            setOpen(true);
          }}
        >
          <Plus className="h-4 w-4" /> Schedule Shipment
        </Button>
      </div>

      <Card>
        <CardHeader title="Active & Delivered Shipments" />
        <CardBody className="overflow-x-auto p-0">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#EAE1E8] bg-[#FAF7F2] uppercase text-[#746773]">
              <tr>
                <th className="px-4 py-3">Shipment #</th>
                <th className="px-4 py-3">Order & Customer</th>
                <th className="px-4 py-3">Qty</th>
                <th className="px-4 py-3">Transporter & Tracking</th>
                <th className="px-4 py-3">Location</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EAE1E8]">
              {(data?.shipments || []).map((s: any) => (
                <tr key={s._id}>
                  <td className="px-4 py-3 font-semibold text-[#8E2485]">
                    <span className="inline-flex items-center gap-1.5">
                      <Truck className="h-3.5 w-3.5" /> {s.shipmentNumber}
                    </span>
                    <span className="block text-[10px] text-[#746773]">{formatDate(s.dispatchDate)}</span>
                  </td>
                  <td className="px-4 py-3">
                    {s.orderId?.orderNumber} • {s.orderId?.customerId?.name}
                  </td>
                  <td className="px-4 py-3 font-semibold">{formatNumber(s.quantity)}</td>
                  <td className="px-4 py-3">
                    {s.transporterName}
                    <span className="block text-[10px] text-[#746773]">{s.trackingNumber}</span>
                  </td>
                  <td className="px-4 py-3 text-[#746773]">{s.deliveryLocation}</td>
                  <td className="px-4 py-3"><StatusBadge status={s.status} /></td>
                  <td className="px-4 py-3 text-right">
                    {s.status !== 'delivered' ? (
                      <Button size="sm" onClick={() => deliverMut.mutate(s._id)}>
                        Confirm Delivery
                      </Button>
                    ) : (
                      <span className="text-[11px] text-[#249A57]">{s.proofOfDelivery || 'Delivered'}</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardBody>
      </Card>

      <Modal open={open} onClose={() => setOpen(false)} title="Create Partial / Full Shipment">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createMut.mutate();
          }}
          className="space-y-3"
        >
          <div>
            <label className="text-xs font-medium">Order (with Approved Dispatchable Units)</label>
            <select
              value={activeOrder?._id || ''}
              onChange={(e) => setOrderId(e.target.value)}
              className="mt-1 w-full rounded-lg border border-[#EAE1E8] px-3 py-2 text-sm"
            >
              {dispatchableOrders.map((o: any) => (
                <option key={o._id} value={o._id}>
                  {o.orderNumber} — Approved {o.approvedQuantity}, Dispatched {o.dispatchedQuantity}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="text-xs font-medium">
              Shipment Quantity (Max {activeOrder ? activeOrder.approvedQuantity - activeOrder.dispatchedQuantity : 0})
            </label>
            <input
              type="number"
              min={1}
              value={quantity}
              onChange={(e) => setQuantity(Number(e.target.value))}
              className="mt-1 w-full rounded-lg border border-[#EAE1E8] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="text-xs font-medium">Transporter Name</label>
            <input
              required
              value={transporterName}
              onChange={(e) => setTransporterName(e.target.value)}
              className="mt-1 w-full rounded-lg border border-[#EAE1E8] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="text-xs font-medium">Delivery Location</label>
            <input
              required
              value={deliveryLocation}
              onChange={(e) => setDeliveryLocation(e.target.value)}
              className="mt-1 w-full rounded-lg border border-[#EAE1E8] px-3 py-2 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit">Dispatch Shipment</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
