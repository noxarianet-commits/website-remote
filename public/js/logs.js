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
  initSidebarShell('logs');
  refreshIcons();

  const admin = await requireAdminAuth();
  if (!admin) return;

  const tbody = document.getElementById('logsTableBody');
  const searchInput = document.getElementById('logSearchInput');
  const pageInfo = document.getElementById('logsPaginationInfo');
  const prevBtn = document.getElementById('prevLogsBtn');
  const nextBtn = document.getElementById('nextLogsBtn');

  let state = { page: 1, limit: 20, search: '', totalPages: 1 };

  function approvalBadge(status) {
    if (status === 'ACCEPTED') return '<span class="badge badge-success">DISETUJUI</span>';
    if (status === 'REJECTED') return '<span class="badge badge-danger">DITOLAK</span>';
    if (status === 'EXPIRED') return '<span class="badge badge-warning">KEDALUWARSA</span>';
    if (status === 'CANCELLED') return '<span class="badge badge-neutral">DIBATALKAN</span>';
    return `<span class="badge badge-neutral">${escapeHtml(status)}</span>`;
  }

  async function loadLogs() {
    tbody.innerHTML = renderSkeletonRows(7, 6);
    try {
      const qs = new URLSearchParams({
        page: String(state.page),
        limit: String(state.limit),
        ...(state.search ? { search: state.search } : {}),
      });
      const data = await window.RemotsApi.get(`/logs/connections?${qs.toString()}`);
      const logs = data.logs || [];
      state.totalPages = data.pagination.totalPages || 1;

      pageInfo.textContent = `Halaman ${data.pagination.page} dari ${state.totalPages} (${data.pagination.total} catatan)`;
      prevBtn.disabled = state.page <= 1;
      nextBtn.disabled = state.page >= state.totalPages;

      if (logs.length === 0) {
        tbody.innerHTML = `<tr><td colspan="7">${renderEmptyState('Belum ada log koneksi', 'Log tercatat setiap kali perangkat meminta atau menyelesaikan sesi remote.')}</td></tr>`;
        refreshIcons();
        return;
      }

      tbody.innerHTML = logs
        .map(
          (l) => `
          <tr>
            <td>
              <div style="font-weight:600">${escapeHtml(l.controller?.deviceName || 'Tidak diketahui')}</div>
              <div style="font-size:12px;color:var(--text-muted)">${escapeHtml(l.controller?.model || '')}</div>
            </td>
            <td>
              <div style="font-weight:600">${escapeHtml(l.target?.deviceName || 'Tidak diketahui')}</div>
              <div style="font-size:12px;color:var(--text-muted)">${escapeHtml(l.target?.model || '')}</div>
            </td>
            <td>${escapeHtml(formatDate(l.startedAt))}</td>
            <td>${approvalBadge(l.approvalStatus)}</td>
            <td class="mono">${escapeHtml(formatDuration(l.durationSeconds))}</td>
            <td><span class="badge badge-neutral">${escapeHtml(l.result)}</span></td>
            <td><button type="button" class="btn btn-outline-danger btn-sm" data-delete-conn-log="${escapeHtml(l.id)}">Hapus</button></td>
          </tr>
        `
        )
        .join('');
      refreshIcons();
    } catch (err) {
      tbody.innerHTML = `<tr><td colspan="7">${renderErrorState(err.message, 'retryLogsBtn')}</td></tr>`;
      const retry = document.getElementById('retryLogsBtn');
      if (retry) retry.onclick = loadLogs;
      refreshIcons();
    }
  }

  tbody.addEventListener('click', async (e) => {
    const btn = e.target.closest('button[data-delete-conn-log]');
    if (!btn) return;
    const ok = await confirmDialog({
      title: 'Hapus Log Koneksi',
      message: 'Hapus catatan log koneksi ini secara permanen?',
      confirmText: 'Hapus',
      cancelText: 'Batal',
      danger: true,
    });
    if (!ok) return;
    try {
      await window.RemotsApi.delete(`/logs/connections/${btn.dataset.deleteConnLog}`);
      showToast('Log koneksi dihapus', 'success');
      loadLogs();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  let timer = null;
  searchInput.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      state.search = searchInput.value.trim();
      state.page = 1;
      loadLogs();
    }, 300);
  });

  document.getElementById('refreshLogsBtn').onclick = loadLogs;
  prevBtn.onclick = () => {
    if (state.page > 1) {
      state.page -= 1;
      loadLogs();
    }
  };
  nextBtn.onclick = () => {
    if (state.page < state.totalPages) {
      state.page += 1;
      loadLogs();
    }
  };

  connectRealtime({ 'session:ended': () => loadLogs() });
  loadLogs();
})();
