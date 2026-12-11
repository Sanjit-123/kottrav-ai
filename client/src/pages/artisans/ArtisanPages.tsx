import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useParams } from 'react-router-dom';
import { Plus, Award, CheckCircle } from 'lucide-react';
import { apiFetch } from '../../services/api';
import { useToast } from '../../context/ToastContext';
import { Breadcrumbs } from '../../components/common/Breadcrumbs';
import { Card, CardBody, CardHeader } from '../../components/ui/Card';
import { DataTable, Column } from '../../components/ui/DataTable';
import { StatusBadge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Modal';
import { LoadingState, ErrorState } from '../../components/common/StateViews';
import { formatDate, formatNumber } from '../../utils/format';

export const ArtisansDirectoryPage: React.FC = () => {
  const navigate = useNavigate();
  const { notify } = useToast();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({
    name: '',
    phone: '',
    email: '',
    password: '',
    location: '',
    clusterName: 'Thanjavur East',
    maxCapacity: 1500,
    defaultPieceRate: 50,
    skillsText: 'Textile Weaving, Finishing',
  });

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['artisans'],
    queryFn: () => apiFetch<{ artisans: any[] }>('/artisans'),
  });

  const createMut = useMutation({
    mutationFn: () =>
      apiFetch('/artisans', {
        method: 'POST',
        body: JSON.stringify({
          name: form.name,
          phone: form.phone,
          email: form.email || undefined,
          password: form.password || undefined,
          location: form.location,
          clusterName: form.clusterName,
          maxCapacity: Number(form.maxCapacity),
          defaultPieceRate: Number(form.defaultPieceRate),
          skills: form.skillsText
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
            .map((skillName) => ({ skillName, proficiency: 'intermediate', proficiencyScore: 78 })),
        }),
      }),
    onSuccess: () => {
      notify('Artisan registered with provisional rating');
      setOpen(false);
      qc.invalidateQueries({ queryKey: ['artisans'] });
    },
    onError: (err: any) => notify(err.message, 'error'),
  });

  if (isLoading) return <LoadingState />;
  if (error) return <ErrorState message={(error as Error).message} onRetry={refetch} />;

  const columns: Column<any>[] = [
    {
      key: 'name',
      header: 'Artisan',
      render: (r) => (
        <div>
          <p className="font-semibold text-[#2A1F29]">{r.name}</p>
          <p className="text-[11px] text-[#746773]">{r.artisanCode} • {r.clusterName}</p>
        </div>
      ),
    },
    {
      key: 'rating',
      header: 'Rating',
      render: (r) => (
        <div className="flex items-center gap-1.5">
          <span className="rounded-full bg-[#F7EDF6] px-2.5 py-0.5 text-xs font-bold text-[#8E2485]">
            {r.currentRating}/100
          </span>
          {r.isProvisional && (
            <span className="text-[10px] text-[#A8721A]">(Provisional)</span>
          )}
        </div>
      ),
    },
    {
      key: 'skills',
      header: 'Skills',
      render: (r) => (
        <div className="flex flex-wrap gap-1">
          {(r.skills || []).slice(0, 3).map((s: any) => (
            <span key={s._id} className="rounded bg-[#FAF7F2] border border-[#EAE1E8] px-1.5 py-0.5 text-[11px]">
              {s.skillName}
            </span>
          ))}
        </div>
      ),
    },
    {
      key: 'cap',
      header: 'Available Capacity',
      render: (r) => `${formatNumber(r.availableCapacity)} / ${formatNumber(r.maxCapacity)}`,
    },
    {
      key: 'avail',
      header: 'Status',
      render: (r) => <StatusBadge status={r.availability} />,
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#2A1F29]">Artisan Workforce Directory</h1>
          <p className="text-xs text-[#746773]">
            Verified performance ratings, skill matrices, capacity utilization, and cluster assignments.
          </p>
        </div>
        <Button size="sm" onClick={() => setOpen(true)}>
          <Plus className="h-4 w-4" /> Register Artisan
        </Button>
      </div>

      <Card>
        <CardHeader title="Registered Artisans" />
        <CardBody>
          <DataTable
            data={data?.artisans || []}
            columns={columns}
            searchPlaceholder="Search by name, code, cluster..."
            searchFilter={(r, q) =>
              r.name.toLowerCase().includes(q) ||
              r.artisanCode.toLowerCase().includes(q) ||
              r.clusterName.toLowerCase().includes(q)
            }
            onRowClick={(r) => navigate(`/artisans/${r._id}`)}
          />
        </CardBody>
      </Card>

      <Modal open={open} onClose={() => setOpen(false)} title="Register New Artisan">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createMut.mutate();
          }}
          className="grid grid-cols-1 gap-3 sm:grid-cols-2"
        >
          <div>
            <label className="text-xs font-medium">Artisan Name *</label>
            <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="mt-1 w-full rounded-lg border border-[#EAE1E8] px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="text-xs font-medium">Phone *</label>
            <input required value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="mt-1 w-full rounded-lg border border-[#EAE1E8] px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="text-xs font-medium">Portal Login Email (optional)</label>
            <input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="mt-1 w-full rounded-lg border border-[#EAE1E8] px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="text-xs font-medium">Portal Password (optional)</label>
            <input type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} className="mt-1 w-full rounded-lg border border-[#EAE1E8] px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="text-xs font-medium">Location *</label>
            <input required value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} className="mt-1 w-full rounded-lg border border-[#EAE1E8] px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="text-xs font-medium">Cluster</label>
            <input value={form.clusterName} onChange={(e) => setForm({ ...form, clusterName: e.target.value })} className="mt-1 w-full rounded-lg border border-[#EAE1E8] px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="text-xs font-medium">Max Cycle Capacity *</label>
            <input type="number" min={1} required value={form.maxCapacity} onChange={(e) => setForm({ ...form, maxCapacity: Number(e.target.value) })} className="mt-1 w-full rounded-lg border border-[#EAE1E8] px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="text-xs font-medium">Piece Rate (₹/unit)</label>
            <input type="number" min={0} value={form.defaultPieceRate} onChange={(e) => setForm({ ...form, defaultPieceRate: Number(e.target.value) })} className="mt-1 w-full rounded-lg border border-[#EAE1E8] px-3 py-2 text-sm" />
          </div>
          <div className="sm:col-span-2">
            <label className="text-xs font-medium">Skills (comma separated)</label>
            <input value={form.skillsText} onChange={(e) => setForm({ ...form, skillsText: e.target.value })} className="mt-1 w-full rounded-lg border border-[#EAE1E8] px-3 py-2 text-sm" />
          </div>
          <div className="sm:col-span-2 flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit">Register Artisan</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

export const ArtisanProfilePage: React.FC = () => {
  const { id } = useParams();
  const { notify } = useToast();
  const qc = useQueryClient();
  const [adjustOpen, setAdjustOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [comp, setComp] = useState({
    quality: 90,
    delivery: 90,
    efficiency: 90,
    completion: 90,
    feedback: 90,
  });

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['artisan-profile', id],
    queryFn: () => apiFetch<any>(`/artisans/${id}`),
  });

  const adjustMut = useMutation({
    mutationFn: () =>
      apiFetch(`/artisans/${id}/rating-adjust`, {
        method: 'POST',
        body: JSON.stringify({ components: comp, reason }),
      }),
    onSuccess: () => {
      notify('Auditable rating adjustment recorded');
      setAdjustOpen(false);
      qc.invalidateQueries({ queryKey: ['artisan-profile', id] });
    },
    onError: (err: any) => notify(err.message, 'error'),
  });

  if (isLoading) return <LoadingState />;
  if (error) return <ErrorState message={(error as Error).message} onRetry={refetch} />;

  const { artisan, skills, ratingHistory, suggestions } = data;
  const weights = [
    { key: 'quality', label: 'Product Quality (30%)', val: artisan.ratingComponents.quality },
    { key: 'delivery', label: 'On-Time Delivery (25%)', val: artisan.ratingComponents.delivery },
    { key: 'efficiency', label: 'Production Efficiency (20%)', val: artisan.ratingComponents.efficiency },
    { key: 'completion', label: 'Order Completion Rate (15%)', val: artisan.ratingComponents.completion },
    { key: 'feedback', label: 'Supervisor Feedback (10%)', val: artisan.ratingComponents.feedback },
  ];

  return (
    <div className="space-y-5">
      <Breadcrumbs items={[{ label: 'Artisans', to: '/artisans' }, { label: artisan.name }]} />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-xl font-bold text-[#2A1F29]">{artisan.name}</h1>
            <StatusBadge status={artisan.availability} />
            {artisan.isProvisional && <StatusBadge status="pending" label="Provisional Rating" />}
          </div>
          <p className="text-xs text-[#746773]">
            {artisan.artisanCode} • {artisan.clusterName} • {artisan.location}
          </p>
        </div>
        <Button
          size="sm"
          variant="outline"
          onClick={() => {
            setComp(artisan.ratingComponents);
            setAdjustOpen(true);
          }}
        >
          <Award className="h-4 w-4" /> Auditable Rating Adjustment
        </Button>
      </div>

      <div className="grid grid-cols-2 gap-4 sm:grid-cols-5">
        <Card className="p-4">
          <p className="text-xs text-[#746773]">Overall Rating</p>
          <p className="mt-1 text-2xl font-bold text-[#8E2485]">{artisan.currentRating}/100</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-[#746773]">Completed Orders</p>
          <p className="mt-1 text-2xl font-bold">{artisan.completedOrdersCount}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-[#746773]">On-Time Delivery</p>
          <p className="mt-1 text-2xl font-bold text-[#249A57]">{artisan.onTimePercent}%</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-[#746773]">Quality Rejection Rate</p>
          <p className="mt-1 text-2xl font-bold text-[#C94D4D]">{artisan.rejectionRate}%</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-[#746773]">Available Capacity</p>
          <p className="mt-1 text-2xl font-bold">
            {formatNumber(artisan.availableCapacity)} / {formatNumber(artisan.maxCapacity)}
          </p>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title="Weighted Rating Component Breakdown" />
          <CardBody className="space-y-3">
            {weights.map((w) => (
              <div key={w.key}>
                <div className="flex justify-between text-xs font-medium">
                  <span>{w.label}</span>
                  <span>{w.val}/100</span>
                </div>
                <div className="mt-1 h-2 w-full rounded-full bg-[#EAE1E8]">
                  <div className="h-2 rounded-full bg-[#8E2485]" style={{ width: `${w.val}%` }} />
                </div>
              </div>
            ))}
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Skills & Performance Suggestions" />
          <CardBody className="space-y-4">
            <div className="flex flex-wrap gap-2">
              {skills.map((s: any) => (
                <span key={s._id} className="rounded-lg border border-[#EAE1E8] bg-[#FAF7F2] px-3 py-1.5 text-xs font-medium">
                  {s.skillName} • <span className="capitalize text-[#8E2485]">{s.proficiency}</span>
                </span>
              ))}
            </div>
            <div className="space-y-2 border-t border-[#EAE1E8] pt-3">
              <p className="text-xs font-semibold text-[#2A1F29]">Performance Improvement Insights</p>
              {suggestions.map((sg: string, idx: number) => (
                <p key={idx} className="text-xs text-[#746773]">• {sg}</p>
              ))}
            </div>
          </CardBody>
        </Card>
      </div>

      <Card>
        <CardHeader title="Rating Audit History" />
        <CardBody className="space-y-2.5 text-xs">
          {ratingHistory.map((h: any) => (
            <div key={h._id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#EAE1E8] p-3">
              <div>
                <p className="font-semibold text-[#2A1F29]">
                  {h.previousRating} → {h.overallRating}/100{' '}
                  {h.isManualAdjustment && <StatusBadge status="pending" label="Manual Audit" />}
                  {h.disputeStatus === 'raised' && <StatusBadge status="shortage" label="Dispute Raised" />}
                </p>
                <p className="text-[#746773]">{h.reason}</p>
              </div>
              <span className="text-[#746773]">{formatDate(h.createdAt)}</span>
            </div>
          ))}
        </CardBody>
      </Card>

      <Modal open={adjustOpen} onClose={() => setAdjustOpen(false)} title="Auditable Rating Adjustment">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            adjustMut.mutate();
          }}
          className="space-y-3"
        >
          <div className="grid grid-cols-2 gap-3">
            {Object.keys(comp).map((k) => (
              <div key={k}>
                <label className="text-xs font-medium capitalize">{k} (0-100)</label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={(comp as any)[k]}
                  onChange={(e) => setComp({ ...comp, [k]: Number(e.target.value) })}
                  className="mt-1 w-full rounded-lg border border-[#EAE1E8] px-3 py-1.5 text-sm"
                />
              </div>
            ))}
          </div>
          <div>
            <label className="text-xs font-medium">Mandatory Audit Reason *</label>
            <textarea
              required
              minLength={5}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="mt-1 w-full rounded-lg border border-[#EAE1E8] p-2.5 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setAdjustOpen(false)}>Cancel</Button>
            <Button type="submit">Save Auditable Adjustment</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

export const AttendancePage: React.FC = () => {
  const { notify } = useToast();
  const qc = useQueryClient();

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['attendance-all'],
    queryFn: () => apiFetch<{ attendance: any[] }>('/artisans/attendance/list'),
  });

  const verifyMut = useMutation({
    mutationFn: (id: string) =>
      apiFetch(`/artisans/attendance/${id}/verify`, { method: 'PATCH' }),
    onSuccess: () => {
      notify('Attendance verified');
      qc.invalidateQueries({ queryKey: ['attendance-all'] });
    },
    onError: (err: any) => notify(err.message, 'error'),
  });

  if (isLoading) return <LoadingState />;
  if (error) return <ErrorState message={(error as Error).message} onRetry={refetch} />;

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-bold text-[#2A1F29]">Artisan Attendance Verification</h1>
        <p className="text-xs text-[#746773]">Supervisor verification of artisan daily check-ins and shift hours.</p>
      </div>
      <Card>
        <CardBody className="overflow-x-auto p-0">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#EAE1E8] bg-[#FAF7F2] uppercase text-[#746773]">
              <tr>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3">Artisan</th>
                <th className="px-4 py-3">Cluster</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Hours</th>
                <th className="px-4 py-3 text-right">Verification</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EAE1E8]">
              {(data?.attendance || []).map((a: any) => (
                <tr key={a._id}>
                  <td className="px-4 py-3 font-medium">{a.date}</td>
                  <td className="px-4 py-3">{a.artisanId?.name}</td>
                  <td className="px-4 py-3 text-[#746773]">{a.artisanId?.clusterName}</td>
                  <td className="px-4 py-3"><StatusBadge status={a.status === 'present' ? 'approved' : 'pending'} label={a.status} /></td>
                  <td className="px-4 py-3">{a.hoursWorked || 0} hrs</td>
                  <td className="px-4 py-3 text-right">
                    {a.verifiedAt ? (
                      <span className="inline-flex items-center gap-1 text-[#249A57] font-medium">
                        <CheckCircle className="h-3.5 w-3.5" /> Verified
                      </span>
                    ) : (
                      <Button size="sm" variant="outline" onClick={() => verifyMut.mutate(a._id)}>
                        Verify
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardBody>
      </Card>
    </div>
  );
};

export const SkillsPage: React.FC = () => {
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['skills-all'],
    queryFn: () => apiFetch<{ skills: any[] }>('/artisans/skills/all'),
  });

  if (isLoading) return <LoadingState />;
  if (error) return <ErrorState message={(error as Error).message} onRetry={refetch} />;

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-bold text-[#2A1F29]">Cluster Skill Matrix</h1>
        <p className="text-xs text-[#746773]">Multi-skill proficiency directory used by the allocation engine.</p>
      </div>
      <Card>
        <CardBody className="overflow-x-auto p-0">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#EAE1E8] bg-[#FAF7F2] uppercase text-[#746773]">
              <tr>
                <th className="px-4 py-3">Skill</th>
                <th className="px-4 py-3">Artisan</th>
                <th className="px-4 py-3">Proficiency</th>
                <th className="px-4 py-3">Score</th>
                <th className="px-4 py-3">Experience</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EAE1E8]">
              {(data?.skills || []).map((s: any) => (
                <tr key={s._id}>
                  <td className="px-4 py-3 font-semibold text-[#8E2485]">{s.skillName}</td>
                  <td className="px-4 py-3">{s.artisanId?.name} ({s.artisanId?.artisanCode})</td>
                  <td className="px-4 py-3 capitalize">{s.proficiency}</td>
                  <td className="px-4 py-3">{s.proficiencyScore}/100</td>
                  <td className="px-4 py-3">{s.yearsOfExperience} yrs</td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardBody>
      </Card>
    </div>
  );
};
