import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Sparkles, CheckCircle2, Lock, Unlock, RefreshCw, AlertTriangle } from 'lucide-react';
import { apiFetch } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { AllocationCandidate } from '../../types';
import { KPICard } from '../../components/common/KPICard';
import { Card, CardBody, CardHeader } from '../../components/ui/Card';
import { DataTable, Column } from '../../components/ui/DataTable';
import { StatusBadge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Modal';
import { LoadingState, ErrorState } from '../../components/common/StateViews';
import { formatDate, formatNumber } from '../../utils/format';
import { useLanguage } from '../../utils/i18n';

export const BulkOrderAllocationPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const initialOrderId = searchParams.get('orderId') || '';
  const { notify } = useToast();
  const { isTa } = useLanguage();
  const navigate = useNavigate();
  const qc = useQueryClient();

  const [selectedOrderId, setSelectedOrderId] = useState(initialOrderId);
  const [preview, setPreview] = useState<any>(null);
  const [rows, setRows] = useState<AllocationCandidate[]>([]);
  const [notes, setNotes] = useState('');

  const { data: ordersData, isLoading } = useQuery({
    queryKey: ['bulk-orders-alloc'],
    queryFn: () => apiFetch<{ orders: any[] }>('/orders?orderType=bulk'),
  });

  const bulkOrders = ordersData?.orders || [];
  const activeOrderId =
    selectedOrderId ||
    bulkOrders.find((o) => o.status === 'confirmed')?.['_id'] ||
    bulkOrders[0]?.['_id'] ||
    '';

  const previewMut = useMutation({
    mutationFn: (payload: { orderId: string; manualOverrides?: any[] }) =>
      apiFetch<any>('/allocation/preview', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onSuccess: (res) => {
      setPreview(res);
      setRows(res.allocations || []);
    },
    onError: (err: any) => notify(err.message, 'error'),
  });

  useEffect(() => {
    if (activeOrderId) {
      previewMut.mutate({ orderId: activeOrderId });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeOrderId]);

  const approveMut = useMutation({
    mutationFn: () =>
      apiFetch<any>('/allocation/approve', {
        method: 'POST',
        body: JSON.stringify({
          orderId: activeOrderId,
          notes,
          allocations: rows.map((r) => ({
            artisanId: r.artisanId,
            quantity: r.recommendedQuantity,
            isManualOverride: r.isManualOverride,
            overrideReason: r.isManualOverride ? 'Supervisor/Owner manual lock' : '',
          })),
        }),
      }),
    onSuccess: (res) => {
      notify(`Approved! Created ${res.batches.length} production batches.`);
      qc.invalidateQueries({ queryKey: ['bulk-orders-alloc'] });
      navigate(`/orders/${activeOrderId}`);
    },
    onError: (err: any) => notify(err.message, 'error'),
  });

  const handleManualChange = (artisanId: string, val: number) => {
    setRows((prev) =>
      prev.map((r) =>
        r.artisanId === artisanId
          ? {
              ...r,
              recommendedQuantity: Math.max(0, Math.min(r.availableCapacity, val)),
              isManualOverride: true,
              locked: true,
            }
          : r
      )
    );
  };

  const toggleLock = (artisanId: string) => {
    setRows((prev) =>
      prev.map((r) =>
        r.artisanId === artisanId
          ? { ...r, locked: !r.locked, isManualOverride: !r.locked }
          : r
      )
    );
  };

  const recalculate = () => {
    const manualOverrides = rows
      .filter((r) => r.locked)
      .map((r) => ({ artisanId: r.artisanId, quantity: r.recommendedQuantity, locked: true }));
    previewMut.mutate({ orderId: activeOrderId, manualOverrides });
  };

  if (isLoading) return <LoadingState message="Loading bulk orders..." />;

  const sumAllocated = rows.reduce((s, r) => s + r.recommendedQuantity, 0);
  const targetQty = preview?.totalOrderQuantity || 0;
  const qtyMatches = sumAllocated === targetQty && targetQty > 0;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Sparkles className="h-5 w-5 text-[#8E2485]" />
            <h1 className="text-xl font-bold text-[#2A1F29]">
              Rating-Based Bulk Order Allocation Engine
            </h1>
          </div>
          <p className="text-xs text-[#746773]">
            Deterministic weighted distribution: Weight = Artisan Rating × Available Capacity, respecting skill & capacity constraints.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <select
            value={activeOrderId}
            onChange={(e) => setSelectedOrderId(e.target.value)}
            className="rounded-lg border border-[#EAE1E8] bg-white px-3 py-2 text-xs font-medium"
          >
            {bulkOrders.map((o) => (
              <option key={o._id} value={o._id}>
                {o.orderNumber} — {formatNumber(o.quantity)} units ({o.status})
              </option>
            ))}
          </select>
          <Button
            size="sm"
            variant="outline"
            onClick={() => previewMut.mutate({ orderId: activeOrderId })}
          >
            <RefreshCw className="h-3.5 w-3.5" /> Generate Allocation
          </Button>
        </div>
      </div>

      {preview && (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <KPICard
              title="Total Order Quantity"
              value={formatNumber(preview.totalOrderQuantity)}
              subtitle={`${preview.productName}`}
            />
            <KPICard
              title="Eligible Artisans"
              value={preview.eligibleArtisanCount}
              subtitle={
                isTa
                  ? `${preview.excludedArtisans?.length || 0} பேர் திறன்/நிலையால் விலக்கப்பட்டது`
                  : `${preview.excludedArtisans?.length || 0} excluded by skill/status`
              }
            />
            <KPICard
              title="Average Artisan Rating"
              value={`${preview.averageArtisanRating}/100`}
              accent="success"
            />
            <KPICard
              title="Available Cluster Capacity"
              value={formatNumber(preview.totalAvailableCapacity)}
              subtitle={
                preview.capacitySufficient
                  ? 'Capacity sufficient'
                  : isTa
                    ? `பற்றாக்குறை: ${formatNumber(preview.capacityShortfall)}`
                    : `Shortfall: ${formatNumber(preview.capacityShortfall)}`
              }
              accent={preview.capacitySufficient ? 'primary' : 'danger'}
            />
          </div>

          {preview.warnings?.length > 0 && (
            <div className="rounded-xl border border-[#F2DFB6] bg-[#FDF6E9] p-4 text-xs text-[#A8721A] space-y-1">
              {preview.warnings.map((w: string, i: number) => (
                <p key={i} className="flex items-center gap-2 font-medium">
                  <AlertTriangle className="h-4 w-4 shrink-0" /> {w}
                </p>
              ))}
            </div>
          )}

          <Card>
            <CardHeader
              title="Allocation Review & Manual Adjustment"
              subtitle={`Algorithm: ${preview.algorithmVersion} • Required Skills: ${preview.requiredSkills.join(', ') || 'General'}`}
              action={
                <div className="flex items-center gap-2">
                  <Button size="sm" variant="outline" onClick={recalculate}>
                    Recalculate Unlocked
                  </Button>
                  <Button
                    size="sm"
                    disabled={!qtyMatches || !preview.capacitySufficient || approveMut.isPending}
                    onClick={() => approveMut.mutate()}
                  >
                    <CheckCircle2 className="h-4 w-4" /> Approve & Create Batches
                  </Button>
                </div>
              }
            />
            <CardBody className="overflow-x-auto p-0">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#EAE1E8] bg-[#FAF7F2] uppercase text-[#746773]">
                  <tr>
                    <th className="px-4 py-3">Artisan & Cluster</th>
                    <th className="px-4 py-3">Rating</th>
                    <th className="px-4 py-3">Available Cap</th>
                    <th className="px-4 py-3">Weight (R × C)</th>
                    <th className="px-4 py-3">Allocated Qty</th>
                    <th className="px-4 py-3">Share %</th>
                    <th className="px-4 py-3">Lock</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EAE1E8]">
                  {rows.map((r) => {
                    const pct = sumAllocated > 0 ? ((r.recommendedQuantity / sumAllocated) * 100).toFixed(1) : '0.0';
                    return (
                      <tr key={r.artisanId} className="hover:bg-[#FDFBF7]">
                        <td className="px-4 py-3">
                          <p className="font-semibold text-[#2A1F29]">
                            {r.name}{' '}
                            {r.isProvisional && (
                              <span className="ml-1 rounded bg-[#FDF6E9] px-1.5 py-0.5 text-[10px] text-[#A8721A]">
                                Provisional
                              </span>
                            )}
                          </p>
                          <p className="text-[11px] text-[#746773]">
                            {r.artisanCode} • {r.clusterName}
                          </p>
                        </td>
                        <td className="px-4 py-3 font-bold text-[#8E2485]">{r.rating}/100</td>
                        <td className="px-4 py-3">{formatNumber(r.availableCapacity)}</td>
                        <td className="px-4 py-3 text-[#746773]">{formatNumber(r.allocationWeight)}</td>
                        <td className="px-4 py-3">
                          <input
                            type="number"
                            min={0}
                            max={r.availableCapacity}
                            value={r.recommendedQuantity}
                            onChange={(e) =>
                              handleManualChange(r.artisanId, Number(e.target.value))
                            }
                            className="w-28 rounded border border-[#EAE1E8] px-2.5 py-1.5 text-sm font-semibold text-[#2A1F29]"
                          />
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2">
                            <span className="w-10 font-medium">{pct}%</span>
                            <div className="h-1.5 w-20 rounded-full bg-[#EAE1E8]">
                              <div
                                className="h-1.5 rounded-full bg-[#8E2485]"
                                style={{ width: `${Math.min(100, Number(pct))}%` }}
                              />
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <button
                            type="button"
                            onClick={() => toggleLock(r.artisanId)}
                            className={`rounded p-1.5 border ${
                              r.locked
                                ? 'border-[#8E2485] bg-[#F7EDF6] text-[#8E2485]'
                                : 'border-[#EAE1E8] text-[#746773]'
                            }`}
                            title={r.locked ? 'Locked manual adjustment' : 'Auto-calculated'}
                          >
                            {r.locked ? <Lock className="h-3.5 w-3.5" /> : <Unlock className="h-3.5 w-3.5" />}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#EAE1E8] bg-[#FAF7F2] px-4 py-3 text-xs">
                <div>
                  Total Allocated:{' '}
                  <strong className={qtyMatches ? 'text-[#249A57]' : 'text-[#C94D4D]'}>
                    {formatNumber(sumAllocated)} / {formatNumber(targetQty)} units
                  </strong>
                  {!qtyMatches && ' (Click "Recalculate Unlocked" to rebalance to order total)'}
                </div>
                <input
                  placeholder="Allocation approval notes..."
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full max-w-xs rounded border border-[#EAE1E8] bg-white px-3 py-1.5 text-xs"
                />
              </div>
            </CardBody>
          </Card>

          {preview.excludedArtisans?.length > 0 && (
            <Card>
              <CardHeader title="Excluded Artisans (Skill / Capacity / Status Guardrails)" />
              <CardBody className="flex flex-wrap gap-2">
                {preview.excludedArtisans.map((ex: any) => (
                  <div
                    key={ex.artisanId}
                    className="rounded-lg border border-[#EAE1E8] bg-[#FAF7F2] px-3 py-2 text-xs"
                  >
                    <span className="font-semibold text-[#2A1F29]">{ex.name}:</span>{' '}
                    <span className="text-[#746773]">{ex.reason}</span>
                  </div>
                ))}
              </CardBody>
            </Card>
          )}
        </>
      )}
    </div>
  );
};

export const ProductionOverviewPage: React.FC<{ section?: string }> = () => {
  const { user } = useAuth();
  const { notify } = useToast();
  const { t, isTa } = useLanguage();
  const qc = useQueryClient();
  const canManageMaterials = Boolean(
    user && ['owner', 'supervisor', 'super_admin'].includes(user.role)
  );
  const [verifyBatch, setVerifyBatch] = useState<any>(null);
  const [verifiedQty, setVerifiedQty] = useState(0);
  const [delayReason, setDelayReason] = useState('none');
  const [consumeBatch, setConsumeBatch] = useState<any>(null);
  const [consumeMatId, setConsumeMatId] = useState('');
  const [consumeQty, setConsumeQty] = useState(10);
  const [statusTab, setStatusTab] = useState('all');

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['production-overview'],
    queryFn: () => apiFetch<any>('/production/overview'),
  });
  const { data: matData } = useQuery({
    queryKey: ['materials-prod'],
    queryFn: () => apiFetch<{ materials: any[] }>('/inventory/materials'),
    enabled: canManageMaterials,
  });

  const verifyMut = useMutation({
    mutationFn: () =>
      apiFetch(`/production/batches/${verifyBatch._id}/verify`, {
        method: 'POST',
        body: JSON.stringify({ verifiedQuantity: Number(verifiedQty), delayReason }),
      }),
    onSuccess: () => {
      notify('Batch production verified by supervisor');
      setVerifyBatch(null);
      qc.invalidateQueries({ queryKey: ['production-overview'] });
    },
    onError: (err: any) => notify(err.message, 'error'),
  });

  const consumeMut = useMutation({
    mutationFn: () =>
      apiFetch(`/production/batches/${consumeBatch._id}/consume-material`, {
        method: 'POST',
        body: JSON.stringify({
          rawMaterialId: consumeMatId || matData?.materials?.[0]?._id,
          quantity: Number(consumeQty),
        }),
      }),
    onSuccess: () => {
      notify('Material consumption recorded');
      setConsumeBatch(null);
      qc.invalidateQueries({ queryKey: ['production-overview'] });
    },
    onError: (err: any) => notify(err.message, 'error'),
  });

  if (isLoading) return <LoadingState />;
  if (error) return <ErrorState message={(error as Error).message} onRetry={refetch} />;

  const { summary, batches } = data;
  const filteredBatches =
    statusTab === 'all' ? batches : batches.filter((b: any) => b.status === statusTab);

  const batchColumns: Column<any>[] = [
    {
      key: 'batchNumber',
      header: 'Batch',
      className: 'whitespace-nowrap',
      render: (b) => <span className="font-semibold text-[#8E2485] whitespace-nowrap">{b.batchNumber}</span>,
    },
    {
      key: 'order',
      header: 'Order & Product',
      render: (b) => (
        <div className="max-w-[130px]">
          <p className="font-medium text-[#2A1F29]">{b.orderId?.orderNumber}</p>
          <p className="truncate text-[11px] text-[#746773]" title={b.productId?.name}>{b.productId?.name}</p>
        </div>
      ),
    },
    {
      key: 'artisan',
      header: 'Artisan',
      render: (b) => (
        <div className="max-w-[110px]">
          <p className="truncate font-medium text-[#2A1F29]" title={b.artisanId?.name}>
            {b.artisanId?.name}
          </p>
          <p className="truncate text-[11px] text-[#746773]" title={b.artisanId?.clusterName}>
            {b.artisanId?.clusterName || 'Cluster'}
          </p>
        </div>
      ),
    },
    {
      key: 'progress',
      header: 'Progress & Verified',
      render: (b) => {
        const pct =
          b.allocatedQuantity > 0
            ? Math.min(100, Math.round((b.completedQuantity / b.allocatedQuantity) * 100))
            : 0;
        return (
          <div className="min-w-[105px] max-w-[120px]">
            <div className="flex items-center justify-between gap-2 text-xs tabular-nums whitespace-nowrap">
              <span className="font-medium text-[#2A1F29]">
                {formatNumber(b.completedQuantity)}/{formatNumber(b.allocatedQuantity)}
              </span>
              <span className="text-[11px] text-[#746773]">{pct}%</span>
            </div>
            <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-[#EFE8EE]">
              <div
                className="h-full rounded-full bg-[#8E2485] transition-all"
                style={{ width: `${pct}%` }}
              />
            </div>
            <span className="mt-1 block text-[10px] text-[#746773] tabular-nums">
              Verified: <strong className="text-[#2A1F29]">{formatNumber(b.verifiedQuantity)}</strong>
            </span>
          </div>
        );
      },
    },
    {
      key: 'due',
      header: 'Due Date',
      className: 'tabular-nums whitespace-nowrap',
      render: (b) => <span className="text-xs text-[#746773] whitespace-nowrap">{formatDate(b.expectedCompletionDate)}</span>,
    },
    {
      key: 'status',
      header: 'Status',
      render: (b) => <StatusBadge status={b.status} />,
    },
    {
      key: 'actions',
      header: 'Actions',
      className: 'text-right whitespace-nowrap',
      render: (b) => (
        <div className="flex items-center justify-end gap-1.5 whitespace-nowrap">
          {canManageMaterials && (
            <Button
              size="sm"
              variant="outline"
              title="Log Material Consumption"
              onClick={() => {
                setConsumeBatch(b);
                setConsumeMatId(matData?.materials?.[0]?._id || '');
              }}
            >
              Material
            </Button>
          )}
          {!['completed', 'quality_checked'].includes(b.status) && (
            <Button
              size="sm"
              title="Verify Completed Work"
              onClick={() => {
                setVerifyBatch(b);
                setVerifiedQty(b.completedQuantity || b.allocatedQuantity);
                setDelayReason(b.delayReason || 'none');
              }}
            >
              Verify
            </Button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-serif-brand text-2xl font-semibold tracking-[-0.01em] text-[#2A1F29]">
            {t('Production & Batch Tracking', 'உற்பத்தி & தொகுதி கண்காணிப்பு')}
          </h1>
          <p className="mt-0.5 text-xs text-[#746773]">
            {t(
              'Monitor active batch progress, supervisor verifications, delays, and material consumption.',
              'செயலில் உள்ள தொகுதி முன்னேற்றம், சரிபார்ப்புகள், தாமதங்கள் & மூலப்பொருள் பயன்பாட்டைக் கண்காணிக்கவும்.'
            )}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <KPICard title="Active Jobs" value={summary.activeJobs} />
        <KPICard title="Completed Jobs" value={summary.completedJobs} accent="success" />
        <KPICard title="Delayed Jobs" value={summary.delayedJobs} accent={summary.delayedJobs > 0 ? 'danger' : 'primary'} />
        <KPICard
          title="Cluster Capacity"
          value={`${formatNumber(summary.availableCapacity)} ${isTa ? 'கிடைக்கும்' : 'avail'}`}
          subtitle={
            isTa
              ? `${formatNumber(summary.committedCapacity)} / ${formatNumber(summary.totalCapacity)} ஒதுக்கீடு`
              : `${formatNumber(summary.committedCapacity)} / ${formatNumber(summary.totalCapacity)} committed`
          }
        />
      </div>

      <Card>
        <CardHeader
          title={`Production Batches (${filteredBatches.length})`}
          subtitle="Track execution status and record supervisor verifications"
          action={
            <div className="flex flex-wrap gap-1 rounded-md border border-[#E6DCE4] bg-[#FAF7F2] p-0.5">
              {[
                { key: 'all', label: 'All' },
                { key: 'pending', label: 'Pending' },
                { key: 'in_progress', label: 'In Progress' },
                { key: 'pending_verification', label: 'Awaiting Verify' },
                { key: 'verified', label: 'Verified' },
                { key: 'completed', label: 'Completed' },
              ].map((t) => (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => setStatusTab(t.key)}
                  className={`rounded px-2.5 py-1 text-[11px] font-medium transition-colors ${
                    statusTab === t.key
                      ? 'bg-white text-[#8E2485] shadow-sm'
                      : 'text-[#746773] hover:text-[#2A1F29]'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          }
        />
        <CardBody>
          <DataTable
            data={filteredBatches}
            columns={batchColumns}
            searchPlaceholder="Search batch #, order, product, or artisan..."
            searchFilter={(b, q) =>
              b.batchNumber.toLowerCase().includes(q) ||
              (b.orderId?.orderNumber || '').toLowerCase().includes(q) ||
              (b.productId?.name || '').toLowerCase().includes(q) ||
              (b.artisanId?.name || '').toLowerCase().includes(q)
            }
            emptyMessage="No production batches match this filter."
          />
        </CardBody>
      </Card>

      <Modal
        open={Boolean(verifyBatch)}
        onClose={() => setVerifyBatch(null)}
        title={`Verify Batch ${verifyBatch?.batchNumber || ''}`}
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
              Verified Quantity (Max {verifyBatch?.allocatedQuantity})
            </label>
            <input
              type="number"
              min={0}
              max={verifyBatch?.allocatedQuantity}
              value={verifiedQty}
              onChange={(e) => setVerifiedQty(Number(e.target.value))}
              className="mt-1 w-full rounded-lg border border-[#EAE1E8] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="text-xs font-medium">Delay Attribution (if delayed)</label>
            <select
              value={delayReason}
              onChange={(e) => setDelayReason(e.target.value)}
              className="mt-1 w-full rounded-lg border border-[#EAE1E8] px-3 py-2 text-sm"
            >
              <option value="none">On Time / No Delay</option>
              <option value="material_shortage">Material Shortage (Excluded from Artisan Penalty)</option>
              <option value="customer_change">Customer Spec Change (Excluded from Artisan Penalty)</option>
              <option value="artisan_delay">Artisan Delay</option>
              <option value="equipment">Equipment Issue</option>
            </select>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setVerifyBatch(null)}>Cancel</Button>
            <Button type="submit">Confirm Verification</Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(consumeBatch)}
        onClose={() => setConsumeBatch(null)}
        title={`Record Material Consumption — ${consumeBatch?.batchNumber || ''}`}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            consumeMut.mutate();
          }}
          className="space-y-3"
        >
          <div>
            <label className="text-xs font-medium">Raw Material</label>
            <select
              value={consumeMatId}
              onChange={(e) => setConsumeMatId(e.target.value)}
              className="mt-1 w-full rounded-lg border border-[#EAE1E8] px-3 py-2 text-sm"
            >
              {(matData?.materials || []).map((m) => (
                <option key={m._id} value={m._id}>
                  {m.name} (Reserved: {m.reservedQuantity} {m.unit}, Avail: {m.availableQuantity})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="text-xs font-medium">Quantity Consumed</label>
            <input
              type="number"
              min={0.1}
              step="0.1"
              value={consumeQty}
              onChange={(e) => setConsumeQty(Number(e.target.value))}
              className="mt-1 w-full rounded-lg border border-[#EAE1E8] px-3 py-2 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setConsumeBatch(null)}>Cancel</Button>
            <Button type="submit">Record Consumption</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
