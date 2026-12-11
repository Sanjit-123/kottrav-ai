import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Upload, CheckCircle2, Sparkles } from 'lucide-react';
import { API_BASE, apiFetch, getStoredToken } from '../../services/api';
import { analyzeInspectionPhoto, CvPreScreenResult } from '../../utils/cvInspector';
import { useToast } from '../../context/ToastContext';
import { KPICard } from '../../components/common/KPICard';
import { Card, CardBody, CardHeader } from '../../components/ui/Card';
import { StatusBadge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Modal';
import { LoadingState, ErrorState } from '../../components/common/StateViews';
import { formatDate, formatNumber } from '../../utils/format';
import { useLanguage } from '../../utils/i18n';

export const QualityControlPage: React.FC = () => {
  const { notify } = useToast();
  const { t } = useLanguage();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [batchId, setBatchId] = useState('');
  const [inspectedQuantity, setInspectedQuantity] = useState(100);
  const [approvedQuantity, setApprovedQuantity] = useState(96);
  const [rejectedQuantity, setRejectedQuantity] = useState(4);
  const [defectCategory, setDefectCategory] = useState('None');
  const [defectSeverity, setDefectSeverity] = useState<'none' | 'minor' | 'major' | 'critical'>('none');
  const [finalDecision, setFinalDecision] = useState<'approved' | 'partial_rework' | 'rejected'>('approved');
  const [feedbackScore, setFeedbackScore] = useState(92);
  const [photos, setPhotos] = useState<string[]>([]);
  const [cvResult, setCvResult] = useState<CvPreScreenResult | null>(null);
  const [cvScanning, setCvScanning] = useState(false);
  const [notes, setNotes] = useState('');

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['quality'],
    queryFn: () => apiFetch<any>('/quality'),
  });
  const { data: prodData } = useQuery({
    queryKey: ['batches-qa'],
    queryFn: () => apiFetch<any>('/production/overview'),
  });

  const batches = (prodData?.batches || []).filter((b: any) => b.status !== 'completed');
  const activeBatchId = batchId || batches[0]?._id || '';

  const uploadPhoto = async (file: File) => {
    setCvScanning(true);
    try {
      const preScreen = await analyzeInspectionPhoto(file);
      setCvResult(preScreen);
    } catch {
      // Optional visual pre-screen should never block upload
    } finally {
      setCvScanning(false);
    }
    const fd = new FormData();
    fd.append('photo', file);
    const res = await fetch(`${API_BASE}/quality/upload-photo`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${getStoredToken() || ''}` },
      body: fd,
    });
    const json = await res.json();
    if (!res.ok) throw new Error(json.error || 'Upload failed');
    setPhotos((prev) => [...prev, json.url]);
    notify('Inspection photo analyzed & attached');
  };

  const createMut = useMutation({
    mutationFn: () =>
      apiFetch<any>('/quality', {
        method: 'POST',
        body: JSON.stringify({
          batchId: activeBatchId,
          inspectedQuantity: Number(inspectedQuantity),
          approvedQuantity: Number(approvedQuantity),
          rejectedQuantity: Number(rejectedQuantity),
          defectCategory,
          defectSeverity,
          reworkRequired: finalDecision === 'partial_rework',
          finalDecision,
          supervisorFeedbackScore: Number(feedbackScore),
          photos,
          notes,
        }),
      }),
    onSuccess: (res) => {
      notify(
        `Inspection ${res.inspection.inspectionNumber} saved. Artisan rating updated to ${res.updatedRating.overallRating}/100.`
      );
      setOpen(false);
      setPhotos([]);
      setCvResult(null);
      qc.invalidateQueries({ queryKey: ['quality'] });
      qc.invalidateQueries({ queryKey: ['batches-qa'] });
    },
    onError: (err: any) => notify(err.message, 'error'),
  });

  const reworkMut = useMutation({
    mutationFn: ({ id, reworkedApprovedUnits }: { id: string; reworkedApprovedUnits: number }) =>
      apiFetch(`/quality/${id}/rework`, {
        method: 'PATCH',
        body: JSON.stringify({ reworkStatus: 'completed', reworkedApprovedUnits }),
      }),
    onSuccess: () => {
      notify('Rework completed and approved quantity updated');
      qc.invalidateQueries({ queryKey: ['quality'] });
    },
    onError: (err: any) => notify(err.message, 'error'),
  });

  if (isLoading) return <LoadingState />;
  if (error) return <ErrorState message={(error as Error).message} onRetry={refetch} />;

  const { summary, inspections } = data;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#2A1F29]">{t('Quality Control & Inspections')}</h1>
          <p className="text-xs text-[#746773]">
            {t('Supervisor-verified batch inspections, defect tracking, rework, and dynamic rating updates.')}
          </p>
        </div>
        <Button
          size="sm"
          disabled={batches.length === 0}
          onClick={() => {
            const first = batches[0];
            if (first) {
              setBatchId(first._id);
              const qty = first.verifiedQuantity || first.completedQuantity || first.allocatedQuantity;
              setInspectedQuantity(qty);
              setApprovedQuantity(qty);
              setRejectedQuantity(0);
            }
            setOpen(true);
          }}
        >
          <Plus className="h-4 w-4" /> {t('Conduct Inspection')}
        </Button>
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <KPICard
          title="Total Inspected"
          value={formatNumber(summary.totalInspected)}
          subtitle={t('Verified batch QA count', 'சரிபார்க்கப்பட்ட தொகுதி ஆய்வுகள்')}
        />
        <KPICard
          title="Approved Units"
          value={formatNumber(summary.totalApproved)}
          subtitle={t('Cleared for dispatch', 'அனுப்புவதற்கு அனுமதித்தது')}
          accent="success"
        />
        <KPICard
          title="Rejected Units"
          value={formatNumber(summary.totalRejected)}
          subtitle={t('Flagged for rework', 'மீள்வேலைக்கு குறிக்கப்பட்டது')}
          accent="danger"
        />
        <KPICard
          title="Acceptance Rate"
          value={`${summary.overallAcceptanceRate}%`}
          subtitle={t('First-pass quality yield', 'முதல் கட்ட தர விகிதம்')}
          accent="primary"
        />
      </div>

      <Card>
        <CardHeader title="Inspection Ledger" />
        <CardBody className="overflow-x-auto p-0">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#EAE1E8] bg-[#FAF7F2] uppercase text-[#746773]">
              <tr>
                <th className="px-4 py-3">{t('Inspection #', 'ஆய்வு எண்')}</th>
                <th className="px-4 py-3">{t('Batch & Order', 'தொகுதி & ஆர்டர்')}</th>
                <th className="px-4 py-3">{t('Artisan')}</th>
                <th className="px-4 py-3">{t('Inspected / Appr / Rej', 'ஆய்வு / ஏற்பு / நிராகரிப்பு')}</th>
                <th className="px-4 py-3">{t('Acceptance', 'ஏற்பு')}</th>
                <th className="px-4 py-3">{t('Defect & Rework')}</th>
                <th className="px-4 py-3">{t('Decision', 'முடிவு')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EAE1E8]">
              {inspections.map((i: any) => (
                <tr key={i._id}>
                  <td className="px-4 py-3 font-semibold text-[#8E2485]">
                    {i.inspectionNumber}
                    <span className="block text-[10px] text-[#746773]">{formatDate(i.createdAt)}</span>
                  </td>
                  <td className="px-4 py-3">
                    {i.batchId?.batchNumber} • {i.orderId?.orderNumber}
                  </td>
                  <td className="px-4 py-3">{i.artisanId?.name}</td>
                  <td className="px-4 py-3">
                    {i.inspectedQuantity} / <span className="text-[#249A57]">{i.approvedQuantity}</span> /{' '}
                    <span className="text-[#C94D4D]">{i.rejectedQuantity}</span>
                  </td>
                  <td className="px-4 py-3 font-semibold">{i.acceptanceRate}%</td>
                  <td className="px-4 py-3">
                    <span>{i.defectCategory}</span>
                    {i.reworkRequired && i.reworkStatus !== 'completed' && (
                      <Button
                        size="sm"
                        variant="outline"
                        className="ml-2"
                        onClick={() =>
                          reworkMut.mutate({ id: i._id, reworkedApprovedUnits: i.rejectedQuantity })
                        }
                      >
                        <CheckCircle2 className="h-3 w-3" /> Complete Rework
                      </Button>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge status={i.finalDecision} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardBody>
      </Card>

      <Modal open={open} onClose={() => setOpen(false)} title="Record Quality Inspection">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createMut.mutate();
          }}
          className="space-y-3"
        >
          <div>
            <label className="text-xs font-medium">Production Batch</label>
            <select
              value={activeBatchId}
              onChange={(e) => {
                setBatchId(e.target.value);
                const b = batches.find((x: any) => x._id === e.target.value);
                if (b) {
                  const qty = b.verifiedQuantity || b.completedQuantity || b.allocatedQuantity;
                  setInspectedQuantity(qty);
                  setApprovedQuantity(qty);
                  setRejectedQuantity(0);
                }
              }}
              className="mt-1 w-full rounded-lg border border-[#EAE1E8] px-3 py-2 text-sm"
            >
              {batches.map((b: any) => (
                <option key={b._id} value={b._id}>
                  {b.batchNumber} — {b.artisanId?.name} ({b.allocatedQuantity} units)
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="text-xs font-medium">Inspected</label>
              <input
                type="number"
                min={1}
                value={inspectedQuantity}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  setInspectedQuantity(val);
                  setApprovedQuantity(Math.max(0, val - rejectedQuantity));
                }}
                className="mt-1 w-full rounded-lg border border-[#EAE1E8] px-2.5 py-1.5 text-sm"
              />
            </div>
            <div>
              <label className="text-xs font-medium">Approved</label>
              <input
                type="number"
                min={0}
                value={approvedQuantity}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  setApprovedQuantity(val);
                  setRejectedQuantity(Math.max(0, inspectedQuantity - val));
                }}
                className="mt-1 w-full rounded-lg border border-[#EAE1E8] px-2.5 py-1.5 text-sm"
              />
            </div>
            <div>
              <label className="text-xs font-medium">Rejected</label>
              <input
                type="number"
                min={0}
                value={rejectedQuantity}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  setRejectedQuantity(val);
                  setApprovedQuantity(Math.max(0, inspectedQuantity - val));
                }}
                className="mt-1 w-full rounded-lg border border-[#EAE1E8] px-2.5 py-1.5 text-sm"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-medium">Defect Category</label>
              <input
                value={defectCategory}
                onChange={(e) => setDefectCategory(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#EAE1E8] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="text-xs font-medium">Final Decision</label>
              <select
                value={finalDecision}
                onChange={(e) => setFinalDecision(e.target.value as any)}
                className="mt-1 w-full rounded-lg border border-[#EAE1E8] px-3 py-2 text-sm"
              >
                <option value="approved">Approved</option>
                <option value="partial_rework">Partial Rework</option>
                <option value="rejected">Rejected</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-medium">Defect Severity</label>
              <select
                value={defectSeverity}
                onChange={(e) => setDefectSeverity(e.target.value as any)}
                className="mt-1 w-full rounded-lg border border-[#EAE1E8] px-3 py-2 text-sm"
              >
                <option value="none">None</option>
                <option value="minor">Minor</option>
                <option value="major">Major</option>
                <option value="critical">Critical</option>
              </select>
            </div>
            <div>
              <label className="text-xs font-medium">Supervisor Feedback (0-100)</label>
              <input
                type="number"
                min={0}
                max={100}
                value={feedbackScore}
                onChange={(e) => setFeedbackScore(Number(e.target.value))}
                className="mt-1 w-full rounded-lg border border-[#EAE1E8] px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div>
            <label className="text-xs font-medium">Inspection Photo & AI Visual Pre-Screen (Optional)</label>
            <label className="mt-1 flex cursor-pointer items-center gap-2 rounded-lg border border-dashed border-[#EAE1E8] px-3 py-2 text-xs text-[#746773] hover:bg-[#FAF7F2]">
              <Upload className="h-4 w-4" />
              <span>
                {cvScanning
                  ? 'Analyzing surface finish & crack edges...'
                  : photos.length > 0
                    ? `${photos.length} photo(s) attached`
                    : 'Upload PNG/JPG product photo for CV Pre-Screen'}
              </span>
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) uploadPhoto(f).catch((err) => notify(err.message, 'error'));
                }}
              />
            </label>
            {cvResult && (
              <div className="mt-2.5 rounded-lg border border-[#EAD3E7] bg-[#FAF6FA] p-3 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <img
                      src={cvResult.previewDataUrl}
                      alt="Inspection sample"
                      className="h-12 w-12 rounded-md border border-[#EAE1E8] object-cover"
                    />
                    <div>
                      <div className="flex items-center gap-1.5 font-semibold text-[#2A1F29]">
                        <Sparkles className="h-3.5 w-3.5 text-[#8E2485]" />
                        <span>AI Visual Pre-Screen: {cvResult.overallStatus}</span>
                      </div>
                      <p className="text-[11px] text-[#746773]">
                        Edge/Crack: {cvResult.metrics.edgeCrackDensity}% • Surface Variance: {cvResult.metrics.surfaceVariance} • Color Spread: {cvResult.metrics.colorSpread}
                      </p>
                    </div>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setDefectCategory(cvResult.suggestedDefectCategory);
                      setDefectSeverity(cvResult.suggestedSeverity);
                      setFinalDecision(cvResult.suggestedDecision);
                      setNotes(
                        `[CV Pre-Screen: ${cvResult.overallStatus}] ${cvResult.detectedIssues.join('; ')}. ${cvResult.recommendation}`
                      );
                      notify('Applied AI visual pre-screen suggestions — verify quantities before submit');
                    }}
                  >
                    Apply Suggestions
                  </Button>
                </div>
                <ul className="mt-2 list-disc space-y-0.5 pl-4 text-[11px] text-[#5A4D58]">
                  {cvResult.detectedIssues.map((issue, idx) => (
                    <li key={idx}>{issue}</li>
                  ))}
                </ul>
                <p className="mt-1.5 text-[10px] text-[#746773]">
                  Recommendation: {cvResult.recommendation} (Supervisor holds final decision.)
                </p>
              </div>
            )}
          </div>
          <div>
            <label className="text-xs font-medium">Inspector Notes</label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="mt-1 w-full rounded-lg border border-[#EAE1E8] p-2 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={createMut.isPending}>Submit Inspection</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
