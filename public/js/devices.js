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
    renderErrorState,
    initSidebarShell,
    requireAdminAuth,
    connectRealtime,
  } = window.RemotsUI;

  initTheme();
  initSidebarShell('devices');
  refreshIcons();

  const admin = await requireAdminAuth();
  if (!admin) return;

  const tbody = document.getElementById('devicesTableBody');
  const searchInput = document.getElementById('deviceSearchInput');
  const statusFilter = document.getElementById('deviceStatusFilter');
  const pageInfo = document.getElementById('devicesPaginationInfo');
  const prevBtn = document.getElementById('prevPageBtn');
  const nextBtn = document.getElementById('nextPageBtn');
  const detailBackdrop = document.getElementById('deviceDetailBackdrop');
  const detailBody = document.getElementById('deviceDetailBody');
  const detailFooter = document.getElementById('deviceDetailFooter');

  let state = { page: 1, limit: 15, search: '', status: 'all', totalPages: 1 };

  function renderStatusBadge(d) {
    if (d.isBlocked) return '<span class="badge badge-danger"><span class="badge-dot"></span>Diblokir</span>';
    if (!d.isActive) return '<span class="badge badge-neutral">Nonaktif</span>';
    if (d.isOnline) return '<span class="badge badge-success"><span class="badge-dot"></span>Online</span>';
    return '<span class="badge badge-warning">Offline</span>';
  }

  async function loadDevices() {
    tbody.innerHTML = renderSkeletonRows(7, 6);
    try {
      const qs = new URLSearchParams({
        page: String(state.page),
        limit: String(state.limit),
        status: state.status,
        ...(state.search ? { search: state.search } : {}),
      });
      const data = await window.RemotsApi.get(`/devices?${qs.toString()}`);
      const devices = data.devices || [];
      state.totalPages = data.pagination.totalPages || 1;

      pageInfo.textContent = `Halaman ${data.pagination.page} dari ${state.totalPages} (${data.pagination.total} perangkat)`;
      prevBtn.disabled = state.page <= 1;
      nextBtn.disabled = state.page >= state.totalPages;

      if (devices.length === 0) {
        tbody.innerHTML = `<tr><td colspan="7">${renderEmptyState('Tidak ada perangkat yang cocok', 'Coba ubah kata kunci pencarian atau filter status.')}</td></tr>`;
        refreshIcons();
        return;
      }

      tbody.innerHTML = devices
        .map((d) => {
          const activeCount = (d._count?.controllerSessions || 0) + (d._count?.targetSessions || 0);
          return `
            <tr>
              <td>
                <div style="font-weight:600">${escapeHtml(d.deviceName)}</div>
                <div class="mono" style="font-size:11.5px;color:var(--text-muted)">${escapeHtml(d.id.slice(0, 12))}...</div>
              </td>
              <td>
                <div>${escapeHtml(d.manufacturer)}</div>
                <div style="font-size:12px;color:var(--text-muted)">${escapeHtml(d.model)}</div>
              </td>
              <td>
                <div>Android ${escapeHtml(d.androidVersion)}</div>
                <div class="mono" style="font-size:11.5px;color:var(--text-muted)">v${escapeHtml(d.appVersion)}</div>
              </td>
              <td>
                ${renderStatusBadge(d)}
                ${d.lastIp ? `<div class="mono" style="font-size:11.5px;color:var(--text-muted);margin-top:4px">${escapeHtml(d.lastIp)}</div>` : ''}
                ${activeCount > 0 ? `<div style="margin-top:4px"><span class="badge badge-info">${activeCount} sesi aktif</span></div>` : ''}
              </td>
              <td>${escapeHtml(formatDate(d.lastActiveAt))}</td>
              <td>${escapeHtml(formatDate(d.registeredAt))}</td>
              <td>
                <div class="toolbar-group">
                  <a class="btn btn-primary btn-sm" href="/?controlDeviceId=${encodeURIComponent(d.id)}">Kontrol</a>
                  <button class="btn btn-secondary btn-sm" data-action="detail" data-id="${escapeHtml(d.id)}">Detail</button>
                  ${
                    d.isBlocked
                      ? `<button class="btn btn-secondary btn-sm" data-action="unblock" data-id="${escapeHtml(d.id)}">Buka Blokir</button>`
                      : `<button class="btn btn-outline-danger btn-sm" data-action="block" data-id="${escapeHtml(d.id)}" data-name="${escapeHtml(d.deviceName)}">Blokir</button>`
                  }
                  <button class="btn btn-danger btn-sm" data-action="delete" data-id="${escapeHtml(d.id)}" data-name="${escapeHtml(d.deviceName)}">Hapus</button>
                </div>
              </td>
            </tr>
          `;
        })
        .join('');
      refreshIcons();
    } catch (err) {
      tbody.innerHTML = `<tr><td colspan="7">${renderErrorState(err.message, 'retryDevicesBtn')}</td></tr>`;
      const retry = document.getElementById('retryDevicesBtn');
      if (retry) retry.onclick = loadDevices;
      refreshIcons();
    }
  }

  async function openDeviceDetail(deviceId) {
    detailBody.innerHTML = '<div class="skeleton" style="height:180px"></div>';
    detailFooter.innerHTML = '';
    detailBackdrop.classList.add('open');

    try {
      const { device } = await window.RemotsApi.get(`/devices/${deviceId}`);
      const activeSession = [...(device.controllerSessions || []), ...(device.targetSessions || [])].find(
        (s) => s.status === 'ACTIVE'
      );
      const perms = device.permission || {};
      const locText = [device.locationCity, device.locationRegion, device.locationCountry].filter(Boolean).join(', ') || '—';

      detailBody.innerHTML = `
        <div style="display:grid;gap:10px">
          <div><strong>ID Perangkat:</strong> <span class="mono">${escapeHtml(device.id)}</span></div>
          <div><strong>Device Key:</strong> <span class="mono">${escapeHtml(device.deviceKey)}</span></div>
          <div><strong>Nama / Model:</strong> ${escapeHtml(device.deviceName)} (${escapeHtml(device.manufacturer)} ${escapeHtml(device.model)})</div>
          <div><strong>OS / Aplikasi:</strong> Android ${escapeHtml(device.androidVersion)} • Aplikasi v${escapeHtml(device.appVersion)}</div>
          <div><strong>Status:</strong> ${renderStatusBadge(device)}</div>
          <div><strong>IP Publik / Lokal:</strong> <span class="mono">${escapeHtml(device.lastIp || '—')}</span> / <span class="mono">${escapeHtml(device.localIp || '—')}</span></div>
          <div><strong>Lokasi & Jaringan:</strong> ${escapeHtml(locText)} • ${escapeHtml(device.networkType || '—')} (${escapeHtml(device.isp || '—')})</div>
          <div><strong>Izin Perangkat:</strong>
            <span class="badge ${perms.mediaProjectionGranted ? 'badge-success' : 'badge-neutral'}">MediaProjection</span>
            <span class="badge ${perms.accessibilityEnabled ? 'badge-success' : 'badge-neutral'}">Aksesibilitas</span>
            <span class="badge ${perms.notificationsEnabled ? 'badge-success' : 'badge-neutral'}">Notifikasi</span>
          </div>
          ${
            activeSession
              ? `<div class="alert-error" style="background:var(--info-soft);color:var(--info);border-color:transparent">
                   Sesi aktif sedang berlangsung (<span class="mono">${escapeHtml(activeSession.id)}</span>)
                 </div>`
              : ''
          }
        </div>
      `;

      detailFooter.innerHTML = `
        ${
          activeSession
            ? `<button class="btn btn-danger btn-sm" id="modalDisconnectSessionBtn">Putuskan Sesi Aktif</button>`
            : ''
        }
        ${
          device.isActive
            ? `<button class="btn btn-secondary btn-sm" id="modalDeactivateBtn">Nonaktifkan</button>`
            : `<button class="btn btn-primary btn-sm" id="modalActivateBtn">Aktifkan Kembali</button>`
        }
        <button class="btn btn-outline-danger btn-sm" id="modalClearLogsBtn">Hapus Log User</button>
        <button class="btn btn-outline-danger btn-sm" id="modalRemoveBtn">Hapus Pendaftaran</button>
      `;

      if (activeSession) {
        document.getElementById('modalDisconnectSessionBtn').onclick = async () => {
          const ok = await confirmDialog({
            title: 'Putuskan Sesi Aktif',
            message: 'Hentikan sesi remote yang sedang berlangsung untuk perangkat ini sekarang?',
            confirmText: 'Putuskan',
            danger: true,
          });
          if (!ok) return;
          await window.RemotsApi.post(`/sessions/${activeSession.id}/end`, { reason: 'Diputuskan dari detail perangkat' });
          showToast('Sesi aktif berhasil diputuskan', 'success');
          detailBackdrop.classList.remove('open');
          loadDevices();
        };
      }

      const deactivateBtn = document.getElementById('modalDeactivateBtn');
      if (deactivateBtn) {
        deactivateBtn.onclick = async () => {
          const ok = await confirmDialog({
            title: 'Nonaktifkan Perangkat',
            message: `Nonaktifkan "${device.deviceName}" dan cabut semua token aksesnya?`,
            confirmText: 'Nonaktifkan',
            danger: true,
          });
          if (!ok) return;
          await window.RemotsApi.patch(`/devices/${device.id}/deactivate`, {});
          showToast('Perangkat dinonaktifkan', 'warning');
          detailBackdrop.classList.remove('open');
          loadDevices();
        };
      }

      const activateBtn = document.getElementById('modalActivateBtn');
      if (activateBtn) {
        activateBtn.onclick = async () => {
          await window.RemotsApi.patch(`/devices/${device.id}`, { isActive: true });
          showToast('Perangkat diaktifkan kembali', 'success');
          detailBackdrop.classList.remove('open');
          loadDevices();
        };
      }

      document.getElementById('modalClearLogsBtn').onclick = async () => {
        const ok = await confirmDialog({
          title: 'Hapus Semua Log Perangkat',
          message: `Hapus seluruh log koneksi dan audit milik "${device.deviceName}"?`,
          confirmText: 'Hapus Log',
          danger: true,
        });
        if (!ok) return;
        await window.RemotsApi.delete(`/devices/${device.id}/logs?type=all`);
        showToast('Semua log perangkat berhasil dihapus', 'success');
      };

      document.getElementById('modalRemoveBtn').onclick = async () => {
        const ok = await confirmDialog({
          title: 'Hapus Pendaftaran Perangkat',
          message: `Hapus permanen "${device.deviceName}" beserta riwayatnya? Tindakan ini tidak dapat dibatalkan.`,
          confirmText: 'Hapus Permanen',
          danger: true,
        });
        if (!ok) return;
        await window.RemotsApi.delete(`/devices/${device.id}`);
        showToast('Pendaftaran perangkat dihapus', 'success');
        detailBackdrop.classList.remove('open');
        loadDevices();
      };
    } catch (err) {
      detailBody.innerHTML = `<p style="color:var(--danger)">${escapeHtml(err.message)}</p>`;
    }
  }

  tbody.addEventListener('click', async (e) => {
    const btn = e.target.closest('button[data-action]');
    if (!btn) return;
    const { action, id, name } = btn.dataset;

    if (action === 'detail') {
      openDeviceDetail(id);
    } else if (action === 'block') {
      const reason = await confirmDialog({
        title: 'Blokir Perangkat',
        message: `Memblokir "${name}" akan menghentikan sesi aktif dan mencegah perangkat terhubung kembali.`,
        confirmText: 'Blokir Perangkat',
        danger: true,
        inputLabel: 'Alasan pemblokiran',
        inputPlaceholder: 'Contoh: Upaya akses tidak sah',
      });
      if (!reason) return;
      try {
        await window.RemotsApi.patch(`/devices/${id}/block`, { reason });
        showToast('Perangkat diblokir', 'warning');
        loadDevices();
      } catch (err) {
        showToast(err.message, 'error');
      }
    } else if (action === 'unblock') {
      const ok = await confirmDialog({
        title: 'Buka Blokir Perangkat',
        message: 'Izinkan perangkat ini untuk terhubung kembali ke REMOTS?',
        confirmText: 'Buka Blokir',
      });
      if (!ok) return;
      try {
        await window.RemotsApi.patch(`/devices/${id}/unblock`, {});
        showToast('Blokir perangkat dibuka', 'success');
        loadDevices();
      } catch (err) {
        showToast(err.message, 'error');
      }
    } else if (action === 'delete') {
      const ok = await confirmDialog({
        title: 'Hapus Permanen Perangkat',
        message: `Hapus "${name}" beserta seluruh data sesi dan log koneksinya?`,
        confirmText: 'Hapus Permanen',
        danger: true,
      });
      if (!ok) return;
      try {
        await window.RemotsApi.delete(`/devices/${id}`);
        showToast('Perangkat berhasil dihapus', 'success');
        loadDevices();
      } catch (err) {
        showToast(err.message, 'error');
      }
    }
  });

  document.getElementById('closeDetailModalBtn').onclick = () => detailBackdrop.classList.remove('open');
  document.getElementById('refreshDevicesBtn').onclick = loadDevices;

  let searchTimer = null;
  searchInput.addEventListener('input', () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      state.search = searchInput.value.trim();
      state.page = 1;
      loadDevices();
    }, 300);
  });

  statusFilter.addEventListener('change', () => {
    state.status = statusFilter.value;
    state.page = 1;
    loadDevices();
  });

  prevBtn.onclick = () => {
    if (state.page > 1) {
      state.page -= 1;
      loadDevices();
    }
  };
  nextBtn.onclick = () => {
    if (state.page < state.totalPages) {
      state.page += 1;
      loadDevices();
    }
  };

  connectRealtime({
    'device:online': () => loadDevices(),
    'device:offline': () => loadDevices(),
    'device:registered': () => loadDevices(),
  });

  loadDevices();
})();
