(async () => {
  const {
    escapeHtml,
    initTheme,
    refreshIcons,
    showToast,
    confirmDialog,
    formatDuration,
    renderSkeletonRows,
    renderEmptyState,
    initSidebarShell,
    requireAdminAuth,
    connectRealtime,
  } = window.RemotsUI;

  initTheme();
  initSidebarShell('dashboard');
  refreshIcons();

  const admin = await requireAdminAuth();
  if (!admin) return;

  const activityBody = document.getElementById('recentActivityBody');
  const analyticsBox = document.getElementById('analyticsContainer');
  const serverBox = document.getElementById('serverStatusBody');
  const healthBadge = document.getElementById('serverHealthBadge');
  const devicesBody = document.getElementById('dashDevicesBody');
  const activeSessionsBody = document.getElementById('dashActiveSessionsBody');
  const activeSessionBadge = document.getElementById('dashActiveSessionBadge');
  const mapSummaryText = document.getElementById('mapSummaryText');
  const searchInput = document.getElementById('dashDeviceSearch');
  const statusFilter = document.getElementById('dashDeviceFilter');
  const securityBanner = document.getElementById('securityAlertBanner');
  const securityAlertText = document.getElementById('securityAlertText');
  const detailBackdrop = document.getElementById('dashDetailBackdrop');
  const detailBody = document.getElementById('dashDetailBody');
  const detailFooter = document.getElementById('dashDetailFooter');

  let cachedDevices = [];
  let cachedSessions = [];
  let mapInstance = null;
  let markersLayer = null;
  const markerById = new Map();

  function formatIdDate(iso) {
    if (!iso) return '—';
    return new Date(iso).toLocaleString('id-ID', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  }

  function formatIdDuration(seconds) {
    const s = Math.max(0, Number(seconds) || 0);
    const j = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const d = s % 60;
    if (j > 0) return `${j} jam ${m} mnt ${d} dtk`;
    if (m > 0) return `${m} mnt ${d} dtk`;
    return `${d} dtk`;
  }

  function severityBadge(sev) {
    if (sev === 'CRITICAL') return '<span class="badge badge-danger">KRITIS</span>';
    if (sev === 'WARNING') return '<span class="badge badge-warning">PERINGATAN</span>';
    return '<span class="badge badge-info">INFO</span>';
  }

  function deviceStatusBadge(d) {
    const activeCount = (d._count?.controllerSessions || 0) + (d._count?.targetSessions || 0);
    if (d.isBlocked) return '<span class="badge badge-danger"><span class="badge-dot"></span>Diblokir</span>';
    if (!d.isActive) return '<span class="badge badge-neutral">Nonaktif</span>';
    if (activeCount > 0) return '<span class="badge badge-primary"><span class="badge-dot"></span>Sesi Aktif</span>';
    if (d.isOnline) return '<span class="badge badge-success"><span class="badge-dot"></span>Online</span>';
    return '<span class="badge badge-warning">Offline</span>';
  }

  function deviceColor(d) {
    const activeCount = (d._count?.controllerSessions || 0) + (d._count?.targetSessions || 0);
    if (d.isBlocked) return '#dc2626';
    if (activeCount > 0) return '#7c3aed';
    if (d.isOnline && d.isActive) return '#16a34a';
    return '#64748b';
  }

  function initMap() {
    if (mapInstance || typeof window.L === 'undefined') return;
    mapInstance = window.L.map('deviceMap', { zoomControl: true }).setView([-2.5489, 118.0149], 5);
    window.L.tileLayer('https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png', {
      subdomains: 'abcd',
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap &copy; CARTO',
    }).addTo(mapInstance);
    markersLayer = window.L.layerGroup().addTo(mapInstance);
  }

  function renderMapMarkers(devices) {
    initMap();
    if (!mapInstance || !markersLayer) {
      mapSummaryText.textContent = 'Peta gagal dimuat (periksa koneksi internet untuk tile OpenStreetMap).';
      return;
    }

    markersLayer.clearLayers();
    markerById.clear();

    const withCoords = devices.filter(
      (d) => typeof d.latitude === 'number' && typeof d.longitude === 'number'
    );
    const localOnlyCount = devices.length - withCoords.length;

    withCoords.forEach((d) => {
      const color = deviceColor(d);
      const marker = window.L.circleMarker([d.latitude, d.longitude], {
        radius: 9,
        color: '#ffffff',
        weight: 2.5,
        fillColor: color,
        fillOpacity: 0.95,
      });

      const locLabel = [d.locationCity, d.locationRegion, d.locationCountry].filter(Boolean).join(', ') || 'Tidak diketahui';
      const netLabel = [d.networkType, d.networkName, d.isp].filter(Boolean).join(' • ') || 'Belum ada info jaringan';
      const popupHtml = `
        <div style="min-width:220px;font-family:Inter,sans-serif;font-size:12.5px;line-height:1.45">
          <div style="font-weight:700;font-size:14px;margin-bottom:4px">${escapeHtml(d.deviceName)}</div>
          <div style="color:#475569;margin-bottom:6px">${escapeHtml(d.manufacturer)} ${escapeHtml(d.model)} • Android ${escapeHtml(d.androidVersion)}</div>
          <div><strong>IP Publik:</strong> <code>${escapeHtml(d.lastIp || '—')}</code></div>
          <div><strong>IP Lokal:</strong> <code>${escapeHtml(d.localIp || '—')}</code></div>
          <div><strong>Lokasi:</strong> ${escapeHtml(locLabel)}</div>
          <div><strong>Koordinat:</strong> ${d.latitude.toFixed(5)}, ${d.longitude.toFixed(5)} (${escapeHtml(d.locationSource || 'IP')})</div>
          <div><strong>Jaringan:</strong> ${escapeHtml(netLabel)}</div>
          <div><strong>Terakhir Aktif:</strong> ${escapeHtml(formatIdDate(d.lastActiveAt))}</div>
        </div>
      `;

      marker.bindPopup(popupHtml);
      marker.addTo(markersLayer);
      markerById.set(d.id, marker);
    });

    mapSummaryText.textContent = `${withCoords.length} perangkat memiliki titik koordinat di peta • ${localOnlyCount} perangkat berada di jaringan lokal / belum mengirim koordinat.`;

    if (withCoords.length > 0 && !mapInstance._hasInitialFit) {
      const bounds = window.L.latLngBounds(withCoords.map((d) => [d.latitude, d.longitude]));
      mapInstance.fitBounds(bounds.pad(0.25), { maxZoom: 12 });
      mapInstance._hasInitialFit = true;
    }
  }

  function renderDevicesTable() {
    const q = searchInput.value.trim().toLowerCase();
    const filter = statusFilter.value;

    const filtered = cachedDevices.filter((d) => {
      const activeCount = (d._count?.controllerSessions || 0) + (d._count?.targetSessions || 0);
      if (filter === 'online' && (!d.isOnline || d.isBlocked || !d.isActive)) return false;
      if (filter === 'offline' && (d.isOnline || d.isBlocked || !d.isActive)) return false;
      if (filter === 'blocked' && !d.isBlocked) return false;
      if (filter === 'session' && activeCount === 0) return false;

      if (!q) return true;
      const hay = [
        d.deviceName,
        d.manufacturer,
        d.model,
        d.lastIp,
        d.localIp,
        d.locationCity,
        d.locationRegion,
        d.locationCountry,
        d.networkType,
        d.networkName,
        d.isp,
        d.id,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });

    if (filtered.length === 0) {
      devicesBody.innerHTML = `<tr><td colspan="7">${renderEmptyState('Belum ada perangkat yang cocok', 'Perangkat Android yang mendaftar atau mengirim heartbeat akan muncul di sini secara otomatis.')}</td></tr>`;
      refreshIcons();
      return;
    }

    devicesBody.innerHTML = filtered
      .map((d) => {
        const perms = d.permission || {};
        const hasCoords = typeof d.latitude === 'number' && typeof d.longitude === 'number';
        const locText = [d.locationCity, d.locationRegion, d.locationCountry].filter(Boolean).join(', ') || 'Belum terdeteksi';
        const coordText = hasCoords ? `${d.latitude.toFixed(4)}, ${d.longitude.toFixed(4)}` : 'Tanpa koordinat';
        const sourceLabel = d.locationSource === 'GPS' ? 'GPS' : d.locationSource === 'LOCAL' ? 'Lokal' : d.locationSource || 'IP';

        return `
          <tr>
            <td>
              <div style="font-weight:600">${escapeHtml(d.deviceName)}</div>
              <div class="telemetry-sub">${escapeHtml(d.manufacturer)} ${escapeHtml(d.model)} • Android ${escapeHtml(d.androidVersion)}</div>
              <div class="telemetry-sub mono">App v${escapeHtml(d.appVersion)}${typeof d.batteryLevel === 'number' ? ` • Baterai ${d.batteryLevel}%` : ''}</div>
            </td>
            <td>
              ${deviceStatusBadge(d)}
              <div class="perm-chips">
                <span class="perm-chip ${perms.mediaProjectionGranted ? 'ok' : ''}">Layar</span>
                <span class="perm-chip ${perms.accessibilityEnabled ? 'ok' : ''}">Aksesibilitas</span>
                <span class="perm-chip ${perms.notificationsEnabled ? 'ok' : ''}">Notifikasi</span>
              </div>
            </td>
            <td>
              <div class="mono" style="font-size:12.5px"><strong>Publik:</strong> ${escapeHtml(d.lastIp || '—')}</div>
              <div class="telemetry-sub mono"><strong>Lokal:</strong> ${escapeHtml(d.localIp || '—')}</div>
            </td>
            <td>
              <div style="font-weight:500">${escapeHtml(locText)}</div>
              <div class="telemetry-sub mono">${escapeHtml(coordText)} <span class="badge badge-neutral" style="padding:1px 6px;font-size:10px">${escapeHtml(sourceLabel)}</span></div>
            </td>
            <td>
              <div style="font-weight:500">${escapeHtml(d.networkType || 'Tidak diketahui')}${d.networkName ? ` (${escapeHtml(d.networkName)})` : ''}</div>
              <div class="telemetry-sub">${escapeHtml(d.isp || 'ISP belum teridentifikasi')}</div>
            </td>
            <td>
              <div>${escapeHtml(formatIdDate(d.lastActiveAt))}</div>
              <div class="telemetry-sub">Terdaftar: ${escapeHtml(formatIdDate(d.registeredAt))}</div>
            </td>
            <td>
              <div class="toolbar-group">
                ${
                  hasCoords
                    ? `<button class="btn btn-secondary btn-sm" data-dash-action="focus" data-id="${escapeHtml(d.id)}" title="Fokus ke titik lokasi di peta">Peta</button>`
                    : ''
                }
                <button class="btn btn-secondary btn-sm" data-dash-action="detail" data-id="${escapeHtml(d.id)}">Detail</button>
                ${
                  d.isBlocked
                    ? `<button class="btn btn-secondary btn-sm" data-dash-action="unblock" data-id="${escapeHtml(d.id)}">Buka Blokir</button>`
                    : `<button class="btn btn-outline-danger btn-sm" data-dash-action="block" data-id="${escapeHtml(d.id)}" data-name="${escapeHtml(d.deviceName)}">Blokir</button>`
                }
              </div>
            </td>
          </tr>
        `;
      })
      .join('');
    refreshIcons();
  }

  function renderActiveSessions() {
    activeSessionBadge.textContent = `${cachedSessions.length} sesi aktif`;
    if (cachedSessions.length === 0) {
      activeSessionsBody.innerHTML = `<tr><td colspan="7">${renderEmptyState('Tidak ada sesi remote yang sedang berjalan', 'Jika ada perangkat yang saling terhubung, status pengawasan langsung akan tampil di sini.')}</td></tr>`;
      refreshIcons();
      return;
    }

    activeSessionsBody.innerHTML = cachedSessions
      .map((s) => {
        const sec = Math.max(0, Math.floor((Date.now() - new Date(s.startedAt).getTime()) / 1000));
        const caps = (s.grantedCapabilities || []).join(', ');
        return `
          <tr>
            <td class="mono" style="font-size:12px">${escapeHtml(s.id.slice(0, 12))}...</td>
            <td>
              <div style="font-weight:600">${escapeHtml(s.controller?.deviceName || 'Tidak diketahui')}</div>
              <div class="telemetry-sub mono">${escapeHtml(s.controller?.lastIp || '—')} • ${escapeHtml(s.controller?.locationCity || '—')}</div>
            </td>
            <td>
              <div style="font-weight:600">${escapeHtml(s.target?.deviceName || 'Tidak diketahui')}</div>
              <div class="telemetry-sub mono">${escapeHtml(s.target?.lastIp || '—')} • ${escapeHtml(s.target?.locationCity || '—')}</div>
            </td>
            <td><span class="badge badge-info">${escapeHtml(caps || 'SCREEN_SHARE')}</span></td>
            <td class="mono" data-dash-started="${escapeHtml(s.startedAt)}">${escapeHtml(formatDuration(sec))}</td>
            <td>${escapeHtml(formatIdDate(s.startedAt))}</td>
            <td><button class="btn btn-danger btn-sm" data-end-session="${escapeHtml(s.id)}">Putuskan Sesi</button></td>
          </tr>
        `;
      })
      .join('');
    refreshIcons();
  }

  function renderAnalytics(days) {
    if (!days || days.length === 0) {
      analyticsBox.innerHTML = renderEmptyState('Belum ada data koneksi', 'Grafik akan terisi otomatis saat perangkat mulai terhubung.');
      refreshIcons();
      return;
    }
    const maxTotal = Math.max(1, ...days.map((d) => d.total));
    analyticsBox.innerHTML = `
      <div class="chart-bars">
        ${days
          .map((d) => {
            const pct = Math.round((d.total / maxTotal) * 100);
            const label = d.date.slice(5);
            return `
              <div class="chart-col" title="${escapeHtml(d.date)}: ${d.total} total (${d.accepted} disetujui)">
                <span style="font-size:11px;font-weight:600">${d.total}</span>
                <div class="chart-bar-track">
                  <div class="chart-bar-fill" style="height:${pct}%"></div>
                </div>
                <span class="chart-label">${escapeHtml(label)}</span>
              </div>
            `;
          })
          .join('')}
      </div>
    `;
  }

  function renderServerStatus(status) {
    healthBadge.className = 'badge badge-success';
    healthBadge.innerHTML = '<span class="badge-dot"></span>Sehat';
    serverBox.innerHTML = `
      <div style="display:grid;gap:10px">
        <div class="switch-row" style="padding:6px 0">
          <span style="color:var(--text-muted)">Waktu Aktif Server</span>
          <strong>${escapeHtml(formatIdDuration(status.uptimeSeconds))}</strong>
        </div>
        <div class="switch-row" style="padding:6px 0">
          <span style="color:var(--text-muted)">Penggunaan Memori (RSS)</span>
          <strong>${escapeHtml(status.memoryRssMb)} MB</strong>
        </div>
        <div class="switch-row" style="padding:6px 0">
          <span style="color:var(--text-muted)">Runtime Node.js</span>
          <strong class="mono">${escapeHtml(status.nodeVersion)}</strong>
        </div>
        <div class="switch-row" style="padding:6px 0">
          <span style="color:var(--text-muted)">Endpoint API</span>
          <span class="mono" style="font-size:12px">${escapeHtml(window.REMOTS_CONFIG.API_BASE_URL)}</span>
        </div>
      </div>
    `;
  }

  async function openDeviceDetailModal(deviceId) {
    detailBody.innerHTML = '<div class="skeleton" style="height:180px"></div>';
    detailFooter.innerHTML = '';
    detailBackdrop.classList.add('open');

    try {
      const { device } = await window.RemotsApi.get(`/devices/${deviceId}`);
      const perms = device.permission || {};
      const activeSession = [...(device.controllerSessions || []), ...(device.targetSessions || [])].find(
        (s) => s.status === 'ACTIVE'
      );

      detailBody.innerHTML = `
        <div style="display:grid;gap:10px;font-size:13.5px">
          <div><strong>ID Perangkat:</strong> <span class="mono">${escapeHtml(device.id)}</span></div>
          <div><strong>Device Key:</strong> <span class="mono">${escapeHtml(device.deviceKey)}</span></div>
          <div><strong>Nama & Model:</strong> ${escapeHtml(device.deviceName)} (${escapeHtml(device.manufacturer)} ${escapeHtml(device.model)})</div>
          <div><strong>Sistem Operasi:</strong> Android ${escapeHtml(device.androidVersion)} • Aplikasi v${escapeHtml(device.appVersion)}</div>
          <div><strong>Status:</strong> ${deviceStatusBadge(device)}</div>
          <div><strong>IP Publik:</strong> <span class="mono">${escapeHtml(device.lastIp || '—')}</span> &nbsp;|&nbsp; <strong>IP Lokal:</strong> <span class="mono">${escapeHtml(device.localIp || '—')}</span></div>
          <div><strong>Lokasi:</strong> ${escapeHtml([device.locationCity, device.locationRegion, device.locationCountry].filter(Boolean).join(', ') || '—')}</div>
          <div><strong>Koordinat:</strong> <span class="mono">${typeof device.latitude === 'number' ? `${device.latitude}, ${device.longitude}` : '—'}</span> (${escapeHtml(device.locationSource || '—')})</div>
          <div><strong>Jaringan & ISP:</strong> ${escapeHtml(device.networkType || '—')} ${device.networkName ? `(${escapeHtml(device.networkName)})` : ''} • ${escapeHtml(device.isp || '—')}</div>
          <div><strong>Izin Perangkat:</strong>
            <span class="badge ${perms.mediaProjectionGranted ? 'badge-success' : 'badge-neutral'}">MediaProjection</span>
            <span class="badge ${perms.accessibilityEnabled ? 'badge-success' : 'badge-neutral'}">Aksesibilitas</span>
            <span class="badge ${perms.notificationsEnabled ? 'badge-success' : 'badge-neutral'}">Notifikasi</span>
          </div>
          <div><strong>Terakhir Aktif:</strong> ${escapeHtml(formatIdDate(device.lastActiveAt))}</div>
        </div>
      `;

      detailFooter.innerHTML = `
        ${activeSession ? '<button class="btn btn-danger btn-sm" id="dashModalDisconnectBtn">Putuskan Sesi Aktif</button>' : ''}
        ${
          device.isBlocked
            ? '<button class="btn btn-secondary btn-sm" id="dashModalUnblockBtn">Buka Blokir</button>'
            : '<button class="btn btn-outline-danger btn-sm" id="dashModalBlockBtn">Blokir Perangkat</button>'
        }
      `;

      const disconnectBtn = document.getElementById('dashModalDisconnectBtn');
      if (disconnectBtn && activeSession) {
        disconnectBtn.onclick = async () => {
          await window.RemotsApi.post(`/sessions/${activeSession.id}/end`, { reason: 'Diputuskan admin dari dasbor' });
          showToast('Sesi aktif berhasil diputuskan', 'success');
          detailBackdrop.classList.remove('open');
          loadDashboard();
        };
      }

      const blockBtn = document.getElementById('dashModalBlockBtn');
      if (blockBtn) {
        blockBtn.onclick = async () => {
          const reason = await confirmDialog({
            title: 'Blokir Perangkat',
            message: `Memblokir "${device.deviceName}" akan langsung memutus sesi aktif dan menolak koneksi ulang.`,
            confirmText: 'Blokir Sekarang',
            cancelText: 'Batal',
            danger: true,
            inputLabel: 'Alasan pemblokiran',
            inputPlaceholder: 'Contoh: Aktivitas mencurigakan / bukan perangkat resmi',
          });
          if (!reason) return;
          await window.RemotsApi.patch(`/devices/${device.id}/block`, { reason });
          showToast('Perangkat berhasil diblokir', 'warning');
          detailBackdrop.classList.remove('open');
          loadDashboard();
        };
      }

      const unblockBtn = document.getElementById('dashModalUnblockBtn');
      if (unblockBtn) {
        unblockBtn.onclick = async () => {
          await window.RemotsApi.patch(`/devices/${device.id}/unblock`, {});
          showToast('Blokir perangkat dibuka', 'success');
          detailBackdrop.classList.remove('open');
          loadDashboard();
        };
      }
    } catch (err) {
      detailBody.innerHTML = `<p style="color:var(--danger)">${escapeHtml(err.message)}</p>`;
    }
  }

  async function loadDashboard() {
    activityBody.innerHTML = renderSkeletonRows(5, 5);
    devicesBody.innerHTML = renderSkeletonRows(7, 4);
    try {
      const data = await window.RemotsApi.get('/admin/dashboard');
      const m = data.metrics;
      document.getElementById('mTotalDevices').textContent = m.totalDevices;
      document.getElementById('mOnlineDevices').textContent = m.onlineDevices;
      document.getElementById('mOfflineDevices').textContent = m.offlineDevices;
      document.getElementById('mBlockedDevices').textContent = m.blockedDevices;
      document.getElementById('mActiveSessions').textContent = m.activeSessions;
      document.getElementById('mTotalConnections').textContent = m.totalConnections;

      if (m.securityAlerts24h > 0) {
        securityBanner.style.display = 'flex';
        securityAlertText.textContent = `Perhatian: Terdeteksi ${m.securityAlerts24h} kejadian peringatan/kritis dalam 24 jam terakhir.`;
      } else {
        securityBanner.style.display = 'none';
      }

      cachedDevices = data.devices || [];
      cachedSessions = data.activeSessions || [];

      renderMapMarkers(cachedDevices);
      renderDevicesTable();
      renderActiveSessions();
      renderAnalytics(data.analytics);
      renderServerStatus(data.serverStatus);

      if (!data.recentActivity || data.recentActivity.length === 0) {
        activityBody.innerHTML = `<tr><td colspan="5">${renderEmptyState('Belum ada aktivitas tercatat', 'Log keamanan dan operasional akan muncul di sini.')}</td></tr>`;
      } else {
        activityBody.innerHTML = data.recentActivity
          .map((item) => {
            const actor = item.admin?.username
              ? `Admin: ${item.admin.username}`
              : item.device?.deviceName
              ? `Perangkat: ${item.device.deviceName}`
              : item.actorType;
            return `
              <tr>
                <td><strong class="mono" style="font-size:12.5px">${escapeHtml(item.action)}</strong></td>
                <td>${escapeHtml(actor)}</td>
                <td>${severityBadge(item.severity)}</td>
                <td class="mono" style="font-size:12px">${escapeHtml(item.ipAddress || '—')}</td>
                <td>${escapeHtml(formatIdDate(item.createdAt))}</td>
              </tr>
            `;
          })
          .join('');
      }
      refreshIcons();
    } catch (err) {
      healthBadge.className = 'badge badge-danger';
      healthBadge.textContent = 'Gangguan';
      devicesBody.innerHTML = `<tr><td colspan="7" style="color:var(--danger);text-align:center;padding:24px">${escapeHtml(err.message)}</td></tr>`;
      activityBody.innerHTML = `<tr><td colspan="5" style="color:var(--danger);text-align:center;padding:24px">${escapeHtml(err.message)}</td></tr>`;
    }
  }

  devicesBody.addEventListener('click', async (e) => {
    const btn = e.target.closest('button[data-dash-action]');
    if (!btn) return;
    const { dashAction, id, name } = btn.dataset;

    if (dashAction === 'focus') {
      const marker = markerById.get(id);
      if (marker && mapInstance) {
        mapInstance.setView(marker.getLatLng(), 14, { animate: true });
        marker.openPopup();
        document.getElementById('deviceMap').scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    } else if (dashAction === 'detail') {
      openDeviceDetailModal(id);
    } else if (dashAction === 'block') {
      const reason = await confirmDialog({
        title: 'Blokir Perangkat',
        message: `Blokir "${name}"? Sesi aktif akan langsung dihentikan.`,
        confirmText: 'Blokir Perangkat',
        cancelText: 'Batal',
        danger: true,
        inputLabel: 'Alasan pemblokiran',
        inputPlaceholder: 'Contoh: Akses tidak dikenal',
      });
      if (!reason) return;
      try {
        await window.RemotsApi.patch(`/devices/${id}/block`, { reason });
        showToast('Perangkat berhasil diblokir', 'warning');
        loadDashboard();
      } catch (err) {
        showToast(err.message, 'error');
      }
    } else if (dashAction === 'unblock') {
      try {
        await window.RemotsApi.patch(`/devices/${id}/unblock`, {});
        showToast('Blokir perangkat dibuka', 'success');
        loadDashboard();
      } catch (err) {
        showToast(err.message, 'error');
      }
    }
  });

  activeSessionsBody.addEventListener('click', async (e) => {
    const btn = e.target.closest('button[data-end-session]');
    if (!btn) return;
    const ok = await confirmDialog({
      title: 'Putuskan Sesi Remote',
      message: 'Menghentikan sesi ini akan langsung menutup tayangan layar di kedua perangkat.',
      confirmText: 'Putuskan Sekarang',
      cancelText: 'Batal',
      danger: true,
    });
    if (!ok) return;
    try {
      await window.RemotsApi.post(`/sessions/${btn.dataset.endSession}/end`, { reason: 'Diputuskan admin dari dasbor' });
      showToast('Sesi remote berhasil diputuskan', 'warning');
      loadDashboard();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  document.getElementById('fitMapBoundsBtn').addEventListener('click', () => {
    const coords = cachedDevices
      .filter((d) => typeof d.latitude === 'number' && typeof d.longitude === 'number')
      .map((d) => [d.latitude, d.longitude]);
    if (coords.length > 0 && mapInstance) {
      mapInstance.fitBounds(window.L.latLngBounds(coords).pad(0.25), { maxZoom: 12 });
    } else {
      showToast('Belum ada perangkat dengan koordinat lokasi.', 'info');
    }
  });

  document.getElementById('closeDashDetailBtn').onclick = () => detailBackdrop.classList.remove('open');
  document.getElementById('refreshDashboardBtn').addEventListener('click', loadDashboard);
  searchInput.addEventListener('input', renderDevicesTable);
  statusFilter.addEventListener('change', renderDevicesTable);

  setInterval(() => {
    document.querySelectorAll('[data-dash-started]').forEach((el) => {
      const sec = Math.max(0, Math.floor((Date.now() - new Date(el.dataset.dashStarted).getTime()) / 1000));
      el.textContent = formatDuration(sec);
    });
  }, 1000);

  connectRealtime({
    'device:online': (d) => {
      showToast(`${d.deviceName || 'Perangkat'} baru saja online (${d.lastIp || 'IP terdeteksi'})`, 'success');
      loadDashboard();
    },
    'device:offline': (d) => {
      showToast(`${d.deviceName || 'Perangkat'} offline`, 'warning');
      loadDashboard();
    },
    'device:telemetry': ({ device }) => {
      if (!device) return;
      const idx = cachedDevices.findIndex((item) => item.id === device.id);
      if (idx >= 0) {
        cachedDevices[idx] = { ...cachedDevices[idx], ...device };
      } else {
        cachedDevices.unshift(device);
      }
      renderMapMarkers(cachedDevices);
      renderDevicesTable();
    },
    'device:registered': () => loadDashboard(),
    'session:started': () => {
      showToast('Sesi remote baru dimulai', 'info');
      loadDashboard();
    },
    'session:ended': () => loadDashboard(),
  });

  loadDashboard();
})();
