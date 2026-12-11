export const API_BASE = (import.meta.env.VITE_API_URL || '/api').replace(/\/$/, '');

export function getStoredToken(): string | null {
  return localStorage.getItem('kottrav_token');
}

export function setStoredToken(token: string | null): void {
  if (token) localStorage.setItem('kottrav_token', token);
  else localStorage.removeItem('kottrav_token');
}

export function getSelectedTenantId(): string | null {
  return localStorage.getItem('kottrav_tenant_id');
}

export function setSelectedTenantId(orgId: string | null): void {
  if (orgId) localStorage.setItem('kottrav_tenant_id', orgId);
  else localStorage.removeItem('kottrav_tenant_id');
}

export async function apiFetch<T = any>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const token = getStoredToken();
  const tenantId = getSelectedTenantId();

  const headers: Record<string, string> = {
    ...(options.headers as Record<string, string>),
  };

  if (!(options.body instanceof FormData)) {
    headers['Content-Type'] = headers['Content-Type'] || 'application/json';
  }
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  if (tenantId) {
    headers['x-organization-id'] = tenantId;
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });

  const text = await res.text();
  let data: any = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { error: text };
  }

  if (!res.ok) {
    const details =
      Array.isArray(data?.details) && data.details.length > 0
        ? `: ${data.details.map((d: any) => `${d.path}: ${d.message}`).join(', ')}`
        : '';
    throw new Error((data?.error || `Request failed (${res.status})`) + details);
  }

  return data as T;
}

export async function downloadCsv(dataset: string, queryString = '', filename?: string): Promise<void> {
  const token = getStoredToken();
  const tenantId = getSelectedTenantId();
  const urlPath = dataset === 'cluster-artisans'
    ? `/analytics/cluster/export${queryString ? `?${queryString}` : ''}`
    : `/analytics/export/${dataset}${queryString ? `?${queryString}` : ''}`;

  const res = await fetch(`${API_BASE}${urlPath}`, {
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(tenantId ? { 'x-organization-id': tenantId } : {}),
    },
  });
  if (!res.ok) throw new Error('Failed to export CSV');
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename || `kottrav-${dataset}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
