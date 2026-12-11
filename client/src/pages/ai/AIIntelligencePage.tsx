import React, { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Sparkles, Send } from 'lucide-react';
import { apiFetch } from '../../services/api';
import { Card, CardBody, CardHeader } from '../../components/ui/Card';
import { StatusBadge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { LoadingState, ErrorState } from '../../components/common/StateViews';
import { formatCurrency, formatNumber } from '../../utils/format';
import { useLanguage } from '../../utils/i18n';

const SAMPLE_PROMPTS = [
  'How many orders are pending?',
  'Which orders are at risk of delay?',
  'Which artisans have the highest ratings?',
  'What materials should I purchase?',
  'How much production is completed?',
];

export const AIIntelligencePage: React.FC = () => {
  const { t } = useLanguage();
  const [question, setQuestion] = useState('');
  const [messages, setMessages] = useState<{ role: 'user' | 'assistant'; text: string }[]>([
    {
      role: 'assistant',
      text: 'Ask me about your live Kottrav.ai ERP records — pending orders, deadline risks, top-rated artisans, procurement needs, or production progress.',
    },
  ]);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['ai-intelligence'],
    queryFn: () => apiFetch<any>('/ai/intelligence'),
  });

  const askMut = useMutation({
    mutationFn: (q: string) =>
      apiFetch<any>('/ai/chat', {
        method: 'POST',
        body: JSON.stringify({ question: q }),
      }),
    onSuccess: (res) => {
      setMessages((prev) => [...prev, { role: 'assistant', text: res.answer }]);
    },
    onError: (err: any) => {
      setMessages((prev) => [
        ...prev,
        { role: 'assistant', text: err.message || 'Unable to process AI query.' },
      ]);
    },
  });

  const sendQuestion = (qText: string) => {
    const trimmed = qText.trim();
    if (!trimmed) return;
    setMessages((prev) => [...prev, { role: 'user', text: trimmed }]);
    setQuestion('');
    askMut.mutate(trimmed);
  };

  if (isLoading) return <LoadingState message="Analyzing organization telemetry..." />;
  if (error) return <ErrorState message={(error as Error).message} onRetry={refetch} />;

  const { inventoryIntelligence, productionIntelligence, demandForecasting } = data;

  return (
    <div className="space-y-5">
      <div>
        <div className="flex items-center gap-2">
          <Sparkles className="h-5 w-5 text-[#8E2485]" />
          <h1 className="text-xl font-bold text-[#2A1F29]">{t('AI Intelligence Centre')}</h1>
        </div>
        <p className="text-xs text-[#746773]">
          {t(
            "Grounded strictly in your organization's verified database records — zero fabricated estimates.",
            'உங்கள் நிறுவனத்தின் சரிபார்க்கப்பட்ட தரவுத்தள பதிவுகளை மட்டுமே அடிப்படையாகக் கொண்டது.'
          )}
        </p>
      </div>

      {/* A. AI Business Assistant */}
      <Card>
        <CardHeader
          title="AI Business Assistant"
          subtitle="Authenticated organization-scoped ERP query engine"
        />
        <CardBody className="space-y-4">
          <div className="flex flex-wrap gap-1.5">
            {SAMPLE_PROMPTS.map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => sendQuestion(p)}
                className="rounded-full border border-[#EAE1E8] bg-[#FAF7F2] px-3 py-1 text-xs text-[#8E2485] hover:bg-[#F7EDF6]"
              >
                {p}
              </button>
            ))}
          </div>

          <div className="max-h-72 space-y-2.5 overflow-y-auto rounded-lg border border-[#EAE1E8] bg-[#FAF7F2] p-4">
            {messages.map((m, idx) => (
              <div
                key={idx}
                className={`max-w-2xl rounded-lg px-3.5 py-2.5 text-xs ${
                  m.role === 'user'
                    ? 'ml-auto bg-[#8E2485] text-white'
                    : 'bg-white border border-[#EAE1E8] text-[#2A1F29]'
                }`}
              >
                {m.text}
              </div>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendQuestion(question);
            }}
            className="flex gap-2"
          >
            <input
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Ask about orders, inventory shortages, artisan ratings, or costs..."
              className="flex-1 rounded-lg border border-[#EAE1E8] px-3 py-2 text-sm focus:border-[#8E2485] focus:outline-none"
            />
            <Button type="submit" disabled={askMut.isPending}>
              <Send className="h-4 w-4" /> Ask
            </Button>
          </form>
        </CardBody>
      </Card>

      {/* B & C: Inventory & Production Intelligence */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title="Inventory Intelligence" subtitle="Shortage prediction & procurement sizing" />
          <CardBody className="space-y-2.5 text-xs">
            {inventoryIntelligence.map((item: any) => (
              <div
                key={item.rawMaterialId}
                className="flex items-start justify-between gap-3 rounded-lg border border-[#EAE1E8] p-3"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-semibold text-[#2A1F29]">{item.name}</p>
                    {item.unusualWastage && (
                      <span className="rounded bg-[#FDF1F1] px-1.5 py-0.5 text-[10px] font-semibold text-[#A93535]">
                        Wastage +{item.wastagePct}% vs BOM
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-[#746773]">
                    Avail: {item.availableQuantity} {item.unit} • Upcoming Demand:{' '}
                    {item.upcomingOrderDemand} {item.unit}
                    {item.estimatedDaysRemaining !== null ? ` • ~${item.estimatedDaysRemaining}d runway` : ''}
                  </p>
                  {item.advisory && (
                    <p className="mt-1 text-[11px] text-[#5A4D58]">{item.advisory}</p>
                  )}
                </div>
                <div className="shrink-0 text-right">
                  <StatusBadge
                    status={item.riskLevel === 'healthy' ? 'reserved' : 'shortage'}
                    label={item.riskLevel}
                  />
                  {item.recommendedPurchaseQty > 0 && (
                    <p className="mt-1 font-medium text-[#C94D4D]">
                      Buy {item.recommendedPurchaseQty} {item.unit} ({formatCurrency(item.estimatedPurchaseCost)})
                    </p>
                  )}
                </div>
              </div>
            ))}
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="Production Intelligence"
            subtitle={`Cluster Capacity Utilization: ${productionIntelligence.utilizationPercent}%`}
          />
          <CardBody className="space-y-3 text-xs">
            <div className="rounded-lg bg-[#FAF7F2] p-3">
              <p className="font-semibold text-[#2A1F29]">
                Available Capacity: {formatNumber(productionIntelligence.availableCapacity)} /{' '}
                {formatNumber(productionIntelligence.totalCapacity)} units
              </p>
            </div>
            {productionIntelligence.atRiskOrders.length === 0 ? (
              <p className="text-[#249A57]">No orders flagged with high deadline or shortage risk.</p>
            ) : (
              productionIntelligence.atRiskOrders.map((r: any) => (
                <div key={r.orderId} className="flex items-center justify-between rounded border border-[#F2DFB6] bg-[#FDF6E9]/50 p-2.5">
                  <div>
                    <p className="font-semibold">{r.orderNumber}</p>
                    <p className="text-[#746773]">
                      {r.daysLeft} days left • {r.completionPct}% produced • Material: {r.materialStatus}
                    </p>
                  </div>
                  <StatusBadge status={r.risk === 'high' ? 'shortage' : 'pending'} label={`${r.risk} risk`} />
                </div>
              ))
            )}
          </CardBody>
        </Card>
      </div>

      {/* D. Demand Forecasting & Production Recommendations */}
      <Card>
        <CardHeader
          title="Demand Forecasting & AI Production Plan"
          subtitle={demandForecasting.note}
        />
        <CardBody className="overflow-x-auto p-0">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#EAE1E8] bg-[#FAF7F2] uppercase text-[#746773]">
              <tr>
                <th className="px-4 py-2.5">Product</th>
                <th className="px-4 py-2.5 text-right">Historical Orders</th>
                <th className="px-4 py-2.5 text-right">Active Batch Pipeline</th>
                <th className="px-4 py-2.5 text-right">Predicted Demand</th>
                <th className="px-4 py-2.5">AI Recommendation</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EAE1E8]">
              {demandForecasting.products.map((p: any) => (
                <tr key={p.productName}>
                  <td className="px-4 py-2.5 font-semibold text-[#2A1F29]">
                    {p.productName} {p.sku ? <span className="font-normal text-[#746773]">({p.sku})</span> : null}
                  </td>
                  <td className="px-4 py-2.5 text-right tabular-nums">
                    {formatNumber(p.totalOrdered)} units ({p.orderCount})
                  </td>
                  <td className="px-4 py-2.5 text-right tabular-nums text-[#746773]">
                    {formatNumber(p.activeProductionBuffer ?? 0)} units
                  </td>
                  <td className="px-4 py-2.5 text-right font-semibold text-[#8E2485] tabular-nums">
                    {formatNumber(p.projectedNextCycleDemand)} units
                  </td>
                  <td className="px-4 py-2.5">
                    <span
                      className={`inline-flex rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                        (p.recommendedProduceQty ?? 0) > 0
                          ? 'bg-[#F7EDF6] text-[#8E2485]'
                          : 'bg-[#EEF9F3] text-[#1E7E47]'
                      }`}
                    >
                      {p.recommendation || `Produce ${formatNumber(p.projectedNextCycleDemand)} units`}
                    </span>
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
