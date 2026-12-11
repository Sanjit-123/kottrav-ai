import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import { CheckCircle2, Sparkles, AlertTriangle, Truck } from 'lucide-react';
import { apiFetch } from '../../services/api';
import { useToast } from '../../context/ToastContext';
import { Breadcrumbs } from '../../components/common/Breadcrumbs';
import { Card, CardBody, CardHeader } from '../../components/ui/Card';
import { StatusBadge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Modal';
import { LoadingState, ErrorState } from '../../components/common/StateViews';
import { formatCurrency, formatDate, formatNumber } from '../../utils/format';

const TIMELINE_STEPS = [
  { key: 'confirmed', label: 'Confirmed & Reserved' },
  { key: 'in_production', label: 'Allocated & Production' },
  { key: 'quality_check', label: 'Quality Inspection' },
  { key: 'ready_for_dispatch', label: 'Ready for Dispatch' },
  { key: 'partially_delivered', label: 'In Delivery' },
  { key: 'completed', label: 'Completed' },
];

export const OrderDetailPage: React.FC = () => {
  const { id } = useParams();
  const { notify } = useToast();
  const qc = useQueryClient();
  const [shortageModal, setShortageModal] = useState(false);
  const [shortageNote, setShortageNote] = useState('Approved partial procurement arrival schedule');
  const [assignModal, setAssignModal] = useState(false);
  const [selectedArtisanId, setSelectedArtisanId] = useState('');

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['order-detail', id],
    queryFn: () => apiFetch<any>(`/orders/${id}`),
  });

  const { data: artData } = useQuery({
    queryKey: ['artisans-for-assign'],
    queryFn: () => apiFetch<{ artisans: any[] }>('/artisans'),
  });

  const confirmMut = useMutation({
    mutationFn: () => apiFetch(`/orders/${id}/confirm`, { method: 'POST' }),
    onSuccess: (res: any) => {
      notify(
        res.order.materialReservationStatus === 'shortage'
          ? 'Confirmed with material shortage alert'
          : 'Order confirmed & raw materials reserved'
      );
      qc.invalidateQueries({ queryKey: ['order-detail', id] });
    },
    onError: (err: any) => notify(err.message, 'error'),
  });

  const approveShortageMut = useMutation({
    mutationFn: () =>
      apiFetch(`/orders/${id}/approve-shortage`, {
        method: 'POST',
        body: JSON.stringify({ note: shortageNote }),
      }),
    onSuccess: () => {
      notify('Shortage resolution approved');
      setShortageModal(false);
      qc.invalidateQueries({ queryKey: ['order-detail', id] });
    },
    onError: (err: any) => notify(err.message, 'error'),
  });

  const createBatchMut = useMutation({
    mutationFn: (payload: any) =>
      apiFetch('/production/batches', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      notify('Production batch assigned to artisan');
      setAssignModal(false);
      qc.invalidateQueries({ queryKey: ['order-detail', id] });
    },
    onError: (err: any) => notify(err.message, 'error'),
  });

  if (isLoading) return <LoadingState message="Loading order details..." />;
  if (error) return <ErrorState message={(error as Error).message} onRetry={refetch} />;

  const { order, batches, inspections, shipments, payments } = data;
  const pendingQty = Math.max(0, order.quantity - order.producedQuantity);
  const completionPct =
    order.quantity > 0 ? Math.round((order.producedQuantity / order.quantity) * 100) : 0;

  const statusOrder = TIMELINE_STEPS.map((s) => s.key);
  const currentIdx = statusOrder.indexOf(order.status);

  return (
    <div className="space-y-5">
      <Breadcrumbs
        items={[
          { label: 'Orders', to: '/orders' },
          { label: order.orderNumber },
        ]}
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-xl font-bold text-[#2A1F29]">{order.orderNumber}</h1>
            <StatusBadge status={order.status} />
            <StatusBadge status={order.materialReservationStatus} />
            {order.source === 'kottravai_storefront' && (
              <span className="rounded-full border border-[#E5CFE3] bg-[#F7EDF6] px-2.5 py-0.5 text-[11px] font-semibold text-[#8E2485]">
                Kottravai Storefront{order.externalOrderRef ? ` • ${order.externalOrderRef}` : ''}
              </span>
            )}
          </div>
          <p className="mt-0.5 text-xs text-[#746773]">
            {order.customerId?.name} • {order.productId?.name} • Deadline:{' '}
            {formatDate(order.deliveryDeadline)}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {(order.status === 'draft' || order.status === 'awaiting_materials') && (
            <Button size="sm" onClick={() => confirmMut.mutate()} disabled={confirmMut.isPending}>
              {order.status === 'draft' ? 'Confirm & Reserve Materials' : 'Re-Check Materials'}
            </Button>
          )}
          {order.materialReservationStatus === 'shortage' && (
            <Button size="sm" variant="secondary" onClick={() => setShortageModal(true)}>
              Approve Shortage Resolution
            </Button>
          )}
          {order.orderType === 'bulk' &&
            (order.status === 'confirmed' || order.status === 'in_production') &&
            batches.length === 0 && (
              <Link to={`/production/allocation?orderId=${order._id}`}>
                <Button size="sm">
                  <Sparkles className="h-4 w-4" /> Run Rating-Based Allocation
                </Button>
              </Link>
            )}
          {order.orderType === 'individual' &&
            order.status === 'confirmed' &&
            batches.length === 0 && (
              <Button size="sm" onClick={() => setAssignModal(true)}>
                Assign Production Batch
              </Button>
            )}
        </div>
      </div>

      {/* Visual Production Timeline */}
      <Card>
        <CardHeader title="Visual Manufacturing Timeline" />
        <CardBody>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-6">
            {TIMELINE_STEPS.map((step, idx) => {
              const reached = currentIdx >= idx;
              return (
                <div
                  key={step.key}
                  className={`rounded-lg border p-3 text-center ${
                    reached
                      ? 'border-[#8E2485] bg-[#F7EDF6] text-[#8E2485]'
                      : 'border-[#EAE1E8] bg-[#FAF7F2] text-[#746773]'
                  }`}
                >
                  <CheckCircle2
                    className={`mx-auto h-4 w-4 ${reached ? 'text-[#8E2485]' : 'text-[#C5CBC0]'}`}
                  />
                  <p className="mt-1.5 text-[11px] font-semibold">{step.label}</p>
                </div>
              );
            })}
          </div>
        </CardBody>
      </Card>

      {/* Quantity & Financial Metrics */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-5">
        <Card className="p-4">
          <p className="text-xs text-[#746773]">Total Ordered</p>
          <p className="mt-1 text-xl font-bold">{formatNumber(order.quantity)}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-[#746773]">Produced ({completionPct}%)</p>
          <p className="mt-1 text-xl font-bold text-[#8E2485]">{formatNumber(order.producedQuantity)}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-[#746773]">QA Approved</p>
          <p className="mt-1 text-xl font-bold text-[#249A57]">{formatNumber(order.approvedQuantity)}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-[#746773]">QA Rejected</p>
          <p className="mt-1 text-xl font-bold text-[#C94D4D]">{formatNumber(order.rejectedQuantity)}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-[#746773]">Pending / Dispatched</p>
          <p className="mt-1 text-xl font-bold">
            {formatNumber(pendingQty)} / {formatNumber(order.dispatchedQuantity)}
          </p>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Inventory Requirements */}
        <Card>
          <CardHeader title="Material Reservation & Requirements" />
          <CardBody className="space-y-2.5">
            {order.materialRequirements?.length === 0 ? (
              <p className="text-xs text-[#746773]">No Bill of Materials linked to this product.</p>
            ) : (
              order.materialRequirements.map((req: any, idx: number) => (
                <div
                  key={idx}
                  className="flex items-center justify-between rounded-lg border border-[#EAE1E8] p-3 text-xs"
                >
                  <div>
                    <p className="font-semibold text-[#2A1F29]">{req.materialName}</p>
                    <p className="text-[#746773]">
                      Required: {req.requiredQuantity} {req.unit} • Reserved: {req.reservedQuantity}{' '}
                      {req.unit}
                    </p>
                  </div>
                  {req.shortageQuantity > 0 ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#FBEDED] px-2.5 py-0.5 font-semibold text-[#C94D4D]">
                      <AlertTriangle className="h-3 w-3" /> Short {req.shortageQuantity}
                    </span>
                  ) : (
                    <StatusBadge status="reserved" />
                  )}
                </div>
              ))
            )}
          </CardBody>
        </Card>

        {/* Enterprise Customer & Financial Info */}
        <Card>
          <CardHeader title="Customer, Terms & Payment Status" />
          <CardBody className="space-y-2 text-xs">
            <div className="flex justify-between">
              <span className="text-[#746773]">Customer</span>
              <span className="font-medium">{order.customerId?.name}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#746773]">Delivery Location</span>
              <span className="font-medium">{order.deliveryLocation}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#746773]">Order Value</span>
              <span className="font-semibold text-[#2A1F29]">{formatCurrency(order.totalAmount)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#746773]">Paid Amount</span>
              <span className="font-semibold text-[#249A57]">{formatCurrency(order.paidAmount)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#746773]">Payment Terms</span>
              <span>{order.paymentTerms}</span>
            </div>
            {order.specifications && (
              <div className="rounded bg-[#FAF7F2] p-2.5 text-[#2A1F29]">
                <strong>Specs:</strong> {order.specifications}
              </div>
            )}
          </CardBody>
        </Card>
      </div>

      {/* Production Batches */}
      <Card>
        <CardHeader title={`Production Batches (${batches.length})`} />
        <CardBody className="overflow-x-auto p-0">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#EAE1E8] bg-[#FAF7F2] uppercase text-[#746773]">
              <tr>
                <th className="px-4 py-2.5">Batch</th>
                <th className="px-4 py-2.5">Artisan</th>
                <th className="px-4 py-2.5">Allocated</th>
                <th className="px-4 py-2.5">Completed / Verified</th>
                <th className="px-4 py-2.5">Approved / Rejected</th>
                <th className="px-4 py-2.5">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EAE1E8]">
              {batches.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-6 text-center text-[#746773]">
                    No production batches created yet.
                  </td>
                </tr>
              ) : (
                batches.map((b: any) => (
                  <tr key={b._id}>
                    <td className="px-4 py-2.5 font-semibold text-[#8E2485]">{b.batchNumber}</td>
                    <td className="px-4 py-2.5">
                      {b.artisanId?.name} ({b.artisanId?.currentRating}/100)
                    </td>
                    <td className="px-4 py-2.5">{formatNumber(b.allocatedQuantity)}</td>
                    <td className="px-4 py-2.5">
                      {formatNumber(b.completedQuantity)} / {formatNumber(b.verifiedQuantity)}
                    </td>
                    <td className="px-4 py-2.5">
                      <span className="text-[#249A57]">{b.approvedQuantity}</span> /{' '}
                      <span className="text-[#C94D4D]">{b.rejectedQuantity}</span>
                    </td>
                    <td className="px-4 py-2.5">
                      <StatusBadge status={b.status} />
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </CardBody>
      </Card>

      {/* Shipments & Quality Inspections */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title={`Quality Inspections (${inspections.length})`} />
          <CardBody className="space-y-2 text-xs">
            {inspections.length === 0 ? (
              <p className="text-[#746773]">No inspections recorded yet.</p>
            ) : (
              inspections.map((i: any) => (
                <div key={i._id} className="flex items-center justify-between rounded border border-[#EAE1E8] p-2.5">
                  <div>
                    <p className="font-semibold">{i.inspectionNumber}</p>
                    <p className="text-[#746773]">
                      Approved {i.approvedQuantity} / {i.inspectedQuantity} ({i.acceptanceRate}%)
                    </p>
                  </div>
                  <StatusBadge status={i.finalDecision} />
                </div>
              ))
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title={`Shipments (${shipments.length})`}
            action={
              <Link to="/logistics/shipments" className="text-xs font-medium text-[#8E2485] hover:underline">
                Manage Dispatch
              </Link>
            }
          />
          <CardBody className="space-y-2 text-xs">
            {shipments.length === 0 ? (
              <p className="text-[#746773]">No shipments dispatched yet.</p>
            ) : (
              shipments.map((s: any) => (
                <div key={s._id} className="flex items-center justify-between rounded border border-[#EAE1E8] p-2.5">
                  <div className="flex items-center gap-2">
                    <Truck className="h-4 w-4 text-[#8E2485]" />
                    <div>
                      <p className="font-semibold">{s.shipmentNumber} ({s.quantity} units)</p>
                      <p className="text-[#746773]">{s.transporterName} • {s.trackingNumber}</p>
                    </div>
                  </div>
                  <StatusBadge status={s.status} />
                </div>
              ))
            )}
          </CardBody>
        </Card>
      </div>

      {/* Shortage Override Modal */}
      <Modal
        open={shortageModal}
        onClose={() => setShortageModal(false)}
        title="Approve Material Shortage Resolution"
      >
        <div className="space-y-3">
          <p className="text-xs text-[#746773]">
            Approving shortage resolution creates an audit record and allows production planning to proceed while procurement is in transit.
          </p>
          <textarea
            rows={3}
            value={shortageNote}
            onChange={(e) => setShortageNote(e.target.value)}
            className="w-full rounded-lg border border-[#EAE1E8] p-2.5 text-sm"
          />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setShortageModal(false)}>Cancel</Button>
            <Button onClick={() => approveShortageMut.mutate()}>Approve & Unlock Production</Button>
          </div>
        </div>
      </Modal>

      {/* Individual Batch Assignment Modal */}
      <Modal
        open={assignModal}
        onClose={() => setAssignModal(false)}
        title="Assign Individual Order to Artisan"
      >
        <div className="space-y-3">
          <label className="text-xs font-medium">Select Eligible Artisan</label>
          <select
            value={selectedArtisanId || artData?.artisans?.[0]?._id || ''}
            onChange={(e) => setSelectedArtisanId(e.target.value)}
            className="w-full rounded-lg border border-[#EAE1E8] px-3 py-2 text-sm"
          >
            {(artData?.artisans || []).map((a) => (
              <option key={a._id} value={a._id}>
                {a.name} — Rating {a.currentRating}/100 (Avail Cap: {a.availableCapacity})
              </option>
            ))}
          </select>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setAssignModal(false)}>Cancel</Button>
            <Button
              onClick={() =>
                createBatchMut.mutate({
                  orderId: order._id,
                  artisanId: selectedArtisanId || artData?.artisans?.[0]?._id,
                  allocatedQuantity: order.quantity,
                  expectedCompletionDate: order.deliveryDeadline,
                })
              }
            >
              Create Batch & Notify Artisan
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
};
