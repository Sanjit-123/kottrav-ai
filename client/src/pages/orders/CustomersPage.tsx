import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { apiFetch } from '../../services/api';
import { useToast } from '../../context/ToastContext';
import { Card, CardBody, CardHeader } from '../../components/ui/Card';
import { DataTable, Column } from '../../components/ui/DataTable';
import { StatusBadge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Modal';
import { LoadingState, ErrorState } from '../../components/common/StateViews';

export const CustomersPage: React.FC = () => {
  const { notify } = useToast();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({
    name: '',
    type: 'corporate',
    contactPerson: '',
    email: '',
    phone: '',
    address: '',
    city: '',
    state: '',
    gstNumber: '',
  });

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['customers'],
    queryFn: () => apiFetch<{ customers: any[] }>('/customers'),
  });

  const createMut = useMutation({
    mutationFn: () =>
      apiFetch('/customers', { method: 'POST', body: JSON.stringify(form) }),
    onSuccess: () => {
      notify('Customer added');
      setOpen(false);
      setForm({
        name: '',
        type: 'corporate',
        contactPerson: '',
        email: '',
        phone: '',
        address: '',
        city: '',
        state: '',
        gstNumber: '',
      });
      qc.invalidateQueries({ queryKey: ['customers'] });
    },
    onError: (err: any) => notify(err.message, 'error'),
  });

  if (isLoading) return <LoadingState />;
  if (error) return <ErrorState message={(error as Error).message} onRetry={refetch} />;

  const columns: Column<any>[] = [
    {
      key: 'name',
      header: 'Client Name',
      render: (r) => (
        <div>
          <p className="font-semibold text-[#2A1F29]">{r.name}</p>
          <p className="text-xs text-[#746773]">{r.contactPerson || '—'}</p>
        </div>
      ),
    },
    {
      key: 'type',
      header: 'Segment',
      render: (r) => <StatusBadge status="confirmed" label={r.type} />,
    },
    { key: 'phone', header: 'Contact', render: (r) => <span className="text-xs">{r.phone}</span> },
    {
      key: 'location',
      header: 'Location',
      render: (r) => (
        <span className="text-xs text-[#746773]">
          {[r.city, r.state].filter(Boolean).join(', ') || r.address}
        </span>
      ),
    },
    { key: 'gst', header: 'GST', render: (r) => <span className="text-xs">{r.gstNumber || '—'}</span> },
  ];

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-[#2A1F29]">Enterprise Clients & Customers</h1>
          <p className="text-xs text-[#746773]">
            Manage retail, wholesale, corporate, e-commerce, government, and exporter accounts.
          </p>
        </div>
        <Button size="sm" onClick={() => setOpen(true)}>
          <Plus className="h-4 w-4" /> Add Customer
        </Button>
      </div>

      <Card>
        <CardHeader title="Customer Directory" />
        <CardBody>
          <DataTable
            data={data?.customers || []}
            columns={columns}
            searchPlaceholder="Search clients..."
            searchFilter={(r, q) =>
              r.name.toLowerCase().includes(q) || r.type.toLowerCase().includes(q)
            }
          />
        </CardBody>
      </Card>

      <Modal open={open} onClose={() => setOpen(false)} title="Register Customer / Enterprise Client">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createMut.mutate();
          }}
          className="grid grid-cols-1 gap-3 sm:grid-cols-2"
        >
          <div>
            <label className="text-xs font-medium">Organization / Customer Name *</label>
            <input
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="mt-1 w-full rounded-lg border border-[#EAE1E8] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="text-xs font-medium">Customer Segment *</label>
            <select
              value={form.type}
              onChange={(e) => setForm({ ...form, type: e.target.value })}
              className="mt-1 w-full rounded-lg border border-[#EAE1E8] px-3 py-2 text-sm"
            >
              <option value="individual">Individual</option>
              <option value="retail">Retail Business</option>
              <option value="wholesaler">Wholesaler</option>
              <option value="corporate">Corporate Organization</option>
              <option value="ecommerce">E-Commerce Company</option>
              <option value="government">Government Organization</option>
              <option value="exporter">Exporter</option>
            </select>
          </div>
          <div>
            <label className="text-xs font-medium">Contact Person</label>
            <input
              value={form.contactPerson}
              onChange={(e) => setForm({ ...form, contactPerson: e.target.value })}
              className="mt-1 w-full rounded-lg border border-[#EAE1E8] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="text-xs font-medium">Phone *</label>
            <input
              required
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              className="mt-1 w-full rounded-lg border border-[#EAE1E8] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="text-xs font-medium">Email</label>
            <input
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              className="mt-1 w-full rounded-lg border border-[#EAE1E8] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="text-xs font-medium">GST Number</label>
            <input
              value={form.gstNumber}
              onChange={(e) => setForm({ ...form, gstNumber: e.target.value })}
              className="mt-1 w-full rounded-lg border border-[#EAE1E8] px-3 py-2 text-sm"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="text-xs font-medium">Address *</label>
            <input
              required
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
              className="mt-1 w-full rounded-lg border border-[#EAE1E8] px-3 py-2 text-sm"
            />
          </div>
          <div className="sm:col-span-2 flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={createMut.isPending}>Save Customer</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
