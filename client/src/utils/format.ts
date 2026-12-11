export function formatCurrency(amount: number | undefined | null): string {
  const val = Number(amount || 0);
  return `₹${val.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
}

export function formatNumber(num: number | undefined | null): string {
  return Number(num || 0).toLocaleString('en-IN');
}

export function formatDate(dateInput: string | Date | undefined | null): string {
  if (!dateInput) return '—';
  const d = new Date(dateInput);
  if (Number.isNaN(d.getTime())) return '—';
  const isTa = typeof window !== 'undefined' && localStorage.getItem('kottrav_language') === 'ta';
  return d.toLocaleDateString(isTa ? 'ta-IN' : 'en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}
