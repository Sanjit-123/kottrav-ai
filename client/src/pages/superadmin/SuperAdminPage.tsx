import React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Navigate, useNavigate } from 'react-router-dom';
import { Building2, Users, ShoppingBag, IndianRupee, Eye } from 'lucide-react';
import { apiFetch, setSelectedTenantId } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { KPICard } from '../../components/common/KPICard';
import { Card, CardBody, CardHeader } from '../../components/ui/Card';
import { StatusBadge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { LoadingState, ErrorState } from '../../components/common/StateViews';
import { formatCurrency } from '../../utils/format';
import { useLanguage } from '../../utils/i18n';

export const SuperAdminPage: React.FC = () => {
  const { user } = useAuth();
  const { notify } = useToast();
  const { t, isTa } = useLanguage();
  const navigate = useNavigate();
  const qc = useQueryClient();

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['platform-overview', user?.id],
    queryFn: () => apiFetch<any>('/organizations/platform/overview'),
    enabled: user?.role === 'super_admin',
  });

  if (user && user.role !== 'super_admin') {
    if (user.role === 'artisan') return <Navigate to="/artisan/home" replace />;
    if (['cluster_head', 'manager', 'supervisor'].includes(user.role)) {
      return <Navigate to="/workforce-analytics" replace />;
    }
    return <Navigate to="/dashboard" replace />;
  }

  const statusMut = useMutation({
    mutationFn: ({ id, status, subscriptionTier }: any) =>
      apiFetch(`/organizations/platform/organizations/${id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status, subscriptionTier }),
      }),
    onSuccess: () => {
      notify('Organization governance updated');
      qc.invalidateQueries({ queryKey: ['platform-overview'] });
    },
    onError: (err: any) => notify(err.message, 'error'),
  });

  if (isLoading) return <LoadingState message="Loading platform analytics..." />;
  if (error) return <ErrorState message={(error as Error).message} onRetry={refetch} />;

  const summary = data.summary;
  const orgs = data.organizations || [];

  const enterWorkspace = (orgId: string) => {
    setSelectedTenantId(orgId);
    navigate('/dashboard');
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-[#2A1F29]">{t('Platform Super Admin Console')}</h1>
        <p className="text-xs text-[#746773]">
          {t('Monitor registered manufacturing organizations, cluster performance, and subscriptions.')}
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KPICard
          title="Registered Organizations"
          value={summary.totalOrganizations}
          subtitle={
            isTa
              ? `${summary.approvedOrganizations} செயல் / ${summary.suspendedOrganizations} இடைநிறுத்தம்`
              : `${summary.approvedOrganizations} active / ${summary.suspendedOrganizations} suspended`
          }
          icon={<Building2 className="h-5 w-5" />}
        />
        <KPICard
          title="Platform Artisans"
          value={summary.totalArtisans}
          subtitle={
            isTa
              ? `மொத்த தள கணக்குகள்: ${summary.totalUsers}`
              : `${summary.totalUsers} total platform accounts`
          }
          icon={<Users className="h-5 w-5" />}
        />
        <KPICard
          title="Total Orders Managed"
          value={summary.totalOrders}
          icon={<ShoppingBag className="h-5 w-5" />}
        />
        <KPICard
          title="Platform GMV"
          value={formatCurrency(summary.totalPlatformRevenue)}
          icon={<IndianRupee className="h-5 w-5" />}
          accent="success"
        />
      </div>

      <Card>
        <CardHeader
          title="Registered Manufacturing Organizations"
          subtitle="Approve, suspend, configure tiers, or inspect isolated tenant workspaces"
        />
        <CardBody className="overflow-x-auto p-0">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-[#EAE1E8] bg-[#FAF7F2] text-xs font-semibold uppercase text-[#746773]">
              <tr>
                <th className="px-4 py-3">Organization</th>
                <th className="px-4 py-3">Category & Location</th>
                <th className="px-4 py-3">Cluster Metrics</th>
                <th className="px-4 py-3">Subscription</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EAE1E8]">
              {orgs.map((org: any) => (
                <tr key={org._id} className="hover:bg-[#FDFBF7]">
                  <td className="px-4 py-3">
                    <p className="font-semibold text-[#2A1F29]">{org.name}</p>
                    <p className="text-xs text-[#746773]">{org.contactEmail}</p>
                  </td>
                  <td className="px-4 py-3">
                    <p className="text-xs font-medium text-[#2A1F29]">{org.manufacturingCategory}</p>
                    <p className="text-xs text-[#746773]">{org.location}</p>
                  </td>
                  <td className="px-4 py-3 text-xs">
                    <p>
                      {org.metrics.artisanCount} artisans (avg {org.metrics.avgArtisanRating}/100)
                    </p>
                    <p className="text-[#746773]">
                      {org.metrics.orderCount} orders • {formatCurrency(org.metrics.totalRevenue)}
                    </p>
                  </td>
                  <td className="px-4 py-3">
                    <select
                      value={org.subscriptionTier}
                      onChange={(e) =>
                        statusMut.mutate({
                          id: org._id,
                          status: org.status,
                          subscriptionTier: e.target.value,
                        })
                      }
                      className="rounded border border-[#EAE1E8] bg-white px-2 py-1 text-xs capitalize"
                    >
                      <option value="starter">Starter</option>
                      <option value="growth">Growth</option>
                      <option value="enterprise">Enterprise</option>
                    </select>
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge status={org.status} />
                  </td>
                  <td className="px-4 py-3 text-right space-x-2 whitespace-nowrap">
                    <Button size="sm" variant="outline" onClick={() => enterWorkspace(org._id)}>
                      <Eye className="h-3.5 w-3.5" /> Inspect
                    </Button>
                    {org.status !== 'approved' ? (
                      <Button
                        size="sm"
                        onClick={() => statusMut.mutate({ id: org._id, status: 'approved' })}
                      >
                        Approve
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        variant="danger"
                        onClick={() => statusMut.mutate({ id: org._id, status: 'suspended' })}
                      >
                        Suspend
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
