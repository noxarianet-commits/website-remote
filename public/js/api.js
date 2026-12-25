(() => {
  const { API_BASE_URL } = window.REMOTS_CONFIG;
  let refreshPromise = null;

  async function refreshSession() {
    if (!refreshPromise) {
      refreshPromise = fetch(`${API_BASE_URL}/auth/refresh`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
      })
        .then((res) => res.ok)
        .catch(() => false)
        .finally(() => {
          refreshPromise = null;
        });
    }
    return refreshPromise;
  }

  async function request(path, options = {}, retryOn401 = true) {
    const config = {
      method: options.method || 'GET',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        ...(options.headers || {}),
      },
      ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
    };

    const res = await fetch(`${API_BASE_URL}${path}`, config);

    if (res.status === 401 && retryOn401 && !path.startsWith('/auth/login') && !path.startsWith('/auth/refresh')) {
      const refreshed = await refreshSession();
      if (refreshed) {
        return request(path, options, false);
      }
      if (!window.location.pathname.endsWith('/login.html')) {
        window.location.href = '/login.html';
      }
      throw new Error('Session expired');
    }

    const payload = await res.json().catch(() => ({}));
    if (!res.ok || payload.success === false) {
      const message = payload?.error?.message || `Request failed (${res.status})`;
      const err = new Error(message);
      err.status = res.status;
      err.code = payload?.error?.code;
      err.details = payload?.error?.details;
      throw err;
    }

    return payload.data;
  }

  window.RemotsApi = {
    get: (path) => request(path, { method: 'GET' }),
    post: (path, body) => request(path, { method: 'POST', body }),
    patch: (path, body) => request(path, { method: 'PATCH', body }),
    delete: (path) => request(path, { method: 'DELETE' }),
  };
})();
