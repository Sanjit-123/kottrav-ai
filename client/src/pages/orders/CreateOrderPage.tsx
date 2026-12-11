import React, { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { apiFetch } from '../../services/api';
import { useToast } from '../../context/ToastContext';
import { Breadcrumbs } from '../../components/common/Breadcrumbs';
import { Card, CardBody, CardHeader } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { formatCurrency } from '../../utils/format';

export const CreateOrderPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const initialType = searchParams.get('type') === 'bulk' ? 'bulk' : 'individual';
  const navigate = useNavigate();
  const { notify } = useToast();

  const [orderType, setOrderType] = useState<'individual' | 'bulk'>(initialType);
  const [customerId, setCustomerId] = useState('');
  const [productId, setProductId] = useState('');
  const [quantity, setQuantity] = useState(initialType === 'bulk' ? 1000 : 25);
  const [unitPrice, setUnitPrice] = useState<string>('');
  const [deliveryDeadline, setDeliveryDeadline] = useState(
    new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10)
  );
  const [deliveryLocation, setDeliveryLocation] = useState('');
  const [specifications, setSpecifications] = useState('');
  const [qualityRequirements, setQualityRequirements] = useState('AQL 2.5 Standard Inspection');
  const [packagingRequirements, setPackagingRequirements] = useState('Standard Export Cartons');
  const [paymentTerms, setPaymentTerms] = useState('30% Advance, 70% on Dispatch');
  const [advancePaymentRequired, setAdvancePaymentRequired] = useState(0);
  const [specialInstructions, setSpecialInstructions] = useState('');

  const { data: custData } = useQuery({
    queryKey: ['customers-all'],
    queryFn: () => apiFetch<{ customers: any[] }>('/customers'),
  });
  const { data: prodData } = useQuery({
    queryKey: ['products-all'],
    queryFn: () => apiFetch<{ products: any[] }>('/inventory/products'),
  });

  const customers = custData?.customers || [];
  const products = prodData?.products || [];
  const selectedProduct = products.find((p) => p._id === productId) || products[0];
  const activeProductId = productId || selectedProduct?._id || '';
  const activeCustomerId = customerId || customers[0]?._id || '';
  const effectiveUnitPrice = unitPrice !== '' ? Number(unitPrice) : selectedProduct?.unitPrice || 0;

  const createMut = useMutation({
    mutationFn: (payload: any) =>
      apiFetch<{ order: any }>('/orders', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onSuccess: (res) => {
      notify(`Order ${res.order.orderNumber} created`);
      navigate(`/orders/${res.order._id}`);
    },
    onError: (err: any) => notify(err.message, 'error'),
  });

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    createMut.mutate({
      orderType,
      customerId: activeCustomerId,
      productId: activeProductId,
      quantity: Number(quantity),
      unitPrice: effectiveUnitPrice,
      deliveryDeadline,
      deliveryLocation:
        deliveryLocation ||
        customers.find((c) => c._id === activeCustomerId)?.address ||
        'Primary Hub',
      specifications,
      qualityRequirements,
      packagingRequirements,
      paymentTerms,
      advancePaymentRequired: Number(advancePaymentRequired),
      specialInstructions,
    });
  };

  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <Breadcrumbs items={[{ label: 'Orders', to: '/orders' }, { label: 'Create Order' }]} />
      <h1 className="text-xl font-bold text-[#2A1F29]">Create Manufacturing Order</h1>

      <Card>
        <CardHeader title="Order Configuration" subtitle="Supports Individual & Enterprise Bulk Workflows" />
        <CardBody>
          <form onSubmit={submit} className="space-y-4">
            <div className="grid grid-cols-2 gap-2 rounded-lg border border-[#EAE1E8] bg-[#FAF7F2] p-1">
              <button
                type="button"
                onClick={() => {
                  setOrderType('individual');
                  setQuantity(25);
                }}
                className={`rounded-md py-2 text-xs font-semibold ${
                  orderType === 'individual' ? 'bg-white text-[#8E2485] shadow-sm' : 'text-[#746773]'
                }`}
              >
                Individual Customer Order
              </button>
              <button
                type="button"
                onClick={() => {
                  setOrderType('bulk');
                  setQuantity(2500);
                }}
                className={`rounded-md py-2 text-xs font-semibold ${
                  orderType === 'bulk' ? 'bg-white text-[#8E2485] shadow-sm' : 'text-[#746773]'
                }`}
              >
                Enterprise Bulk Order
              </button>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="text-xs font-medium">Customer / Enterprise Client *</label>
                <select
                  value={activeCustomerId}
                  onChange={(e) => setCustomerId(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#EAE1E8] px-3 py-2 text-sm"
                >
                  {customers.map((c) => (
                    <option key={c._id} value={c._id}>
                      {c.name} ({c.type})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs font-medium">Product *</label>
                <select
                  value={activeProductId}
                  onChange={(e) => setProductId(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#EAE1E8] px-3 py-2 text-sm"
                >
                  {products.map((p) => (
                    <option key={p._id} value={p._id}>
                      {p.name} ({p.sku}) — ₹{p.unitPrice}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs font-medium">Total Quantity *</label>
                <input
                  type="number"
                  min={1}
                  required
                  value={quantity}
                  onChange={(e) => setQuantity(Number(e.target.value))}
                  className="mt-1 w-full rounded-lg border border-[#EAE1E8] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="text-xs font-medium">Unit Selling Price (₹)</label>
                <input
                  type="number"
                  min={0}
                  value={unitPrice !== '' ? unitPrice : selectedProduct?.unitPrice || ''}
                  onChange={(e) => setUnitPrice(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#EAE1E8] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="text-xs font-medium">Delivery Deadline *</label>
                <input
                  type="date"
                  required
                  value={deliveryDeadline}
                  onChange={(e) => setDeliveryDeadline(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#EAE1E8] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="text-xs font-medium">Delivery Location *</label>
                <input
                  required
                  placeholder="City / Warehouse / Port"
                  value={deliveryLocation}
                  onChange={(e) => setDeliveryLocation(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#EAE1E8] px-3 py-2 text-sm"
                />
              </div>
            </div>

            {orderType === 'bulk' && (
              <div className="grid grid-cols-1 gap-4 rounded-lg border border-[#EAE1E8] bg-[#FAF7F2] p-4 sm:grid-cols-2">
                <div>
                  <label className="text-xs font-medium">Product Specifications</label>
                  <input
                    value={specifications}
                    onChange={(e) => setSpecifications(e.target.value)}
                    placeholder="Dimensions, finish, dye specs"
                    className="mt-1 w-full rounded-lg border border-[#EAE1E8] bg-white px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="text-xs font-medium">Quality Requirements</label>
                  <input
                    value={qualityRequirements}
                    onChange={(e) => setQualityRequirements(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-[#EAE1E8] bg-white px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="text-xs font-medium">Packaging Requirements</label>
                  <input
                    value={packagingRequirements}
                    onChange={(e) => setPackagingRequirements(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-[#EAE1E8] bg-white px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="text-xs font-medium">Payment Terms & Advance (₹)</label>
                  <div className="mt-1 grid grid-cols-2 gap-2">
                    <input
                      value={paymentTerms}
                      onChange={(e) => setPaymentTerms(e.target.value)}
                      className="rounded-lg border border-[#EAE1E8] bg-white px-2.5 py-2 text-xs"
                    />
                    <input
                      type="number"
                      min={0}
                      value={advancePaymentRequired}
                      onChange={(e) => setAdvancePaymentRequired(Number(e.target.value))}
                      placeholder="Advance ₹"
                      className="rounded-lg border border-[#EAE1E8] bg-white px-2.5 py-2 text-xs"
                    />
                  </div>
                </div>
                <div className="sm:col-span-2">
                  <label className="text-xs font-medium">Special Instructions</label>
                  <textarea
                    rows={2}
                    value={specialInstructions}
                    onChange={(e) => setSpecialInstructions(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-[#EAE1E8] bg-white px-3 py-2 text-sm"
                  />
                </div>
              </div>
            )}

            {selectedProduct && (
              <div className="rounded-lg border border-[#EAE1E8] bg-[#F7EDF6]/60 p-4 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-[#8E2485]">
                    Estimated Order Total: {formatCurrency(effectiveUnitPrice * quantity)}
                  </span>
                  <span className="text-[#746773]">
                    Required Skills: {(selectedProduct.requiredSkills || []).join(', ') || 'General'}
                  </span>
                </div>
                {selectedProduct.billOfMaterials?.length > 0 && (
                  <p className="mt-1.5 text-[#746773]">
                    Estimated Raw Materials:{' '}
                    {selectedProduct.billOfMaterials
                      .map(
                        (b: any) =>
                          `${b.materialName}: ${(b.quantityPerUnit * quantity).toFixed(1)} ${b.unit}`
                      )
                      .join(' • ')}
                  </p>
                )}
              </div>
            )}

            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => navigate('/orders')}>
                Cancel
              </Button>
              <Button type="submit" disabled={createMut.isPending || !activeCustomerId || !activeProductId}>
                {createMut.isPending ? 'Creating...' : 'Create Order'}
              </Button>
            </div>
          </form>
        </CardBody>
      </Card>
    </div>
  );
};
