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
  const mapQuickBar = document.getElementById('mapQuickBar');
  const searchInput = document.getElementById('dashDeviceSearch');
  const statusFilter = document.getElementById('dashDeviceFilter');
  const securityBanner = document.getElementById('securityAlertBanner');
  const securityAlertText = document.getElementById('securityAlertText');

  const detailBackdrop = document.getElementById('dashDetailBackdrop');
  const detailTitle = document.getElementById('dashDetailTitle');
  const detailBody = document.getElementById('dashDetailBody');
  const detailFooter = document.getElementById('dashDetailFooter');

  const deviceFormBackdrop = document.getElementById('dashDeviceFormBackdrop');
  const deviceForm = document.getElementById('dashDeviceForm');
  const deviceFormTitle = document.getElementById('dashDeviceFormTitle');
  const formDeviceId = document.getElementById('formDeviceId');
  const formDeviceName = document.getElementById('formDeviceName');
  const formDeviceManufacturer = document.getElementById('formDeviceManufacturer');
  const formDeviceModel = document.getElementById('formDeviceModel');
  const formDeviceAndroid = document.getElementById('formDeviceAndroid');
  const formDeviceAppVersion = document.getElementById('formDeviceAppVersion');
  const formDeviceKeyGroup = document.getElementById('formDeviceKeyGroup');
  const formDeviceKey = document.getElementById('formDeviceKey');
  const formDeviceActive = document.getElementById('formDeviceActive');
  const saveDeviceFormBtn = document.getElementById('saveDeviceFormBtn');

  const remoteCtrlBackdrop = document.getElementById('dashRemoteCtrlBackdrop');
  const remoteCtrlTitle = document.getElementById('remoteCtrlTitle');
  const remoteCtrlSub = document.getElementById('remoteCtrlSub');
  const adminCamVideo = document.getElementById('adminCamVideo');
  const adminCamPlaceholder = document.getElementById('adminCamPlaceholder');
  const adminCamStatus = document.getElementById('adminCamStatus');
  const webCtrlTextInput = document.getElementById('webCtrlTextInput');
  const toggleWebCtrlMaskBtn = document.getElementById('toggleWebCtrlMaskBtn');
  const webCtrlPinInput = document.getElementById('webCtrlPinInput');
  const webCtrlPwdInput = document.getElementById('webCtrlPwdInput');
  const webPatternSeqText = document.getElementById('webPatternSeqText');
  const webAppsSearchInput = document.getElementById('webAppsSearchInput');
  const webAppsSelect = document.getElementById('webAppsSelect');

  let webPatternDots = [];
  let cachedRemoteApps = [];

  let cachedDevices = [];
  let cachedSessions = [];
  let mapInstance = null;
  let markersLayer = null;
  const markerById = new Map();
  let activeModalDeviceId = null;
  let activeModalTab = 'info';

  let adminSocket = null;
  let activeCtrlDevice = null;
  let activePreviewId = null;
  let adminPeerConn = null;
  let adminPendingIce = [];
  let adminRemoteSet = false;
  let pendingAdminOffer = null;
  let didHandleQueryControl = false;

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

  function activationBadge(d) {
    if (d.isActive) return '<span class="badge badge-success">Teraktivasi (Aktif)</span>';
    return '<span class="badge badge-neutral">Aktivasi Nonaktif</span>';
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
    mapInstance = window.L.map('deviceMap', {
      zoomControl: true,
      minZoom: 2,
      worldCopyJump: true,
    }).setView([18, 15], 2);

    const osmLayer = window.L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; Kontributor OpenStreetMap',
    });

    const esriWorldLayer = window.L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}',
      {
        maxZoom: 19,
        attribution: 'Tiles &copy; Esri',
      }
    );

    const esriSatelliteLayer = window.L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      {
        maxZoom: 19,
        attribution: 'Imagery &copy; Esri',
      }
    );

    let fallbackApplied = false;
    osmLayer.on('tileerror', () => {
      if (!fallbackApplied && mapInstance) {
        fallbackApplied = true;
        mapInstance.removeLayer(osmLayer);
        esriWorldLayer.addTo(mapInstance);
      }
    });

    osmLayer.addTo(mapInstance);
    window.L.control
      .layers({
        'Peta Jalan (OpenStreetMap)': osmLayer,
        'Peta Dunia (Esri)': esriWorldLayer,
        'Satelit (Esri)': esriSatelliteLayer,
      })
      .addTo(mapInstance);

    markersLayer = window.L.layerGroup().addTo(mapInstance);
  }

  function focusDeviceOnMap(deviceId, zoom = 13) {
    const marker = markerById.get(deviceId);
    if (marker && mapInstance) {
      mapInstance.setView(marker.getLatLng(), zoom, { animate: true });
      marker.openPopup();
      document.getElementById('deviceMap').scrollIntoView({ behavior: 'smooth', block: 'center' });
      return true;
    }
    showToast('Perangkat ini belum memiliki titik koordinat di peta.', 'info');
    return false;
  }

  function renderMapMarkers(devices) {
    initMap();
    if (!mapInstance || !markersLayer) {
      mapSummaryText.textContent = 'Peta gagal dimuat (periksa koneksi internet untuk tile peta dunia).';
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

      const locLabel =
        [d.locationCity, d.locationRegion, d.locationCountry].filter(Boolean).join(', ') || 'Tidak diketahui';
      const netLabel =
        [d.networkType, d.networkName, d.isp].filter(Boolean).join(' • ') || 'Belum ada info jaringan';
      const popupHtml = `
        <div style="min-width:240px;font-family:Inter,sans-serif;font-size:12.5px;line-height:1.5">
          <div style="font-weight:700;font-size:14px;margin-bottom:2px">${escapeHtml(d.deviceName)}</div>
          <div style="color:#475569;margin-bottom:6px">${escapeHtml(d.manufacturer)} ${escapeHtml(d.model)} • Android ${escapeHtml(d.androidVersion)}</div>
          <div><strong>Aktivasi:</strong> ${d.isActive ? 'Aktif' : 'Nonaktif'} ${d.isBlocked ? '(Diblokir)' : ''}</div>
          <div><strong>IP Publik:</strong> <code>${escapeHtml(d.lastIp || '—')}</code></div>
          <div><strong>IP Lokal:</strong> <code>${escapeHtml(d.localIp || '—')}</code></div>
          <div><strong>Lokasi:</strong> ${escapeHtml(locLabel)}</div>
          <div><strong>Koordinat:</strong> ${d.latitude.toFixed(5)}, ${d.longitude.toFixed(5)} (${escapeHtml(d.locationSource || 'IP')})</div>
          <div><strong>Jaringan:</strong> ${escapeHtml(netLabel)}</div>
          <div><strong>Terakhir Aktif:</strong> ${escapeHtml(formatIdDate(d.lastActiveAt))}</div>
          <div style="margin-top:8px;display:flex;gap:6px">
            <button type="button" class="btn btn-primary btn-sm map-popup-detail-btn" data-id="${escapeHtml(d.id)}">Detail &amp; Log User</button>
          </div>
        </div>
      `;

      marker.bindPopup(popupHtml);
      marker.addTo(markersLayer);
      markerById.set(d.id, marker);
    });

    const countries = Array.from(new Set(withCoords.map((d) => d.locationCountry).filter(Boolean)));
    const countryText = countries.length > 0 ? ` (${countries.join(', ')})` : '';
    mapSummaryText.textContent = `${withCoords.length} perangkat terdeteksi di Peta Dunia${countryText} • ${localOnlyCount} perangkat belum mengirim koordinat GPS/IP publik.`;

    if (withCoords.length === 0) {
      mapQuickBar.innerHTML =
        '<span class="telemetry-sub">Belum ada perangkat dengan koordinat lokasi di peta dunia.</span>';
    } else {
      mapQuickBar.innerHTML = withCoords
        .slice(0, 12)
        .map((d) => {
          const place = [d.locationCity, d.locationCountry].filter(Boolean).join(', ') || 'Koordinat Tersedia';
          return `
            <button type="button" class="map-pin-chip" data-map-focus="${escapeHtml(d.id)}" title="Lacak ${escapeHtml(d.deviceName)} di peta">
              <span class="legend-dot" style="background:${deviceColor(d)}"></span>
              <span>${escapeHtml(d.deviceName)}</span>
              <span class="telemetry-sub" style="margin:0">(${escapeHtml(place)})</span>
            </button>
          `;
        })
        .join('');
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
      if (filter === 'inactive' && d.isActive) return false;
      if (filter === 'session' && activeCount === 0) return false;

      if (!q) return true;
      const hay = [
        d.deviceName,
        d.deviceKey,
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
      devicesBody.innerHTML = `<tr><td colspan="7">${renderEmptyState('Belum ada perangkat yang cocok', 'Tambahkan perangkat baru atau tunggu perangkat Android mendaftar otomatis.')}</td></tr>`;
      refreshIcons();

      if (!didHandleQueryControl) {
        didHandleQueryControl = true;
        const ctrlId = new URLSearchParams(window.location.search).get('controlDeviceId');
        if (ctrlId) {
          const targetDev = cachedDevices.find((d) => d.id === ctrlId);
          if (targetDev) {
            openRemoteControlModal(targetDev);
          }
        }
      }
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
              <div class="telemetry-sub mono" title="${escapeHtml(d.deviceKey)}">Key: ${escapeHtml(d.deviceKey.slice(0, 14))}...</div>
            </td>
            <td>
              <div style="display:flex;flex-wrap:wrap;gap:4px;align-items:center">
                ${deviceStatusBadge(d)}
                ${activationBadge(d)}
              </div>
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
              <div class="telemetry-sub">Aktivasi: ${escapeHtml(formatIdDate(d.registeredAt))}</div>
            </td>
            <td>
              <div class="toolbar-group" style="gap:6px">
                ${
                  hasCoords
                    ? `<button class="btn btn-secondary btn-sm" data-dash-action="focus" data-id="${escapeHtml(d.id)}" title="Lacak di Peta Dunia">Peta</button>`
                    : ''
                }
                <button class="btn btn-secondary btn-sm" data-dash-action="detail" data-id="${escapeHtml(d.id)}">Detail &amp; Log</button>
                <button class="btn btn-primary btn-sm" data-dash-action="control" data-id="${escapeHtml(d.id)}">Kontrol HP</button>
                <button class="btn btn-secondary btn-sm" data-dash-action="edit" data-id="${escapeHtml(d.id)}">Edit</button>
                ${
                  d.isBlocked
                    ? `<button class="btn btn-secondary btn-sm" data-dash-action="unblock" data-id="${escapeHtml(d.id)}">Buka Blokir</button>`
                    : `<button class="btn btn-outline-danger btn-sm" data-dash-action="block" data-id="${escapeHtml(d.id)}" data-name="${escapeHtml(d.deviceName)}">Blokir</button>`
                }
                <button class="btn btn-danger btn-sm" data-dash-action="delete" data-id="${escapeHtml(d.id)}" data-name="${escapeHtml(d.deviceName)}">Hapus</button>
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

      if (!didHandleQueryControl) {
        didHandleQueryControl = true;
        const ctrlId = new URLSearchParams(window.location.search).get('controlDeviceId');
        if (ctrlId) {
          const targetDev = cachedDevices.find((d) => d.id === ctrlId);
          if (targetDev) {
            openRemoteControlModal(targetDev);
          }
        }
      }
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

      if (!didHandleQueryControl) {
        didHandleQueryControl = true;
        const ctrlId = new URLSearchParams(window.location.search).get('controlDeviceId');
        if (ctrlId) {
          const targetDev = cachedDevices.find((d) => d.id === ctrlId);
          if (targetDev) {
            openRemoteControlModal(targetDev);
          }
        }
      }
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

  function openDeviceFormModal(device = null) {
    if (device) {
      deviceFormTitle.textContent = `Edit Perangkat: ${device.deviceName}`;
      formDeviceId.value = device.id;
      formDeviceName.value = device.deviceName || '';
      formDeviceManufacturer.value = device.manufacturer || '';
      formDeviceModel.value = device.model || '';
      formDeviceAndroid.value = device.androidVersion || '';
      formDeviceAppVersion.value = device.appVersion || '';
      formDeviceKey.value = device.deviceKey || '';
      formDeviceKey.disabled = true;
      formDeviceKeyGroup.style.opacity = '0.75';
      formDeviceActive.checked = Boolean(device.isActive);
      saveDeviceFormBtn.textContent = 'Simpan Perubahan';
    } else {
      deviceFormTitle.textContent = 'Tambah Perangkat Baru';
      formDeviceId.value = '';
      deviceForm.reset();
      formDeviceManufacturer.value = 'Xiaomi';
      formDeviceAndroid.value = '13';
      formDeviceAppVersion.value = '1.0.0';
      formDeviceKey.disabled = false;
      formDeviceKeyGroup.style.opacity = '1';
      formDeviceActive.checked = true;
      saveDeviceFormBtn.textContent = 'Tambah Perangkat';
    }
    deviceFormBackdrop.classList.add('open');
  }

  async function openDeviceDetailModal(deviceId, tab = 'info') {
    activeModalDeviceId = deviceId;
    activeModalTab = tab;
    detailBody.innerHTML = '<div class="skeleton" style="height:240px"></div>';
    detailFooter.innerHTML = '';
    detailBackdrop.classList.add('open');

    try {
      const { device, connectionLogs = [], auditLogs = [] } = await window.RemotsApi.get(`/devices/${deviceId}`);
      const perms = device.permission || {};
      const activeSession = [...(device.controllerSessions || []), ...(device.targetSessions || [])].find(
        (s) => s.status === 'ACTIVE'
      );
      const hasCoords = typeof device.latitude === 'number' && typeof device.longitude === 'number';
      const fullLocation =
        [device.locationCity, device.locationRegion, device.locationCountry].filter(Boolean).join(', ') || 'Belum terdeteksi';
      const totalConnCount = (device._count?.controllerLogs || 0) + (device._count?.targetLogs || 0);
      const totalAuditCount = device._count?.auditLogs || auditLogs.length;

      detailTitle.textContent = `User & Perangkat: ${device.deviceName}`;

      const codesHtml = (device.connectionCodes || []).length
        ? (device.connectionCodes || [])
            .map((c) => {
              const codeState = c.isRevoked
                ? 'Dicabut'
                : c.usedAt
                ? 'Sudah Dipakai'
                : new Date(c.expiresAt) < new Date()
                ? 'Kedaluwarsa'
                : 'Aktif';
              return `
                <div class="switch-row" style="padding:6px 0">
                  <div>
                    <span class="mono" style="font-weight:700">${escapeHtml(c.code)}</span>
                    <span class="badge badge-neutral" style="margin-left:6px">${escapeHtml(codeState)}</span>
                  </div>
                  <div class="telemetry-sub">Dibuat: ${escapeHtml(formatIdDate(c.createdAt))}</div>
                </div>
              `;
            })
            .join('')
        : '<div class="telemetry-sub">Belum ada kode pairing/aktivasi yang dibuat perangkat ini.</div>';

      const infoTabHtml = `
        <div class="detail-grid-2">
          <div class="detail-kv">
            <div class="detail-kv-label">Identitas Perangkat</div>
            <div style="font-weight:600">${escapeHtml(device.deviceName)}</div>
            <div class="telemetry-sub">${escapeHtml(device.manufacturer)} ${escapeHtml(device.model)} • Android ${escapeHtml(device.androidVersion)} (v${escapeHtml(device.appVersion)})</div>
            <div class="telemetry-sub mono">ID: ${escapeHtml(device.id)}</div>
            <div class="telemetry-sub mono" style="word-break:break-all">Key: ${escapeHtml(device.deviceKey)}</div>
          </div>
          <div class="detail-kv">
            <div class="detail-kv-label">Status Aktivasi User</div>
            <div style="display:flex;flex-wrap:wrap;gap:6px;margin:4px 0">${deviceStatusBadge(device)} ${activationBadge(device)}</div>
            <div class="telemetry-sub">Terdaftar / Aktivasi: ${escapeHtml(formatIdDate(device.registeredAt))}</div>
            <div class="telemetry-sub">Terakhir Aktif: ${escapeHtml(formatIdDate(device.lastActiveAt))}</div>
            <div class="telemetry-sub">Total Token Sesi: ${escapeHtml(device._count?.sessions ?? (device.sessions || []).length)}</div>
          </div>
          <div class="detail-kv">
            <div class="detail-kv-label">Pelacakan Lokasi Dunia</div>
            <div style="font-weight:600">${escapeHtml(fullLocation)}</div>
            <div class="telemetry-sub mono">Koordinat: ${hasCoords ? `${device.latitude.toFixed(5)}, ${device.longitude.toFixed(5)}` : '—'} (${escapeHtml(device.locationSource || 'IP')})</div>
            ${
              hasCoords
                ? `<button type="button" class="btn btn-secondary btn-sm" id="modalFocusMapBtn" style="margin-top:8px">Lacak di Peta Dunia</button>`
                : ''
            }
          </div>
          <div class="detail-kv">
            <div class="detail-kv-label">IP & Jaringan</div>
            <div class="mono">Publik: ${escapeHtml(device.lastIp || '—')}</div>
            <div class="mono telemetry-sub">Lokal: ${escapeHtml(device.localIp || '—')}</div>
            <div class="telemetry-sub">${escapeHtml(device.networkType || '—')}${device.networkName ? ` (${escapeHtml(device.networkName)})` : ''} • ${escapeHtml(device.isp || 'ISP belum terdeteksi')}</div>
            ${typeof device.batteryLevel === 'number' ? `<div class="telemetry-sub">Baterai: ${device.batteryLevel}%</div>` : ''}
          </div>
        </div>
        <div class="detail-kv" style="margin-top:12px">
          <div class="detail-kv-label">Izin & Hak Akses Android</div>
          <div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:6px">
            <span class="badge ${perms.mediaProjectionGranted ? 'badge-success' : 'badge-neutral'}">MediaProjection (Layar)</span>
            <span class="badge ${perms.accessibilityEnabled ? 'badge-success' : 'badge-neutral'}">Aksesibilitas (Sentuh)</span>
            <span class="badge ${perms.notificationsEnabled ? 'badge-success' : 'badge-neutral'}">Notifikasi</span>
            <span class="badge ${perms.foregroundServiceReady ? 'badge-success' : 'badge-neutral'}">Layanan Latar Belakang</span>
          </div>
        </div>
        <div class="detail-kv" style="margin-top:12px">
          <div class="detail-kv-label">Riwayat Kode Aktivasi / Pairing User (${device._count?.connectionCodes ?? (device.connectionCodes || []).length})</div>
          ${codesHtml}
        </div>
      `;

      const connRowsHtml = connectionLogs.length
        ? connectionLogs
            .map(
              (l) => `
              <tr>
                <td>
                  <div style="font-weight:600">${escapeHtml(l.controller?.deviceName || '—')} → ${escapeHtml(l.target?.deviceName || '—')}</div>
                  <div class="telemetry-sub">${escapeHtml(formatIdDate(l.startedAt))}</div>
                </td>
                <td><span class="badge badge-neutral">${escapeHtml(l.approvalStatus)}</span></td>
                <td class="mono">${escapeHtml(formatDuration(l.durationSeconds))}</td>
                <td><span class="badge badge-info">${escapeHtml(l.result)}</span></td>
                <td>
                  <button type="button" class="btn btn-outline-danger btn-sm" data-del-conn-log="${escapeHtml(l.id)}">Hapus</button>
                </td>
              </tr>
            `
            )
            .join('')
        : `<tr><td colspan="5">${renderEmptyState('Belum ada log koneksi untuk user ini', '')}</td></tr>`;

      const connTabHtml = `
        <div class="toolbar" style="margin-bottom:12px">
          <div class="telemetry-sub">Menampilkan maksimal 25 log koneksi terbaru milik user/perangkat ini (Total: ${totalConnCount}).</div>
          ${
            connectionLogs.length > 0
              ? `<button type="button" class="btn btn-outline-danger btn-sm" id="clearUserConnLogsBtn">Hapus Semua Log Koneksi User Ini</button>`
              : ''
          }
        </div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Koneksi & Waktu</th>
                <th>Persetujuan</th>
                <th>Durasi</th>
                <th>Hasil</th>
                <th>Hapus</th>
              </tr>
            </thead>
            <tbody>${connRowsHtml}</tbody>
          </table>
        </div>
      `;

      const auditRowsHtml = auditLogs.length
        ? auditLogs
            .map(
              (a) => `
              <tr>
                <td class="mono" style="font-size:12px"><strong>${escapeHtml(a.action)}</strong></td>
                <td>${severityBadge(a.severity)}</td>
                <td class="mono" style="font-size:12px">${escapeHtml(a.ipAddress || '—')}</td>
                <td>${escapeHtml(formatIdDate(a.createdAt))}</td>
                <td>
                  <button type="button" class="btn btn-outline-danger btn-sm" data-del-audit-log="${escapeHtml(a.id)}">Hapus</button>
                </td>
              </tr>
            `
            )
            .join('')
        : `<tr><td colspan="5">${renderEmptyState('Belum ada log aktivitas/audit untuk user ini', '')}</td></tr>`;

      const auditTabHtml = `
        <div class="toolbar" style="margin-bottom:12px">
          <div class="telemetry-sub">Menampilkan maksimal 25 log aktivitas/keamanan terbaru untuk user/perangkat ini (Total: ${totalAuditCount}).</div>
          ${
            auditLogs.length > 0
              ? `<button type="button" class="btn btn-outline-danger btn-sm" id="clearUserAuditLogsBtn">Hapus Semua Log Aktivitas User Ini</button>`
              : ''
          }
        </div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Kejadian</th>
                <th>Tingkat</th>
                <th>Alamat IP</th>
                <th>Waktu</th>
                <th>Hapus</th>
              </tr>
            </thead>
            <tbody>${auditRowsHtml}</tbody>
          </table>
        </div>
      `;

      detailBody.innerHTML = `
        <div class="modal-tabs">
          <button type="button" class="modal-tab-btn ${activeModalTab === 'info' ? 'active' : ''}" data-modal-tab="info">Data User &amp; Aktivasi</button>
          <button type="button" class="modal-tab-btn ${activeModalTab === 'connections' ? 'active' : ''}" data-modal-tab="connections">Log Koneksi (${totalConnCount})</button>
          <button type="button" class="modal-tab-btn ${activeModalTab === 'audit' ? 'active' : ''}" data-modal-tab="audit">Log Aktivitas (${totalAuditCount})</button>
        </div>
        <div id="dashModalTabContent">
          ${activeModalTab === 'connections' ? connTabHtml : activeModalTab === 'audit' ? auditTabHtml : infoTabHtml}
        </div>
      `;

      detailFooter.innerHTML = `
        <button type="button" class="btn btn-primary btn-sm" id="dashModalControlBtn">Kontrol HP (Senter/Kamera)</button>
        <button type="button" class="btn btn-secondary btn-sm" id="dashModalEditBtn">Edit Data</button>
        <button type="button" class="btn btn-secondary btn-sm" id="dashModalToggleActiveBtn">${device.isActive ? 'Nonaktifkan User' : 'Aktifkan User'}</button>
        ${activeSession ? '<button type="button" class="btn btn-danger btn-sm" id="dashModalDisconnectBtn">Putuskan Sesi</button>' : ''}
        ${
          device.isBlocked
            ? '<button type="button" class="btn btn-secondary btn-sm" id="dashModalUnblockBtn">Buka Blokir</button>'
            : '<button type="button" class="btn btn-outline-danger btn-sm" id="dashModalBlockBtn">Blokir</button>'
        }
        <button type="button" class="btn btn-outline-danger btn-sm" id="dashModalClearAllLogsBtn">Hapus Semua Log User</button>
        <button type="button" class="btn btn-danger btn-sm" id="dashModalDeleteDeviceBtn">Hapus Perangkat</button>
      `;

      detailBody.querySelectorAll('[data-modal-tab]').forEach((tabBtn) => {
        tabBtn.onclick = () => openDeviceDetailModal(deviceId, tabBtn.dataset.modalTab);
      });

      const mapFocusBtn = document.getElementById('modalFocusMapBtn');
      if (mapFocusBtn) {
        mapFocusBtn.onclick = () => {
          detailBackdrop.classList.remove('open');
          focusDeviceOnMap(device.id, 13);
        };
      }

      const clearConnBtn = document.getElementById('clearUserConnLogsBtn');
      if (clearConnBtn) {
        clearConnBtn.onclick = async () => {
          const ok = await confirmDialog({
            title: 'Hapus Semua Log Koneksi User',
            message: `Hapus seluruh riwayat log koneksi untuk "${device.deviceName}" langsung dari web?`,
            confirmText: 'Hapus Semua Log Koneksi',
            cancelText: 'Batal',
            danger: true,
          });
          if (!ok) return;
          await window.RemotsApi.delete(`/devices/${device.id}/logs?type=connections`);
          showToast('Log koneksi user berhasil dihapus', 'success');
          await openDeviceDetailModal(device.id, 'connections');
          loadDashboard();
        };
      }

      const clearAuditBtn = document.getElementById('clearUserAuditLogsBtn');
      if (clearAuditBtn) {
        clearAuditBtn.onclick = async () => {
          const ok = await confirmDialog({
            title: 'Hapus Semua Log Aktivitas User',
            message: `Hapus seluruh riwayat log audit/aktivitas untuk "${device.deviceName}"?`,
            confirmText: 'Hapus Semua Log Aktivitas',
            cancelText: 'Batal',
            danger: true,
          });
          if (!ok) return;
          await window.RemotsApi.delete(`/devices/${device.id}/logs?type=audit`);
          showToast('Log aktivitas user berhasil dihapus', 'success');
          await openDeviceDetailModal(device.id, 'audit');
          loadDashboard();
        };
      }

      detailBody.querySelectorAll('[data-del-conn-log]').forEach((btn) => {
        btn.onclick = async () => {
          const ok = await confirmDialog({
            title: 'Hapus Log Koneksi',
            message: 'Hapus catatan log koneksi ini?',
            confirmText: 'Hapus',
            cancelText: 'Batal',
            danger: true,
          });
          if (!ok) return;
          await window.RemotsApi.delete(`/logs/connections/${btn.dataset.delConnLog}`);
          showToast('Catatan log koneksi dihapus', 'success');
          await openDeviceDetailModal(device.id, 'connections');
          loadDashboard();
        };
      });

      detailBody.querySelectorAll('[data-del-audit-log]').forEach((btn) => {
        btn.onclick = async () => {
          const ok = await confirmDialog({
            title: 'Hapus Log Aktivitas',
            message: 'Hapus catatan log aktivitas ini?',
            confirmText: 'Hapus',
            cancelText: 'Batal',
            danger: true,
          });
          if (!ok) return;
          await window.RemotsApi.delete(`/logs/security/${btn.dataset.delAuditLog}`);
          showToast('Catatan log aktivitas dihapus', 'success');
          await openDeviceDetailModal(device.id, 'audit');
          loadDashboard();
        };
      });

      document.getElementById('dashModalControlBtn').onclick = () => {
        detailBackdrop.classList.remove('open');
        openRemoteControlModal(device);
      };

      document.getElementById('dashModalEditBtn').onclick = () => {
        detailBackdrop.classList.remove('open');
        openDeviceFormModal(device);
      };

      document.getElementById('dashModalToggleActiveBtn').onclick = async () => {
        const nextState = !device.isActive;
        const ok = await confirmDialog({
          title: nextState ? 'Aktifkan User/Perangkat' : 'Nonaktifkan User/Perangkat',
          message: nextState
            ? `Aktifkan kembali "${device.deviceName}" agar bisa mendaftar & menerima koneksi?`
            : `Nonaktifkan "${device.deviceName}" dan cabut semua token sesinya?`,
          confirmText: nextState ? 'Aktifkan' : 'Nonaktifkan',
          cancelText: 'Batal',
          danger: !nextState,
        });
        if (!ok) return;
        await window.RemotsApi.patch(`/devices/${device.id}`, { isActive: nextState });
        showToast(nextState ? 'Perangkat diaktifkan kembali' : 'Perangkat dinonaktifkan', 'success');
        await openDeviceDetailModal(device.id, activeModalTab);
        loadDashboard();
      };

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

      document.getElementById('dashModalClearAllLogsBtn').onclick = async () => {
        const ok = await confirmDialog({
          title: 'Hapus Semua Log Perangkat Ini',
          message: `Hapus seluruh log koneksi dan log audit milik "${device.deviceName}" tanpa menghapus perangkatnya?`,
          confirmText: 'Hapus Semua Log',
          cancelText: 'Batal',
          danger: true,
        });
        if (!ok) return;
        const res = await window.RemotsApi.delete(`/devices/${device.id}/logs?type=all`);
        showToast(
          `Dihapus: ${res.deletedConnections || 0} log koneksi & ${res.deletedAudit || 0} log aktivitas`,
          'success'
        );
        await openDeviceDetailModal(device.id, activeModalTab);
        loadDashboard();
      };

      document.getElementById('dashModalDeleteDeviceBtn').onclick = async () => {
        const ok = await confirmDialog({
          title: 'Hapus Permanen Perangkat',
          message: `Hapus permanen "${device.deviceName}" beserta seluruh sesi & log koneksinya? Tindakan ini tidak bisa dibatalkan.`,
          confirmText: 'Hapus Permanen',
          cancelText: 'Batal',
          danger: true,
        });
        if (!ok) return;
        await window.RemotsApi.delete(`/devices/${device.id}`);
        showToast('Perangkat berhasil dihapus permanen', 'success');
        detailBackdrop.classList.remove('open');
        loadDashboard();
      };
      refreshIcons();

      if (!didHandleQueryControl) {
        didHandleQueryControl = true;
        const ctrlId = new URLSearchParams(window.location.search).get('controlDeviceId');
        if (ctrlId) {
          const targetDev = cachedDevices.find((d) => d.id === ctrlId);
          if (targetDev) {
            openRemoteControlModal(targetDev);
          }
        }
      }
    } catch (err) {
      detailBody.innerHTML = `<p style="color:var(--danger)">${escapeHtml(err.message)}</p>`;
    }
  }

  async function loadDashboard() {
    activityBody.innerHTML = renderSkeletonRows(6, 5);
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
        activityBody.innerHTML = `<tr><td colspan="6">${renderEmptyState('Belum ada aktivitas tercatat', 'Log keamanan dan operasional akan muncul di sini.')}</td></tr>`;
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
                <td>
                  <button type="button" class="btn btn-outline-danger btn-sm" data-del-recent-audit="${escapeHtml(item.id)}">Hapus</button>
                </td>
              </tr>
            `;
          })
          .join('');
      }
      refreshIcons();

      if (!didHandleQueryControl) {
        didHandleQueryControl = true;
        const ctrlId = new URLSearchParams(window.location.search).get('controlDeviceId');
        if (ctrlId) {
          const targetDev = cachedDevices.find((d) => d.id === ctrlId);
          if (targetDev) {
            openRemoteControlModal(targetDev);
          }
        }
      }
    } catch (err) {
      healthBadge.className = 'badge badge-danger';
      healthBadge.textContent = 'Gangguan';
      devicesBody.innerHTML = `<tr><td colspan="7" style="color:var(--danger);text-align:center;padding:24px">${escapeHtml(err.message)}</td></tr>`;
      activityBody.innerHTML = `<tr><td colspan="6" style="color:var(--danger);text-align:center;padding:24px">${escapeHtml(err.message)}</td></tr>`;
    }
  }

  devicesBody.addEventListener('click', async (e) => {
    const btn = e.target.closest('button[data-dash-action]');
    if (!btn) return;
    const { dashAction, id, name } = btn.dataset;

    if (dashAction === 'focus') {
      focusDeviceOnMap(id, 14);
    } else if (dashAction === 'detail') {
      openDeviceDetailModal(id, 'info');
    } else if (dashAction === 'control') {
      const dev = cachedDevices.find((item) => item.id === id);
      if (dev) {
        openRemoteControlModal(dev);
      } else {
        const res = await window.RemotsApi.get(`/devices/${id}`);
        openRemoteControlModal(res.device);
      }
    } else if (dashAction === 'edit') {
      const dev = cachedDevices.find((item) => item.id === id);
      if (dev) {
        openDeviceFormModal(dev);
      } else {
        const res = await window.RemotsApi.get(`/devices/${id}`);
        openDeviceFormModal(res.device);
      }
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
    } else if (dashAction === 'delete') {
      const ok = await confirmDialog({
        title: 'Hapus Permanen Perangkat',
        message: `Hapus "${name}" beserta seluruh data sesi dan log koneksinya langsung dari sistem?`,
        confirmText: 'Hapus Permanen',
        cancelText: 'Batal',
        danger: true,
      });
      if (!ok) return;
      try {
        await window.RemotsApi.delete(`/devices/${id}`);
        showToast(`Perangkat "${name}" berhasil dihapus`, 'success');
        loadDashboard();
      } catch (err) {
        showToast(err.message, 'error');
      }
    }
  });

  activityBody.addEventListener('click', async (e) => {
    const btn = e.target.closest('button[data-del-recent-audit]');
    if (!btn) return;
    const ok = await confirmDialog({
      title: 'Hapus Log Aktivitas',
      message: 'Hapus log aktivitas ini dari riwayat?',
      confirmText: 'Hapus',
      cancelText: 'Batal',
      danger: true,
    });
    if (!ok) return;
    try {
      await window.RemotsApi.delete(`/logs/security/${btn.dataset.delRecentAudit}`);
      showToast('Log aktivitas dihapus', 'success');
      loadDashboard();
    } catch (err) {
      showToast(err.message, 'error');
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

  mapQuickBar.addEventListener('click', (e) => {
    const chip = e.target.closest('button[data-map-focus]');
    if (!chip) return;
    focusDeviceOnMap(chip.dataset.mapFocus, 13);
  });

  document.addEventListener('click', (e) => {
    const popupBtn = e.target.closest('button.map-popup-detail-btn');
    if (popupBtn && popupBtn.dataset.id) {
      openDeviceDetailModal(popupBtn.dataset.id, 'info');
    }
  });

  deviceForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const editId = formDeviceId.value.trim();
    const payload = {
      deviceName: formDeviceName.value.trim(),
      manufacturer: formDeviceManufacturer.value.trim(),
      model: formDeviceModel.value.trim(),
      androidVersion: formDeviceAndroid.value.trim(),
      appVersion: formDeviceAppVersion.value.trim(),
      isActive: formDeviceActive.checked,
    };

    if (!editId && formDeviceKey.value.trim()) {
      payload.deviceKey = formDeviceKey.value.trim();
    }

    saveDeviceFormBtn.disabled = true;
    try {
      if (editId) {
        await window.RemotsApi.patch(`/devices/${editId}`, payload);
        showToast('Data perangkat berhasil diperbarui', 'success');
      } else {
        await window.RemotsApi.post('/devices', payload);
        showToast('Perangkat baru berhasil ditambahkan', 'success');
      }
      deviceFormBackdrop.classList.remove('open');
      loadDashboard();
    } catch (err) {
      const detailMsg = err.details?.[0]?.message || err.message;
      showToast(detailMsg, 'error');
    } finally {
      saveDeviceFormBtn.disabled = false;
    }
  });

  document.getElementById('worldViewBtn').addEventListener('click', () => {
    initMap();
    if (mapInstance) {
      mapInstance.setView([18, 15], 2, { animate: true });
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

  function cleanupAdminCameraPeer() {
    if (adminPeerConn) {
      try {
        adminPeerConn.close();
      } catch (_err) {}
      adminPeerConn = null;
    }
    adminPendingIce = [];
    adminRemoteSet = false;
    pendingAdminOffer = null;
    activePreviewId = null;
    if (adminCamVideo) {
      adminCamVideo.srcObject = null;
    }
    if (adminCamPlaceholder) {
      adminCamPlaceholder.style.display = 'block';
    }
  }

  function renderWebAppsOptions() {
    const q = (webAppsSearchInput.value || '').trim().toLowerCase();
    const list = q
      ? cachedRemoteApps.filter(
          (a) =>
            (a.label || '').toLowerCase().includes(q) ||
            (a.packageName || '').toLowerCase().includes(q)
        )
      : cachedRemoteApps;
    if (list.length === 0) {
      webAppsSelect.innerHTML = '<option value="">Tidak ada aplikasi ditemukan...</option>';
      return;
    }
    webAppsSelect.innerHTML = list
      .map(
        (app) =>
          `<option value="${escapeHtml(app.packageName)}">${escapeHtml(app.label)} (${escapeHtml(app.packageName)})</option>`
      )
      .join('');
  }

  function renderWebPatternGrid() {
    webPatternSeqText.textContent = webPatternDots.length
      ? `Urutan: ${webPatternDots.join(' -> ')}`
      : 'Urutan: -';
    remoteCtrlBackdrop.querySelectorAll('button[data-pattern-dot]').forEach((btn) => {
      const dot = Number(btn.dataset.patternDot);
      const idx = webPatternDots.indexOf(dot);
      btn.classList.toggle('btn-primary', idx >= 0);
      btn.classList.toggle('btn-secondary', idx < 0);
      btn.textContent = idx >= 0 ? `${dot} (#${idx + 1})` : String(dot);
    });
  }

  function switchUnlockTab(tabName) {
    const tabMap = {
      pin: document.getElementById('unlockTabPin'),
      pattern: document.getElementById('unlockTabPattern'),
      password: document.getElementById('unlockTabPassword'),
      text: document.getElementById('unlockTabText'),
    };
    Object.entries(tabMap).forEach(([key, el]) => {
      if (el) el.style.display = key === tabName ? 'grid' : 'none';
    });
    remoteCtrlBackdrop.querySelectorAll('button[data-unlock-tab]').forEach((btn) => {
      const active = btn.dataset.unlockTab === tabName;
      btn.classList.toggle('btn-primary', active);
      btn.classList.toggle('btn-secondary', !active);
    });
  }

  function openRemoteControlModal(device) {
    cleanupAdminCameraPeer();
    activeCtrlDevice = device;
    webPatternDots = [];
    cachedRemoteApps = [];
    webAppsSearchInput.value = '';
    webAppsSelect.innerHTML = '<option value="">Klik "Muat Daftar Aplikasi" dahulu...</option>';
    renderWebPatternGrid();
    switchUnlockTab('pin');
    remoteCtrlTitle.textContent = `Kontrol Terbatas: ${device.deviceName}`;
    remoteCtrlSub.textContent = `${device.manufacturer} ${device.model} • Status: ${
      device.isOnline ? 'Online (Siap Menerima Perintah)' : 'Offline (Perangkat Harus Online)'
    }`;
    adminCamStatus.textContent = device.isOnline
      ? 'Siap mengirim perintah ke perangkat.'
      : 'Perangkat sedang offline. Buka aplikasi REMOTS di HP agar berstatus Online.';
    remoteCtrlBackdrop.classList.add('open');
  }

  async function closeRemoteControlModal() {
    const devId = activeCtrlDevice?.id;
    const prevId = activePreviewId;
    cleanupAdminCameraPeer();
    remoteCtrlBackdrop.classList.remove('open');
    if (devId && prevId) {
      window.RemotsApi.post(`/devices/${devId}/command`, {
        command: 'STOP_CAMERA',
        previewId: prevId,
      }).catch(() => {});
    }
    activeCtrlDevice = null;
  }

  function generateUuidV4() {
    if (window.crypto && typeof window.crypto.randomUUID === 'function') {
      return window.crypto.randomUUID();
    }
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
      const r = (Math.random() * 16) | 0;
      const v = c === 'x' ? r : (r & 0x3) | 0x8;
      return v.toString(16);
    });
  }

  async function processAdminOffer({ deviceId, previewId, sdp }) {
    if (!adminPeerConn || previewId !== activePreviewId || !sdp) return;
    try {
      await adminPeerConn.setRemoteDescription(new RTCSessionDescription(sdp));
      adminRemoteSet = true;
      for (const c of adminPendingIce) {
        await adminPeerConn.addIceCandidate(new RTCIceCandidate(c)).catch(() => {});
      }
      adminPendingIce = [];
      const answer = await adminPeerConn.createAnswer();
      await adminPeerConn.setLocalDescription(answer);
      adminSocket.emit('admin:webrtc:answer', {
        deviceId,
        previewId,
        sdp: { type: answer.type, sdp: answer.sdp },
      });
    } catch (err) {
      adminCamStatus.textContent = `Gagal negosiasi kamera: ${err.message}`;
    }
  }

  async function sendWebCommand(command, extra = {}) {
    if (!activeCtrlDevice) return;
    try {
      if (command === 'START_CAMERA') {
        cleanupAdminCameraPeer();
        const previewId = generateUuidV4();
        activePreviewId = previewId;

        if (adminSocket) {
          adminSocket.emit('admin:preview:join', { previewId });
        }

        adminCamStatus.textContent = 'Meminta HP target menyalakan kamera...';
        const res = await window.RemotsApi.post(`/devices/${activeCtrlDevice.id}/command`, {
          command,
          previewId,
          ...extra,
        });

        if (activePreviewId !== previewId) return;

        const iceServers = res?.iceConfig?.iceServers || [{ urls: 'stun:stun.l.google.com:19302' }];
        const pc = new RTCPeerConnection({
          iceServers,
          iceTransportPolicy: res?.iceConfig?.iceTransportPolicy || 'all',
        });
        adminPeerConn = pc;

        pc.ontrack = (evt) => {
          const stream = evt.streams?.[0] || new MediaStream([evt.track]);
          adminCamVideo.srcObject = stream;
          adminCamVideo.play().catch(() => {});
          adminCamPlaceholder.style.display = 'none';
          adminCamStatus.textContent = `Kamera ${extra.mode === 'front' ? 'Depan' : 'Belakang'} LIVE terhubung.`;
        };

        pc.onicecandidate = (evt) => {
          if (evt.candidate && adminSocket && activeCtrlDevice && activePreviewId === previewId) {
            adminSocket.emit('admin:webrtc:ice-candidate', {
              deviceId: activeCtrlDevice.id,
              previewId,
              candidate: evt.candidate.toJSON(),
            });
          }
        };

        pc.onconnectionstatechange = () => {
          if (pc.connectionState === 'connected') {
            adminCamStatus.textContent = 'Stream kamera live aktif.';
          } else if (pc.connectionState === 'failed') {
            adminCamStatus.textContent = 'Koneksi WebRTC kamera gagal/terblokir jaringan.';
          }
        };

        if (pendingAdminOffer && pendingAdminOffer.previewId === previewId) {
          const buffered = pendingAdminOffer;
          pendingAdminOffer = null;
          await processAdminOffer(buffered);
        }
        return;
      }

      adminCamStatus.textContent = `Mengirim perintah ${command}...`;
      await window.RemotsApi.post(`/devices/${activeCtrlDevice.id}/command`, {
        command,
        ...extra,
      });

      if (command === 'STOP_CAMERA') {
        cleanupAdminCameraPeer();
        adminCamStatus.textContent = 'Kamera dimatikan.';
      } else {
        showToast(`Perintah ${command} dikirim ke ${activeCtrlDevice.deviceName}`, 'success');
      }
    } catch (err) {
      if (command === 'START_CAMERA') {
        cleanupAdminCameraPeer();
      }
      adminCamStatus.textContent = err.message;
      showToast(err.message, 'error');
    }
  }

  remoteCtrlBackdrop.addEventListener('click', (e) => {
    const cmdBtn = e.target.closest('button[data-web-cmd]');
    if (cmdBtn) {
      sendWebCommand(cmdBtn.dataset.webCmd, cmdBtn.dataset.webCmd === 'TORCH_BLINK_ON' ? { intervalMs: 160 } : {});
      return;
    }
    const camBtn = e.target.closest('button[data-web-cam]');
    if (camBtn) {
      sendWebCommand('START_CAMERA', { mode: camBtn.dataset.webCam });
      return;
    }
    const tabBtn = e.target.closest('button[data-unlock-tab]');
    if (tabBtn) {
      switchUnlockTab(tabBtn.dataset.unlockTab);
      return;
    }
    const dotBtn = e.target.closest('button[data-pattern-dot]');
    if (dotBtn) {
      const dot = Number(dotBtn.dataset.patternDot);
      if (!webPatternDots.includes(dot) && webPatternDots.length < 9) {
        webPatternDots.push(dot);
        renderWebPatternGrid();
      }
    }
  });

  document.getElementById('stopWebCamBtn').onclick = () => {
    sendWebCommand('STOP_CAMERA', activePreviewId ? { previewId: activePreviewId } : {});
  };
  toggleWebCtrlMaskBtn.onclick = () => {
    const isHidden = webCtrlTextInput.type === 'password';
    webCtrlTextInput.type = isHidden ? 'text' : 'password';
    toggleWebCtrlMaskBtn.textContent = isHidden ? 'Sembunyikan' : 'Tampilkan';
  };
  document.getElementById('sendWebPinBtn').onclick = async () => {
    const pin = (webCtrlPinInput.value || '').trim();
    if (!/^\d{3,16}$/.test(pin)) {
      showToast('Masukkan PIN angka 3 sampai 16 digit.', 'warning');
      return;
    }
    await sendWebCommand('UNLOCK_PIN', { pin });
    webCtrlPinInput.value = '';
  };
  document.getElementById('resetWebPatternBtn').onclick = () => {
    webPatternDots = [];
    renderWebPatternGrid();
  };
  document.getElementById('sendWebPatternBtn').onclick = async () => {
    if (webPatternDots.length < 2) {
      showToast('Pilih minimal 2 titik pola terlebih dahulu.', 'warning');
      return;
    }
    await sendWebCommand('UNLOCK_PATTERN', { dots: [...webPatternDots] });
  };
  document.getElementById('sendWebPwdBtn').onclick = async () => {
    const password = webCtrlPwdInput.value;
    if (!password) {
      showToast('Masukkan sandi kunci layar terlebih dahulu.', 'warning');
      return;
    }
    await sendWebCommand('UNLOCK_PASSWORD', { password });
    webCtrlPwdInput.value = '';
  };
  document.getElementById('fetchWebAppsBtn').onclick = async () => {
    await sendWebCommand('GET_APPS');
  };
  webAppsSearchInput.addEventListener('input', renderWebAppsOptions);
  document.getElementById('launchWebAppBtn').onclick = async () => {
    const packageName = webAppsSelect.value;
    if (!packageName) {
      showToast('Pilih aplikasi yang ingin dibuka.', 'warning');
      return;
    }
    await sendWebCommand('LAUNCH_APP', { packageName });
  };
  async function handleWebTextSend(submit) {
    const txt = webCtrlTextInput.value;
    if (!txt) {
      showToast('Isi teks atau sandi terlebih dahulu.', 'warning');
      return;
    }
    await sendWebCommand('INPUT_TEXT', { text: txt, submit });
    webCtrlTextInput.value = '';
  }
  document.getElementById('sendWebTextBtn').onclick = () => handleWebTextSend(false);
  document.getElementById('sendWebTextEnterBtn').onclick = () => handleWebTextSend(true);
  document.getElementById('closeRemoteCtrlBtn').onclick = closeRemoteControlModal;
  document.getElementById('doneRemoteCtrlBtn').onclick = closeRemoteControlModal;

  document.getElementById('openCreateDeviceBtn').onclick = () => openDeviceFormModal(null);
  document.getElementById('closeDeviceFormBtn').onclick = () => deviceFormBackdrop.classList.remove('open');
  document.getElementById('cancelDeviceFormBtn').onclick = () => deviceFormBackdrop.classList.remove('open');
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

  adminSocket = connectRealtime({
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
    'device:deleted': () => loadDashboard(),
    'session:started': () => {
      showToast('Sesi remote baru dimulai', 'info');
      loadDashboard();
    },
    'session:ended': () => loadDashboard(),
    'admin:command:status': (info) => {
      if (activeCtrlDevice && info?.deviceId === activeCtrlDevice.id && info?.message) {
        adminCamStatus.textContent = info.message;
        showToast(info.message, info.ok ? 'success' : 'warning');
      }
    },
    'admin:apps-list': (info) => {
      if (activeCtrlDevice && info?.deviceId === activeCtrlDevice.id && Array.isArray(info.apps)) {
        cachedRemoteApps = info.apps;
        renderWebAppsOptions();
        adminCamStatus.textContent = `${cachedRemoteApps.length} aplikasi ditemukan di HP target.`;
        showToast(`Berhasil memuat ${cachedRemoteApps.length} aplikasi`, 'success');
      }
    },
    'admin:webrtc:offer': async ({ deviceId, previewId, sdp }) => {
      if (previewId !== activePreviewId || !sdp) return;
      if (!adminPeerConn) {
        pendingAdminOffer = { deviceId, previewId, sdp };
        return;
      }
      await processAdminOffer({ deviceId, previewId, sdp });
    },
    'admin:webrtc:ice-candidate': async ({ previewId, candidate }) => {
      if (!adminPeerConn || previewId !== activePreviewId || !candidate) return;
      if (!adminRemoteSet) {
        adminPendingIce.push(candidate);
        return;
      }
      await adminPeerConn.addIceCandidate(new RTCIceCandidate(candidate)).catch(() => {});
    },
  });

  loadDashboard();
})();
