import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, CheckCheck, UserPlus } from 'lucide-react';
import { apiFetch } from '../../services/api';
import { useToast } from '../../context/ToastContext';
import { useAuth } from '../../context/AuthContext';
import { Card, CardBody, CardHeader } from '../../components/ui/Card';
import { StatusBadge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Modal';
import { LoadingState, ErrorState } from '../../components/common/StateViews';
import { formatDate } from '../../utils/format';
import { useLanguage } from '../../utils/i18n';

export const NotificationsPage: React.FC = () => {
  const { notify } = useToast();
  const { t } = useLanguage();
  const qc = useQueryClient();

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['notifications-page'],
    queryFn: () => apiFetch<{ notifications: any[]; unreadCount: number }>('/notifications'),
    refetchInterval: 5000,
  });

  const markReadMut = useMutation({
    mutationFn: (id: string) => apiFetch(`/notifications/${id}/read`, { method: 'PATCH' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['notifications-page'] });
      qc.invalidateQueries({ queryKey: ['notifications-badge'] });
    },
  });

  const markAllMut = useMutation({
    mutationFn: () => apiFetch('/notifications/mark-all-read', { method: 'POST' }),
    onSuccess: () => {
      notify('All notifications marked as read');
      qc.invalidateQueries({ queryKey: ['notifications-page'] });
      qc.invalidateQueries({ queryKey: ['notifications-badge'] });
    },
  });

  if (isLoading) return <LoadingState />;
  if (error) return <ErrorState message={(error as Error).message} onRetry={refetch} />;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-[#2A1F29]">{t('Notifications')}</h1>
          <p className="text-xs text-[#746773]">
            {t('Real-time operational alerts for orders, inventory, quality, payments, and shipments.')}
          </p>
        </div>
        <Button size="sm" variant="outline" onClick={() => markAllMut.mutate()}>
          <CheckCheck className="h-4 w-4" /> {t('Mark All Read')}
        </Button>
      </div>

      <Card>
        <CardBody className="divide-y divide-[#EAE1E8] p-0">
          {(data?.notifications || []).length === 0 ? (
            <p className="p-6 text-center text-xs text-[#746773]">{t('No notifications yet.')}</p>
          ) : (
            (data?.notifications || []).map((n: any) => (
              <div
                key={n._id}
                className={`flex items-start justify-between gap-3 px-5 py-4 ${
                  n.isRead ? 'bg-white' : 'bg-[#F7EDF6]/40'
                }`}
              >
                <div className="flex items-start gap-3">
                  <Bell className="mt-0.5 h-4 w-4 text-[#8E2485]" />
                  <div>
                    <p className="text-xs font-semibold text-[#2A1F29]">{n.title}</p>
                    <p className="mt-0.5 text-xs text-[#746773]">{n.message}</p>
                    <p className="mt-1 text-[10px] text-[#746773]">{formatDate(n.createdAt)}</p>
                  </div>
                </div>
                {!n.isRead && (
                  <Button size="sm" variant="ghost" onClick={() => markReadMut.mutate(n._id)}>
                    {t('Mark read')}
                  </Button>
                )}
              </div>
            ))
          )}
        </CardBody>
      </Card>
    </div>
  );
};

export const SettingsPage: React.FC = () => {
  const { user, refreshMe } = useAuth();
  const { notify } = useToast();
  const qc = useQueryClient();
  const [userModal, setUserModal] = useState(false);
  const [teamForm, setTeamForm] = useState({
    name: '',
    email: '',
    phone: '',
    password: '',
    role: 'supervisor' as 'supervisor' | 'owner',
  });

  const { data: orgData, isLoading } = useQuery({
    queryKey: ['org-current'],
    queryFn: () => apiFetch<{ organization: any }>('/organizations/current'),
  });
  const { data: teamData } = useQuery({
    queryKey: ['org-users'],
    queryFn: () => apiFetch<{ users: any[] }>('/organizations/users'),
  });
  const { data: auditData } = useQuery({
    queryKey: ['audit-logs'],
    queryFn: () => apiFetch<{ logs: any[] }>('/audit'),
  });

  const [orgName, setOrgName] = useState('');
  const [location, setLocation] = useState('');

  const updateOrgMut = useMutation({
    mutationFn: () =>
      apiFetch('/organizations/current', {
        method: 'PATCH',
        body: JSON.stringify({
          name: orgName || orgData?.organization?.name,
          location: location || orgData?.organization?.location,
        }),
      }),
    onSuccess: () => {
      notify('Organization settings updated');
      qc.invalidateQueries({ queryKey: ['org-current'] });
      refreshMe();
    },
    onError: (err: any) => notify(err.message, 'error'),
  });

  const addUserMut = useMutation({
    mutationFn: () =>
      apiFetch('/organizations/users', {
        method: 'POST',
        body: JSON.stringify(teamForm),
      }),
    onSuccess: () => {
      notify('Team member created');
      setUserModal(false);
      qc.invalidateQueries({ queryKey: ['org-users'] });
    },
    onError: (err: any) => notify(err.message, 'error'),
  });

  if (isLoading) return <LoadingState />;
  const org = orgData?.organization;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-[#2A1F29]">Organization Settings & Audit Trail</h1>
        <p className="text-xs text-[#746773]">
          Manage workspace configuration, supervisors/owners, and compliance audit logs.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title="Workspace Details" />
          <CardBody className="space-y-3">
            <div>
              <label className="text-xs font-medium">Organization Name</label>
              <input
                defaultValue={org?.name}
                onChange={(e) => setOrgName(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#EAE1E8] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="text-xs font-medium">Location</label>
              <input
                defaultValue={org?.location}
                onChange={(e) => setLocation(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#EAE1E8] px-3 py-2 text-sm"
              />
            </div>
            {user?.role === 'owner' && (
              <Button size="sm" onClick={() => updateOrgMut.mutate()}>
                Save Settings
              </Button>
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="Organization Team (Owners & Supervisors)"
            action={
              (user?.role === 'owner' || user?.role === 'super_admin') && (
                <Button size="sm" variant="outline" onClick={() => setUserModal(true)}>
                  <UserPlus className="h-3.5 w-3.5" /> Add Supervisor
                </Button>
              )
            }
          />
          <CardBody className="space-y-2 text-xs">
            {(teamData?.users || []).map((u: any) => (
              <div key={u._id} className="flex items-center justify-between rounded border border-[#EAE1E8] p-2.5">
                <div>
                  <p className="font-semibold">{u.name}</p>
                  <p className="text-[#746773]">{u.email}</p>
                </div>
                <StatusBadge status="confirmed" label={u.role} />
              </div>
            ))}
          </CardBody>
        </Card>
      </div>

      <Card>
        <CardHeader title="Audit Log Trail" subtitle="Financial, allocation, quality, and rating adjustments" />
        <CardBody className="overflow-x-auto p-0">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#EAE1E8] bg-[#FAF7F2] uppercase text-[#746773]">
              <tr>
                <th className="px-4 py-2.5">Action</th>
                <th className="px-4 py-2.5">Summary</th>
                <th className="px-4 py-2.5">Actor</th>
                <th className="px-4 py-2.5">Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EAE1E8]">
              {(auditData?.logs || []).slice(0, 20).map((log: any) => (
                <tr key={log._id}>
                  <td className="px-4 py-2.5 font-semibold text-[#8E2485]">{log.action}</td>
                  <td className="px-4 py-2.5">{log.summary}</td>
                  <td className="px-4 py-2.5">{log.actorName} ({log.actorRole})</td>
                  <td className="px-4 py-2.5 text-[#746773]">{formatDate(log.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardBody>
      </Card>

      <Modal open={userModal} onClose={() => setUserModal(false)} title="Add Team User">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            addUserMut.mutate();
          }}
          className="space-y-3"
        >
          <input required placeholder="Full Name" value={teamForm.name} onChange={(e) => setTeamForm({ ...teamForm, name: e.target.value })} className="w-full rounded-lg border border-[#EAE1E8] px-3 py-2 text-sm" />
          <input required type="email" placeholder="Email" value={teamForm.email} onChange={(e) => setTeamForm({ ...teamForm, email: e.target.value })} className="w-full rounded-lg border border-[#EAE1E8] px-3 py-2 text-sm" />
          <input required placeholder="Phone" value={teamForm.phone} onChange={(e) => setTeamForm({ ...teamForm, phone: e.target.value })} className="w-full rounded-lg border border-[#EAE1E8] px-3 py-2 text-sm" />
          <input required type="password" minLength={6} placeholder="Password" value={teamForm.password} onChange={(e) => setTeamForm({ ...teamForm, password: e.target.value })} className="w-full rounded-lg border border-[#EAE1E8] px-3 py-2 text-sm" />
          <select value={teamForm.role} onChange={(e) => setTeamForm({ ...teamForm, role: e.target.value as any })} className="w-full rounded-lg border border-[#EAE1E8] px-3 py-2 text-sm">
            <option value="supervisor">Production Supervisor</option>
            <option value="owner">Organization Owner</option>
          </select>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setUserModal(false)}>Cancel</Button>
            <Button type="submit">Create User</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
