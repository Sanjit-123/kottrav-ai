import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { Award, Bell, BellRing, CheckCheck, CheckCircle2, Clock, Send } from 'lucide-react';
import { apiFetch } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { ARTISAN_LABELS } from '../../layouts/ArtisanLayout';
import { Card, CardBody, CardHeader } from '../../components/ui/Card';
import { StatusBadge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { LoadingState, ErrorState } from '../../components/common/StateViews';
import { formatCurrency, formatDate, formatNumber } from '../../utils/format';

export const ArtisanHomePage: React.FC = () => {
  const { user } = useAuth();
  const { notify } = useToast();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const lang = user?.languagePreference || 'en';
  const t = ARTISAN_LABELS[lang];
  const isTa = lang === 'ta';

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['artisan-home'],
    queryFn: () => apiFetch<any>('/artisan-portal/home'),
  });

  const { data: remData } = useQuery({
    queryKey: ['ai-task-reminders', user?.id, lang],
    queryFn: () => apiFetch<{ summary: any; reminders: any[] }>(`/ai/task-reminders?language=${lang}`),
  });

  const ackMut = useMutation({
    mutationFn: (notificationId: string) =>
      apiFetch(`/notifications/${notificationId}/read`, { method: 'PATCH' }),
    onSuccess: () => {
      notify(isTa ? 'நினைவூட்டல் படிக்கப்பட்டதாக குறிக்கப்பட்டது' : 'Reminder acknowledged');
      qc.invalidateQueries({ queryKey: ['ai-task-reminders'] });
    },
  });

  if (isLoading) return <LoadingState />;
  if (error) return <ErrorState message={(error as Error).message} onRetry={refetch} />;

  const { artisan, todayStats, todaysTasks } = data;

  return (
    <div className="space-y-4">
      <Card className="bg-[#8E2485] text-white p-5">
        <p className="text-xs opacity-80">{artisan.artisanCode} • {artisan.clusterName}</p>
        <h1 className="mt-1 text-xl font-bold">{artisan.name}</h1>
        <div className="mt-4 grid grid-cols-2 gap-3 text-xs">
          <div className="rounded-lg bg-white/10 p-3">
            <span className="opacity-80">{t.rating}</span>
            <p className="mt-1 text-lg font-bold">{todayStats.currentRating}/100</p>
          </div>
          <div className="rounded-lg bg-white/10 p-3">
            <span className="opacity-80">{t.monthlyEarnings}</span>
            <p className="mt-1 text-lg font-bold">{formatCurrency(todayStats.monthlyEarnings)}</p>
          </div>
        </div>
      </Card>

      <div className="grid grid-cols-3 gap-3 text-center">
        <Card className="p-3">
          <p className="text-[11px] text-[#746773]">{t.assignedQty}</p>
          <p className="mt-1 text-lg font-bold">{formatNumber(todayStats.assignedQuantity)}</p>
        </Card>
        <Card className="p-3">
          <p className="text-[11px] text-[#746773]">{t.completedQty}</p>
          <p className="mt-1 text-lg font-bold text-[#249A57]">{formatNumber(todayStats.completedQuantity)}</p>
        </Card>
        <Card className="p-3">
          <p className="text-[11px] text-[#746773]">{t.pendingQty}</p>
          <p className="mt-1 text-lg font-bold text-[#D99126]">{formatNumber(todayStats.pendingQuantity)}</p>
        </Card>
      </div>

      {/* Kottrav.ai Proactive Task Reminders */}
      {(remData?.reminders || []).length > 0 && (
        <Card className="border-[#E5CFE3]">
          <CardHeader
            title={isTa ? 'கொற்றவ் AI பணி நினைவூட்டல்கள்' : 'Kottrav.ai Task Reminders'}
            subtitle={
              isTa
                ? 'முடிக்க வேண்டிய மற்றும் காலக்கெடு நெருங்கும் பணிகள்'
                : 'Tasks due soon, overdue items, and cluster reminders'
            }
          />
          <CardBody className="space-y-2.5">
            {(remData?.reminders || []).map((r: any) => (
              <div
                key={r.id}
                className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2.5 text-xs ${
                  r.urgency === 'high'
                    ? 'border-[#F1C4C4] bg-[#FDECEC]/60'
                    : 'border-[#F2DFB6] bg-[#FDF6E9]/70'
                }`}
              >
                <div className="flex items-start gap-2">
                  <BellRing
                    className={`mt-0.5 h-4 w-4 shrink-0 ${
                      r.urgency === 'high' ? 'text-[#C94D4D]' : 'text-[#D99126]'
                    }`}
                  />
                  <div>
                    <p className="font-semibold text-[#2A1F29]">{r.title}</p>
                    <p className="text-[11px] text-[#5A4D58]">{r.message}</p>
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  {r.notificationId && (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => ackMut.mutate(r.notificationId)}
                    >
                      {isTa ? 'சரி' : 'Got it'}
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => navigate(r.actionPath || '/artisan/tasks')}
                  >
                    {r.actionLabel}
                  </Button>
                </div>
              </div>
            ))}
          </CardBody>
        </Card>
      )}

      <Card>
        <CardHeader title={t.todaysTasks} />
        <CardBody className="space-y-3">
          {todaysTasks.length === 0 ? (
            <p className="text-xs text-[#746773]">
              {isTa ? 'இன்று செயலில் உள்ள பணிகள் எதுவும் இல்லை.' : 'No active tasks assigned today.'}
            </p>
          ) : (
            todaysTasks.map((task: any) => (
              <div key={task._id} className="rounded-lg border border-[#EAE1E8] p-3 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-[#8E2485]">{task.batchId?.batchNumber}</span>
                  <StatusBadge status={task.status} />
                </div>
                <p className="mt-1 font-medium text-[#2A1F29]">
                  {task.batchId?.productId?.name || (isTa ? 'உற்பத்தி பொருள்' : 'Manufactured Product')}
                </p>
                <p className="mt-1 text-[#746773]">
                  {task.completedQuantity} / {task.allocatedQuantity} {isTa ? 'அலகுகள்' : 'units'} •{' '}
                  {isTa ? 'கெடு' : 'Due'} {formatDate(task.expectedCompletionDate)}
                </p>
              </div>
            ))
          )}
        </CardBody>
      </Card>
    </div>
  );
};

export const ArtisanTasksPage: React.FC = () => {
  const { user } = useAuth();
  const { notify } = useToast();
  const qc = useQueryClient();
  const lang = user?.languagePreference || 'en';
  const t = ARTISAN_LABELS[lang];
  const [qtyEdits, setQtyEdits] = useState<Record<string, number>>({});

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['artisan-tasks'],
    queryFn: () => apiFetch<{ tasks: any[] }>('/artisan-portal/tasks'),
  });

  const acceptMut = useMutation({
    mutationFn: (id: string) => apiFetch(`/artisan-portal/tasks/${id}/accept`, { method: 'POST' }),
    onSuccess: () => {
      notify('Assignment accepted');
      qc.invalidateQueries({ queryKey: ['artisan-tasks'] });
    },
  });

  const progMut = useMutation({
    mutationFn: ({ id, completedQuantity, submitForVerification }: any) =>
      apiFetch(`/artisan-portal/tasks/${id}/progress`, {
        method: 'POST',
        body: JSON.stringify({ completedQuantity, submitForVerification }),
      }),
    onSuccess: () => {
      notify('Production progress updated');
      qc.invalidateQueries({ queryKey: ['artisan-tasks'] });
      qc.invalidateQueries({ queryKey: ['artisan-home'] });
    },
    onError: (err: any) => notify(err.message, 'error'),
  });

  if (isLoading) return <LoadingState />;
  if (error) return <ErrorState message={(error as Error).message} onRetry={refetch} />;

  return (
    <div className="space-y-4">
      <h1 className="text-lg font-bold text-[#2A1F29]">{t.tasks}</h1>
      {(data?.tasks || []).map((task: any) => {
        const curQty = qtyEdits[task._id] ?? task.completedQuantity;
        const canEdit = ['assigned', 'accepted', 'in_progress'].includes(task.status);
        return (
          <Card key={task._id} className="p-4 space-y-3">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-xs font-semibold text-[#8E2485]">
                  {task.batchId?.batchNumber} • {task.orderId?.orderNumber}
                </p>
                <h3 className="text-sm font-bold text-[#2A1F29]">
                  {task.batchId?.productId?.name}
                </h3>
                <p className="text-xs text-[#746773]">
                  {lang === 'ta' ? 'இலக்கு' : 'Target'}: {task.allocatedQuantity}{' '}
                  {lang === 'ta' ? 'அலகுகள்' : 'units'} • {lang === 'ta' ? 'கெடு' : 'Due'}:{' '}
                  {formatDate(task.expectedCompletionDate)}
                </p>
              </div>
              <StatusBadge status={task.status} />
            </div>

            {task.status === 'assigned' && (
              <Button size="sm" className="w-full" onClick={() => acceptMut.mutate(task._id)}>
                <CheckCircle2 className="h-4 w-4" /> {t.acceptWork}
              </Button>
            )}

            {canEdit && task.status !== 'assigned' && (
              <div className="space-y-2 border-t border-[#EAE1E8] pt-3">
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min={0}
                    max={task.allocatedQuantity}
                    value={curQty}
                    onChange={(e) =>
                      setQtyEdits({ ...qtyEdits, [task._id]: Number(e.target.value) })
                    }
                    className="w-28 rounded-lg border border-[#EAE1E8] px-3 py-2 text-sm font-semibold"
                  />
                  <Button
                    size="sm"
                    variant="outline"
                    className="flex-1"
                    onClick={() =>
                      progMut.mutate({
                        id: task._id,
                        completedQuantity: curQty,
                        submitForVerification: false,
                      })
                    }
                  >
                    {t.updateProgress}
                  </Button>
                </div>
                <Button
                  size="sm"
                  className="w-full"
                  onClick={() =>
                    progMut.mutate({
                      id: task._id,
                      completedQuantity: curQty,
                      submitForVerification: true,
                    })
                  }
                >
                  {t.submitVerification}
                </Button>
              </div>
            )}
          </Card>
        );
      })}
    </div>
  );
};

export const ArtisanAttendancePage: React.FC = () => {
  const { user } = useAuth();
  const { notify } = useToast();
  const qc = useQueryClient();
  const lang = user?.languagePreference || 'en';
  const t = ARTISAN_LABELS[lang];

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['artisan-attendance'],
    queryFn: () => apiFetch<{ attendance: any[] }>('/artisan-portal/attendance'),
  });

  const checkInMut = useMutation({
    mutationFn: () => apiFetch('/artisan-portal/attendance/check-in', { method: 'POST' }),
    onSuccess: () => {
      notify(t.checkedIn);
      qc.invalidateQueries({ queryKey: ['artisan-attendance'] });
    },
  });

  const checkOutMut = useMutation({
    mutationFn: () => apiFetch('/artisan-portal/attendance/check-out', { method: 'POST' }),
    onSuccess: () => {
      notify(t.checkedOut);
      qc.invalidateQueries({ queryKey: ['artisan-attendance'] });
    },
    onError: (err: any) => notify(err.message, 'error'),
  });

  if (isLoading) return <LoadingState />;
  if (error) return <ErrorState message={(error as Error).message} onRetry={refetch} />;

  const today = new Date().toISOString().slice(0, 10);
  const todayRec = (data?.attendance || []).find((a) => a.date === today);

  return (
    <div className="space-y-4">
      <h1 className="text-lg font-bold text-[#2A1F29]">{t.attendance}</h1>
      <Card className="p-4 space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-xs text-[#746773]">{today}</p>
            <p className="text-sm font-semibold">
              {todayRec
                ? todayRec.checkOutTime
                  ? t.checkedOut
                  : t.checkedIn
                : lang === 'ta'
                  ? 'இன்னும் வருகை பதிவு செய்யப்படவில்லை'
                  : 'Not Checked In'}
            </p>
          </div>
          <Clock className="h-5 w-5 text-[#8E2485]" />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <Button size="lg" disabled={Boolean(todayRec?.checkInTime)} onClick={() => checkInMut.mutate()}>
            {t.checkIn}
          </Button>
          <Button
            size="lg"
            variant="outline"
            disabled={!todayRec?.checkInTime || Boolean(todayRec?.checkOutTime)}
            onClick={() => checkOutMut.mutate()}
          >
            {t.checkOut}
          </Button>
        </div>
      </Card>

      <Card>
        <CardHeader title={lang === 'ta' ? 'வருகை வரலாறு' : 'Attendance History'} />
        <CardBody className="divide-y divide-[#EAE1E8] p-0 text-xs">
          {(data?.attendance || []).map((a: any) => (
            <div key={a._id} className="flex items-center justify-between px-4 py-3">
              <div>
                <p className="font-semibold">{a.date}</p>
                <p className="text-[#746773]">
                  {a.hoursWorked || 0} {lang === 'ta' ? 'மணி' : 'hrs'}
                </p>
              </div>
              <StatusBadge status={a.status === 'present' ? 'approved' : 'pending'} label={a.status} />
            </div>
          ))}
        </CardBody>
      </Card>
    </div>
  );
};

export const ArtisanEarningsPage: React.FC = () => {
  const { user } = useAuth();
  const lang = user?.languagePreference || 'en';
  const t = ARTISAN_LABELS[lang];

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['artisan-earnings'],
    queryFn: () => apiFetch<any>('/artisan-portal/earnings'),
  });

  if (isLoading) return <LoadingState />;
  if (error) return <ErrorState message={(error as Error).message} onRetry={refetch} />;

  const { summary, payments } = data;

  return (
    <div className="space-y-4">
      <h1 className="text-lg font-bold text-[#2A1F29]">{t.earnings}</h1>
      <div className="grid grid-cols-2 gap-3">
        <Card className="p-4">
          <p className="text-xs text-[#746773]">{t.totalEarned}</p>
          <p className="mt-1 text-xl font-bold text-[#249A57]">{formatCurrency(summary.totalEarned)}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-[#746773]">{t.pendingPay}</p>
          <p className="mt-1 text-xl font-bold text-[#D99126]">{formatCurrency(summary.pendingAmount)}</p>
        </Card>
      </div>

      <Card>
        <CardHeader
          title={lang === 'ta' ? 'ஊதிய வரலாறு' : 'Payment History'}
          subtitle={`${t.approvedUnits}: ${formatNumber(summary.totalApprovedUnits)} • ${t.ratePerUnit}: ₹${summary.defaultPieceRate}`}
        />
        <CardBody className="divide-y divide-[#EAE1E8] p-0 text-xs">
          {payments.map((p: any) => (
            <div key={p._id} className="flex items-center justify-between px-4 py-3">
              <div>
                <p className="font-semibold text-[#2A1F29]">{p.paymentNumber}</p>
                <p className="text-[#746773]">
                  {p.verifiedUnits} units × ₹{p.ratePerUnit} • {formatDate(p.createdAt)}
                </p>
              </div>
              <div className="text-right">
                <p className="font-bold">{formatCurrency(p.amount)}</p>
                <StatusBadge status={p.status} />
              </div>
            </div>
          ))}
        </CardBody>
      </Card>
    </div>
  );
};

export const ArtisanProfilePortalPage: React.FC = () => {
  const { user } = useAuth();
  const { notify } = useToast();
  const qc = useQueryClient();
  const lang = user?.languagePreference || 'en';
  const t = ARTISAN_LABELS[lang];
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['artisan-profile-self'],
    queryFn: () => apiFetch<any>('/artisan-portal/profile'),
  });

  const queryMut = useMutation({
    mutationFn: () =>
      apiFetch('/artisan-portal/queries', {
        method: 'POST',
        body: JSON.stringify({ subject, message }),
      }),
    onSuccess: () => {
      notify('Work query sent to supervisor');
      setSubject('');
      setMessage('');
      qc.invalidateQueries({ queryKey: ['artisan-profile-self'] });
    },
  });

  const disputeMut = useMutation({
    mutationFn: (historyId: string) =>
      apiFetch(`/artisan-portal/ratings/${historyId}/dispute`, {
        method: 'POST',
        body: JSON.stringify({ disputeNote: 'Requesting supervisor review of batch delivery conditions' }),
      }),
    onSuccess: () => {
      notify('Rating dispute raised for review');
      qc.invalidateQueries({ queryKey: ['artisan-profile-self'] });
    },
  });

  if (isLoading) return <LoadingState />;
  if (error) return <ErrorState message={(error as Error).message} onRetry={refetch} />;

  const { artisan, skills, ratingHistory, queries } = data;

  return (
    <div className="space-y-4">
      <Card className="p-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-[#2A1F29]">{artisan.name}</h2>
            <p className="text-xs text-[#746773]">{artisan.artisanCode} • {artisan.location}</p>
          </div>
          <span className="inline-flex items-center gap-1 rounded-full bg-[#F7EDF6] px-3 py-1 text-sm font-bold text-[#8E2485]">
            <Award className="h-4 w-4" /> {artisan.currentRating}/100
          </span>
        </div>
        <div className="mt-3 flex flex-wrap gap-1.5">
          {skills.map((s: any) => (
            <span key={s._id} className="rounded bg-[#FAF7F2] border border-[#EAE1E8] px-2 py-0.5 text-xs">
              {s.skillName}
            </span>
          ))}
        </div>
      </Card>

      <Card>
        <CardHeader title={t.raiseQuery} />
        <CardBody>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              queryMut.mutate();
            }}
            className="space-y-2.5"
          >
            <input
              required
              placeholder={lang === 'ta' ? 'பொருள் / தலைப்பு' : 'Subject'}
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              className="w-full rounded-lg border border-[#EAE1E8] px-3 py-2 text-sm"
            />
            <textarea
              required
              rows={2}
              placeholder={
                lang === 'ta'
                  ? 'மூலப்பொருள், இலக்கு அல்லது ஊதியம் குறித்த கேள்வியை எழுதுங்கள்...'
                  : 'Describe raw material, target, or payment query...'
              }
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              className="w-full rounded-lg border border-[#EAE1E8] p-2.5 text-sm"
            />
            <Button type="submit" size="sm" className="w-full">
              <Send className="h-3.5 w-3.5" /> {t.raiseQuery}
            </Button>
          </form>
          {queries.length > 0 && (
            <div className="mt-3 space-y-2 border-t border-[#EAE1E8] pt-3 text-xs">
              {queries.map((q: any) => (
                <div key={q._id} className="rounded border border-[#EAE1E8] p-2">
                  <p className="font-semibold">{q.subject}</p>
                  <p className="text-[#746773]">{q.message}</p>
                </div>
              ))}
            </div>
          )}
        </CardBody>
      </Card>

      <Card>
        <CardHeader title={lang === 'ta' ? 'மதிப்பீட்டு வரலாறு' : 'Rating History'} />
        <CardBody className="space-y-2 text-xs">
          {ratingHistory.map((h: any) => (
            <div key={h._id} className="flex items-center justify-between rounded border border-[#EAE1E8] p-2.5">
              <div>
                <p className="font-semibold">{h.overallRating}/100</p>
                <p className="text-[#746773]">{h.reason}</p>
              </div>
              {h.disputeStatus === 'none' ? (
                <Button size="sm" variant="outline" onClick={() => disputeMut.mutate(h._id)}>
                  {lang === 'ta' ? 'மறுஆய்வு கோரு' : 'Raise Dispute'}
                </Button>
              ) : (
                <StatusBadge status={h.disputeStatus} />
              )}
            </div>
          ))}
        </CardBody>
      </Card>
    </div>
  );
};

export const ArtisanNotificationsPage: React.FC = () => {
  const { user } = useAuth();
  const { notify } = useToast();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const lang = user?.languagePreference || 'en';
  const isTa = lang === 'ta';

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['artisan-notifications-page', user?.id],
    queryFn: () => apiFetch<{ notifications: any[]; unreadCount: number }>('/notifications'),
    refetchInterval: 5000,
  });

  const markReadMut = useMutation({
    mutationFn: (id: string) => apiFetch(`/notifications/${id}/read`, { method: 'PATCH' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['artisan-notifications-page'] });
      qc.invalidateQueries({ queryKey: ['artisan-notifications-badge'] });
      qc.invalidateQueries({ queryKey: ['ai-task-reminders'] });
    },
  });

  const markAllMut = useMutation({
    mutationFn: () => apiFetch('/notifications/mark-all-read', { method: 'POST' }),
    onSuccess: () => {
      notify(isTa ? 'அனைத்து அறிவிப்புகளும் படித்ததாக குறிக்கப்பட்டது' : 'All notifications marked as read');
      qc.invalidateQueries({ queryKey: ['artisan-notifications-page'] });
      qc.invalidateQueries({ queryKey: ['artisan-notifications-badge'] });
      qc.invalidateQueries({ queryKey: ['ai-task-reminders'] });
    },
  });

  if (isLoading) return <LoadingState />;
  if (error) return <ErrorState message={(error as Error).message} onRetry={refetch} />;

  const notifications = data?.notifications || [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-bold text-[#2A1F29]">
            {isTa ? 'அறிவிப்புகள்' : 'Notifications'}
          </h1>
          <p className="text-xs text-[#746773]">
            {isTa
              ? 'பணி ஒதுக்கீடுகள், நினைவூட்டல்கள், தர ஆய்வு மற்றும் ஊதிய அறிவிப்புகள்'
              : 'Task assignments, completion reminders, quality alerts, and payment updates'}
          </p>
        </div>
        {notifications.length > 0 && (
          <Button size="sm" variant="outline" onClick={() => markAllMut.mutate()}>
            <CheckCheck className="h-3.5 w-3.5" />
            {isTa ? 'அனைத்தையும் படித்ததாக குறி' : 'Mark All Read'}
          </Button>
        )}
      </div>

      <Card>
        <CardBody className="divide-y divide-[#EAE1E8] p-0">
          {notifications.length === 0 ? (
            <div className="p-8 text-center">
              <Bell className="mx-auto h-7 w-7 text-[#C4B2C2]" />
              <p className="mt-2 text-xs text-[#746773]">
                {isTa ? 'புதிய அறிவிப்புகள் எதுவும் இல்லை.' : 'No notifications yet.'}
              </p>
            </div>
          ) : (
            notifications.map((n: any) => (
              <div
                key={n._id}
                className={`flex flex-wrap items-start justify-between gap-3 px-4 py-3.5 ${
                  n.isRead ? 'bg-white' : 'bg-[#F7EDF6]/45'
                }`}
              >
                <div className="flex items-start gap-2.5 min-w-0 flex-1">
                  <Bell
                    className={`mt-0.5 h-4 w-4 shrink-0 ${
                      n.type === 'delay' || n.type === 'quality_rejection'
                        ? 'text-[#C94D4D]'
                        : 'text-[#8E2485]'
                    }`}
                  />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <p className="text-xs font-semibold text-[#2A1F29]">{n.title}</p>
                      {!n.isRead && (
                        <span className="rounded-full bg-[#8E2485] px-1.5 py-0.5 text-[9px] font-semibold text-white">
                          {isTa ? 'புதியது' : 'New'}
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-xs text-[#5A4D58]">{n.message}</p>
                    <p className="mt-1 text-[10px] text-[#746773]">{formatDate(n.createdAt)}</p>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {n.link && (
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        if (!n.isRead) markReadMut.mutate(n._id);
                        navigate(n.link);
                      }}
                    >
                      {isTa ? 'திற' : 'Open'}
                    </Button>
                  )}
                  {!n.isRead && (
                    <Button size="sm" variant="ghost" onClick={() => markReadMut.mutate(n._id)}>
                      {isTa ? 'படித்தேன்' : 'Mark read'}
                    </Button>
                  )}
                </div>
              </div>
            ))
          )}
        </CardBody>
      </Card>
    </div>
  );
};
