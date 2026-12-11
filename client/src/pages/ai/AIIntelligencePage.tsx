import React, { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Sparkles, Send } from 'lucide-react';
import { apiFetch } from '../../services/api';
import { Card, CardBody, CardHeader } from '../../components/ui/Card';
import { StatusBadge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { LoadingState, ErrorState } from '../../components/common/StateViews';
import { formatCurrency, formatNumber } from '../../utils/format';

const SAMPLE_PROMPTS = [
  'How many orders are pending?',
  'Which orders are at risk of delay?',
  'Which artisans have the highest ratings?',
  'What materials should I purchase?',
  'How much production is completed?',
];

export const AIIntelligencePage: React.FC = () => {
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
          <h1 className="text-xl font-bold text-[#2A1F29]">AI Intelligence Centre</h1>
        </div>
        <p className="text-xs text-[#746773]">
          Grounded strictly in your organization's verified database records — zero fabricated estimates.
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
                className="flex items-center justify-between rounded-lg border border-[#EAE1E8] p-3"
              >
                <div>
                  <p className="font-semibold text-[#2A1F29]">{item.name}</p>
                  <p className="text-[#746773]">
                    Avail: {item.availableQuantity} {item.unit} • Upcoming Demand:{' '}
                    {item.upcomingOrderDemand} {item.unit}
                  </p>
                </div>
                <div className="text-right">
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

      {/* D. Demand Forecasting Baseline */}
      <Card>
        <CardHeader title="Demand Forecasting Foundation" subtitle={demandForecasting.note} />
        <CardBody className="grid grid-cols-1 gap-3 sm:grid-cols-3 text-xs">
          {demandForecasting.products.map((p: any) => (
            <div key={p.productName} className="rounded-lg border border-[#EAE1E8] p-3">
              <p className="font-semibold text-[#2A1F29]">{p.productName}</p>
              <p className="mt-1 text-[#746773]">
                Recorded Orders: {p.orderCount} ({formatNumber(p.totalOrdered)} units)
              </p>
              <p className="mt-1 font-semibold text-[#8E2485]">
                Next Cycle Baseline: {formatNumber(p.projectedNextCycleDemand)} units
              </p>
            </div>
          ))}
        </CardBody>
      </Card>
    </div>
  );
};
