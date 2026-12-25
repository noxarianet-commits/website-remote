(async () => {
  const {
    escapeHtml,
    initTheme,
    refreshIcons,
    showToast,
    confirmDialog,
    formatDate,
    formatDuration,
    renderSkeletonRows,
    renderEmptyState,
    renderErrorState,
    initSidebarShell,
    requireAdminAuth,
    connectRealtime,
  } = window.RemotsUI;

  initTheme();
  initSidebarShell('sessions');
  refreshIcons();

  const admin = await requireAdminAuth();
  if (!admin) return;

  const tbody = document.getElementById('sessionsTableBody');
  const countBadge = document.getElementById('activeSessionCount');
  let liveSessions = [];

  function updateDurations() {
    document.querySelectorAll('[data-started-at]').forEach((el) => {
      const started = new Date(el.dataset.startedAt).getTime();
      const sec = Math.max(0, Math.floor((Date.now() - started) / 1000));
      el.textContent = formatDuration(sec);
    });
  }

  async function loadSessions() {
    tbody.innerHTML = renderSkeletonRows(7, 4);
    try {
      const { sessions } = await window.RemotsApi.get('/sessions/active');
      liveSessions = sessions || [];
      countBadge.textContent = `${liveSessions.length} aktif`;

      if (liveSessions.length === 0) {
        tbody.innerHTML = `<tr><td colspan="7">${renderEmptyState('Tidak ada sesi remote aktif', 'Sesi berbagi layar antara perangkat Android yang sedang berlangsung akan tampil di sini secara real-time.')}</td></tr>`;
        refreshIcons();
        return;
      }

      tbody.innerHTML = liveSessions
        .map((s) => {
          const durationSec = Math.max(0, Math.floor((Date.now() - new Date(s.startedAt).getTime()) / 1000));
          return `
            <tr>
              <td class="mono" style="font-size:12px">${escapeHtml(s.id.slice(0, 14))}...</td>
              <td>
                <div style="font-weight:600">${escapeHtml(s.controller?.deviceName || 'Tidak diketahui')}</div>
                <div style="font-size:12px;color:var(--text-muted)">${escapeHtml(s.controller?.manufacturer || '')} ${escapeHtml(s.controller?.model || '')}</div>
              </td>
              <td>
                <div style="font-weight:600">${escapeHtml(s.target?.deviceName || 'Tidak diketahui')}</div>
                <div style="font-size:12px;color:var(--text-muted)">${escapeHtml(s.target?.manufacturer || '')} ${escapeHtml(s.target?.model || '')}</div>
              </td>
              <td class="mono" data-started-at="${escapeHtml(s.startedAt)}">${escapeHtml(formatDuration(durationSec))}</td>
              <td><span class="badge badge-success"><span class="badge-dot"></span>AKTIF</span></td>
              <td>${escapeHtml(formatDate(s.startedAt))}</td>
              <td>
                <button class="btn btn-danger btn-sm" data-end-id="${escapeHtml(s.id)}">Putuskan</button>
              </td>
            </tr>
          `;
        })
        .join('');
      refreshIcons();
    } catch (err) {
      tbody.innerHTML = `<tr><td colspan="7">${renderErrorState(err.message, 'retrySessionsBtn')}</td></tr>`;
      const retry = document.getElementById('retrySessionsBtn');
      if (retry) retry.onclick = loadSessions;
      refreshIcons();
    }
  }

  tbody.addEventListener('click', async (e) => {
    const btn = e.target.closest('button[data-end-id]');
    if (!btn) return;
    const sessionId = btn.dataset.endId;
    const ok = await confirmDialog({
      title: 'Hentikan Sesi Remote',
      message: 'Tindakan ini akan langsung menghentikan berbagi layar dan memutus kedua perangkat.',
      confirmText: 'Hentikan Sesi',
      danger: true,
    });
    if (!ok) return;

    try {
      await window.RemotsApi.post(`/sessions/${sessionId}/end`, { reason: 'Dihentikan oleh administrator' });
      showToast('Sesi dihentikan', 'warning');
      loadSessions();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  document.getElementById('refreshSessionsBtn').onclick = loadSessions;
  setInterval(updateDurations, 1000);

  connectRealtime({
    'session:started': () => loadSessions(),
    'session:ended': () => loadSessions(),
  });

  loadSessions();
})();
