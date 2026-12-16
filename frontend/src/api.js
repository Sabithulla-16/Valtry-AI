export const API_BASE_URL = (import.meta.env.VITE_API_URL || '').trim().replace(/\/+$/, '');

let accessToken = localStorage.getItem('valtry_access_token') || '';
let refreshToken = localStorage.getItem('valtry_refresh_token') || '';

export function getAccessToken() {
  return accessToken;
}

export function setTokens(access, refresh) {
  accessToken = access || '';
  refreshToken = refresh || '';
  if (access) localStorage.setItem('valtry_access_token', access);
  else localStorage.removeItem('valtry_access_token');
  if (refresh) localStorage.setItem('valtry_refresh_token', refresh);
  else localStorage.removeItem('valtry_refresh_token');
}

export function clearTokens() {
  setTokens('', '');
}

export async function api(path, options = {}) {
  const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
  if (accessToken) {
    headers['Authorization'] = `Bearer ${accessToken}`;
  }

  let response = await fetch(`${API_BASE_URL}/api/v1${path}`, { ...options, headers });

  if (response.status === 401 && refreshToken) {
    try {
      const refreshRes = await fetch(`${API_BASE_URL}/api/v1/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken })
      });
      const refreshData = await refreshRes.json();
      if (refreshData.success && refreshData.data?.accessToken) {
        setTokens(refreshData.data.accessToken, refreshData.data.refreshToken);
        headers['Authorization'] = `Bearer ${refreshData.data.accessToken}`;
        response = await fetch(`${API_BASE_URL}/api/v1${path}`, { ...options, headers });
      } else {
        clearTokens();
      }
    } catch {
      clearTokens();
    }
  }

  const json = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(json.error?.message || json.message || `Request failed (${response.status})`);
  }
  return json;
}
