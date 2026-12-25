(async () => {
  const {
    escapeHtml,
    initTheme,
    refreshIcons,
    showToast,
    confirmDialog,
    formatDate,
    renderSkeletonRows,
    renderEmptyState,
    initSidebarShell,
    requireAdminAuth,
    connectRealtime,
  } = window.RemotsUI;

  initTheme();
  initSidebarShell('security');
  refreshIcons();

  const admin = await requireAdminAuth();
  if (!admin) return;

  document.getElementById('secAdminUsername').textContent = admin.username;
  document.getElementById('secAdminDisplayName').textContent = admin.displayName;
  document.getElementById('secAdminLastLogin').textContent = formatDate(admin.lastLoginAt);
  document.getElementById('adminRoleBadge').textContent = admin.role;

  const sessionsBox = document.getElementById('adminSessionsBox');
  const blockedBody = document.getElementById('blockedDevicesBody');
  const blockedBadge = document.getElementById('blockedCountBadge');
  const logsBody = document.getElementById('securityLogsBody');
  const severityFilter = document.getElementById('severityFilter');

  function severityBadge(sev) {
    if (sev === 'CRITICAL') return '<span class="badge badge-danger">KRITIS</span>';
    if (sev === 'WARNING') return '<span class="badge badge-warning">PERINGATAN</span>';
    return '<span class="badge badge-info">INFO</span>';
  }

  async function loadAdminSessions() {
    try {
      const { sessions } = await window.RemotsApi.get('/auth/sessions');
      if (!sessions || sessions.length === 0) {
        sessionsBox.innerHTML = renderEmptyState('Tidak ada sesi aktif', '');
        return;
      }
      sessionsBox.innerHTML = sessions
        .map(
          (s) => `
          <div class="switch-row">
            <div>
              <div class="mono" style="font-size:12px">${escapeHtml(s.ipAddress || 'IP Tidak Diketahui')}</div>
              <div style="font-size:11.5px;color:var(--text-muted);max-width:340px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${escapeHtml(s.userAgent || 'Sesi browser')}</div>
            </div>
            <div style="text-align:right;font-size:12px;color:var(--text-muted)">
              <div>Mulai ${escapeHtml(formatDate(s.createdAt))}</div>
            </div>
          </div>
        `
        )
        .join('');
    } catch (err) {
      sessionsBox.innerHTML = `<p style="color:var(--danger)">${escapeHtml(err.message)}</p>`;
    }
  }

  async function loadBlockedDevices() {
    blockedBody.innerHTML = renderSkeletonRows(5, 3);
    try {
      const { devices } = await window.RemotsApi.get('/devices?status=blocked&limit=50');
      blockedBadge.textContent = `${devices.length} diblokir`;
      if (devices.length === 0) {
        blockedBody.innerHTML = `<tr><td colspan="5">${renderEmptyState('Tidak ada perangkat diblokir', 'Perangkat yang diblokir karena pelanggaran kebijakan akan muncul di sini.')}</td></tr>`;
        refreshIcons();
        return;
      }
      blockedBody.innerHTML = devices
        .map((d) => {
          const latestBlock = d.blocks?.[0];
          return `
            <tr>
              <td><strong>${escapeHtml(d.deviceName)}</strong></td>
              <td>${escapeHtml(d.manufacturer)} ${escapeHtml(d.model)}</td>
              <td>${escapeHtml(latestBlock?.reason || 'Diblokir oleh administrator')}</td>
              <td>${escapeHtml(formatDate(latestBlock?.blockedAt || d.updatedAt))}</td>
              <td><button class="btn btn-secondary btn-sm" data-unblock-id="${escapeHtml(d.id)}">Buka Blokir</button></td>
            </tr>
          `;
        })
        .join('');
      refreshIcons();
    } catch (err) {
      blockedBody.innerHTML = `<tr><td colspan="5" style="color:var(--danger)">${escapeHtml(err.message)}</td></tr>`;
    }
  }

  async function loadSecurityLogs() {
    logsBody.innerHTML = renderSkeletonRows(6, 5);
    try {
      const sev = severityFilter.value;
      const { logs } = await window.RemotsApi.get(`/logs/security?severity=${encodeURIComponent(sev)}&limit=30`);
      if (!logs || logs.length === 0) {
        logsBody.innerHTML = `<tr><td colspan="6">${renderEmptyState('Belum ada log keamanan', '')}</td></tr>`;
        refreshIcons();
        return;
      }
      logsBody.innerHTML = logs
        .map((l) => {
          const actor = l.admin?.username || l.device?.deviceName || l.actorType;
          return `
            <tr>
              <td class="mono" style="font-size:12.5px"><strong>${escapeHtml(l.action)}</strong></td>
              <td>${severityBadge(l.severity)}</td>
              <td>${escapeHtml(actor)}</td>
              <td class="mono" style="font-size:12px">${escapeHtml(l.ipAddress || '—')}</td>
              <td>${escapeHtml(formatDate(l.createdAt))}</td>
              <td><button type="button" class="btn btn-outline-danger btn-sm" data-del-sec-log="${escapeHtml(l.id)}">Hapus</button></td>
            </tr>
          `;
        })
        .join('');
      refreshIcons();
    } catch (err) {
      logsBody.innerHTML = `<tr><td colspan="6" style="color:var(--danger)">${escapeHtml(err.message)}</td></tr>`;
    }
  }

  logsBody.addEventListener('click', async (e) => {
    const btn = e.target.closest('button[data-del-sec-log]');
    if (!btn) return;
    const ok = await confirmDialog({
      title: 'Hapus Log Audit Keamanan',
      message: 'Hapus catatan log audit ini dari sistem?',
      confirmText: 'Hapus',
      cancelText: 'Batal',
      danger: true,
    });
    if (!ok) return;
    try {
      await window.RemotsApi.delete(`/logs/security/${btn.dataset.delSecLog}`);
      showToast('Log audit dihapus', 'success');
      loadSecurityLogs();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  document.getElementById('changePasswordForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const currentPassword = document.getElementById('currentPassword').value;
    const newPassword = document.getElementById('newPassword').value;
    const btn = document.getElementById('savePasswordBtn');
    btn.disabled = true;

    try {
      await window.RemotsApi.patch('/auth/password', { currentPassword, newPassword });
      showToast('Kata sandi diperbarui. Mengalihkan ke halaman masuk...', 'success');
      setTimeout(() => {
        window.location.href = '/login.html';
      }, 1200);
    } catch (err) {
      const detailMsg = err.details?.[0]?.message || err.message;
      showToast(detailMsg, 'error');
      btn.disabled = false;
    }
  });

  document.getElementById('revokeAllSessionsBtn').onclick = async () => {
    const ok = await confirmDialog({
      title: 'Cabut Semua Sesi Administrator',
      message: 'Tindakan ini akan mengeluarkan semua sesi administrator yang aktif termasuk browser ini.',
      confirmText: 'Cabut Semua',
      danger: true,
    });
    if (!ok) return;
    await window.RemotsApi.post('/auth/sessions/revoke-all', {});
    window.location.href = '/login.html';
  };

  blockedBody.addEventListener('click', async (e) => {
    const btn = e.target.closest('button[data-unblock-id]');
    if (!btn) return;
    const ok = await confirmDialog({
      title: 'Buka Blokir Perangkat',
      message: 'Pulihkan akses untuk perangkat ini?',
      confirmText: 'Buka Blokir',
    });
    if (!ok) return;
    await window.RemotsApi.patch(`/devices/${btn.dataset.unblockId}/unblock`, {});
    showToast('Blokir perangkat dibuka', 'success');
    loadBlockedDevices();
    loadSecurityLogs();
  });

  severityFilter.addEventListener('change', loadSecurityLogs);
  document.getElementById('refreshAuditBtn').onclick = loadSecurityLogs;

  connectRealtime();
  loadAdminSessions();
  loadBlockedDevices();
  loadSecurityLogs();
})();
