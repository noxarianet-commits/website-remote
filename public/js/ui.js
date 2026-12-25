(() => {
  const THEME_KEY = 'remots_theme';

  function escapeHtml(value) {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem(THEME_KEY, theme);
  }

  function initTheme() {
    const saved = localStorage.getItem(THEME_KEY) || 'light';
    applyTheme(saved);
    const btn = document.getElementById('themeToggleBtn');
    if (btn) {
      btn.addEventListener('click', () => {
        const current = document.documentElement.getAttribute('data-theme') || 'light';
        applyTheme(current === 'dark' ? 'light' : 'dark');
      });
    }
  }

  function refreshIcons() {
    if (window.lucide && typeof window.lucide.createIcons === 'function') {
      window.lucide.createIcons();
    }
  }

  function showToast(message, type = 'info') {
    let container = document.getElementById('toastContainer');
    if (!container) {
      container = document.createElement('div');
      container.id = 'toastContainer';
      container.className = 'toast-container';
      document.body.appendChild(container);
    }

    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.innerHTML = `<span>${escapeHtml(message)}</span>`;
    container.appendChild(toast);

    setTimeout(() => {
      toast.remove();
    }, 4200);
  }

  function confirmDialog({
    title,
    message,
    confirmText = 'Konfirmasi',
    cancelText = 'Batal',
    danger = false,
    inputLabel = null,
    inputPlaceholder = '',
  }) {
    return new Promise((resolve) => {
      let backdrop = document.getElementById('remotsConfirmBackdrop');
      if (!backdrop) {
        backdrop = document.createElement('div');
        backdrop.id = 'remotsConfirmBackdrop';
        backdrop.className = 'modal-backdrop';
        document.body.appendChild(backdrop);
      }

      backdrop.innerHTML = `
        <div class="modal" role="dialog" aria-modal="true">
          <div class="modal-header">
            <h3 class="card-title">${escapeHtml(title)}</h3>
            <button type="button" class="icon-btn" id="confirmCloseBtn" aria-label="Tutup">✕</button>
          </div>
          <div class="modal-body">
            <p style="margin-top:0;color:var(--text-secondary)">${escapeHtml(message)}</p>
            ${
              inputLabel
                ? `<div class="form-group" style="margin-bottom:0">
                     <label class="form-label">${escapeHtml(inputLabel)}</label>
                     <input type="text" class="input" id="confirmInputField" placeholder="${escapeHtml(inputPlaceholder)}" />
                   </div>`
                : ''
            }
          </div>
          <div class="modal-footer">
            <button type="button" class="btn btn-secondary" id="confirmCancelBtn">${escapeHtml(cancelText)}</button>
            <button type="button" class="btn ${danger ? 'btn-danger' : 'btn-primary'}" id="confirmOkBtn">${escapeHtml(confirmText)}</button>
          </div>
        </div>
      `;

      const close = (result) => {
        backdrop.classList.remove('open');
        resolve(result);
      };

      backdrop.classList.add('open');
      document.getElementById('confirmCloseBtn').onclick = () => close(null);
      document.getElementById('confirmCancelBtn').onclick = () => close(null);
      document.getElementById('confirmOkBtn').onclick = () => {
        if (inputLabel) {
          const val = document.getElementById('confirmInputField').value.trim();
          if (!val) {
            showToast('Silakan isi alasan terlebih dahulu sebelum melanjutkan.', 'warning');
            return;
          }
          close(val);
        } else {
          close(true);
        }
      };
    });
  }

  function formatDate(iso) {
    if (!iso) return '—';
    const d = new Date(iso);
    return d.toLocaleString('id-ID', {
      year: 'numeric',
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  }

  function formatDuration(seconds) {
    const s = Math.max(0, Number(seconds) || 0);
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const sec = s % 60;
    if (h > 0) return `${h}j ${m}m ${sec}d`;
    if (m > 0) return `${m}m ${sec}d`;
    return `${sec}d`;
  }

  function renderSkeletonRows(cols, rows = 5) {
    return Array.from({ length: rows })
      .map(
        () =>
          `<tr>${Array.from({ length: cols })
            .map(() => `<td><div class="skeleton" style="height:14px;width:85%"></div></td>`)
            .join('')}</tr>`
      )
      .join('');
  }

  function renderEmptyState(title, subtitle) {
    return `
      <div class="state-box">
        <i data-lucide="inbox" style="width:32px;height:32px;color:var(--text-muted)"></i>
        <h3>${escapeHtml(title)}</h3>
        <p style="margin:0">${escapeHtml(subtitle)}</p>
      </div>
    `;
  }

  function renderErrorState(message, retryId = 'retryBtn') {
    return `
      <div class="state-box">
        <i data-lucide="alert-triangle" style="width:32px;height:32px;color:var(--danger)"></i>
        <h3>Gagal memuat data</h3>
        <p style="margin:0 0 14px">${escapeHtml(message)}</p>
        <button class="btn btn-secondary btn-sm" id="${retryId}">Coba Lagi</button>
      </div>
    `;
  }

  function initSidebarShell(activeKey) {
    const sidebar = document.getElementById('sidebar');
    const backdrop = document.getElementById('sidebarBackdrop');
    const menuBtn = document.getElementById('mobileMenuBtn');

    if (sidebar && activeKey) {
      sidebar.querySelectorAll('.nav-item').forEach((link) => {
        if (link.dataset.nav === activeKey) link.classList.add('active');
      });
    }

    if (menuBtn && sidebar && backdrop) {
      menuBtn.addEventListener('click', () => {
        sidebar.classList.toggle('open');
        backdrop.classList.toggle('open');
      });
      backdrop.addEventListener('click', () => {
        sidebar.classList.remove('open');
        backdrop.classList.remove('open');
      });
    }

    const logoutBtn = document.getElementById('logoutBtn');
    if (logoutBtn) {
      logoutBtn.addEventListener('click', async () => {
        try {
          await window.RemotsApi.post('/auth/logout', {});
        } catch (_err) {
          // abaikan
        }
        window.location.href = '/login.html';
      });
    }
  }

  async function requireAdminAuth() {
    try {
      const data = await window.RemotsApi.get('/auth/me');
      const nameEl = document.getElementById('adminUsernameDisplay');
      const avatarEl = document.getElementById('adminAvatar');
      if (nameEl) nameEl.textContent = data.admin.displayName || data.admin.username;
      if (avatarEl) avatarEl.textContent = (data.admin.username || 'A').slice(0, 2).toUpperCase();
      return data.admin;
    } catch (_err) {
      window.location.href = '/login.html';
      return null;
    }
  }

  function connectRealtime(handlers = {}) {
    if (typeof window.io !== 'function') return null;
    const socket = window.io(window.REMOTS_CONFIG.SOCKET_URL, {
      withCredentials: true,
      transports: ['websocket', 'polling'],
    });

    const pill = document.getElementById('realtimeStatusPill');
    const onlineLabel = pill?.dataset?.onlineLabel || 'Langsung';
    const offlineLabel = pill?.dataset?.offlineLabel || 'Terputus';
    socket.on('connect', () => {
      if (pill) {
        pill.className = 'badge badge-success';
        pill.innerHTML = `<span class="badge-dot"></span>${escapeHtml(onlineLabel)}`;
      }
    });
    socket.on('disconnect', () => {
      if (pill) {
        pill.className = 'badge badge-neutral';
        pill.innerHTML = `<span class="badge-dot"></span>${escapeHtml(offlineLabel)}`;
      }
    });

    Object.entries(handlers).forEach(([event, fn]) => {
      socket.on(event, fn);
    });

    return socket;
  }

  window.RemotsUI = {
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
  };
})();
