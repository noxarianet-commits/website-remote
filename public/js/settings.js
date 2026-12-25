(async () => {
  const {
    initTheme,
    refreshIcons,
    showToast,
    confirmDialog,
    initSidebarShell,
    requireAdminAuth,
    connectRealtime,
  } = window.RemotsUI;

  initTheme();
  initSidebarShell('settings');
  refreshIcons();

  const admin = await requireAdminAuth();
  if (!admin) return;

  const form = document.getElementById('settingsForm');
  const saveBtn = document.getElementById('saveSettingsBtn');

  async function loadSettings() {
    try {
      const { settings } = await window.RemotsApi.get('/admin/settings');
      document.getElementById('connectionCodeTtlSeconds').value = settings.connectionCodeTtlSeconds;
      document.getElementById('requestTtlSeconds').value = settings.requestTtlSeconds;
      document.getElementById('maxSessionDurationSeconds').value = settings.maxSessionDurationSeconds;
      document.getElementById('heartbeatTimeoutSeconds').value = settings.heartbeatTimeoutSeconds;
      document.getElementById('allowNewRegistrations').checked = Boolean(settings.allowNewRegistrations);
      document.getElementById('requireAccessibilityForInput').checked = Boolean(settings.requireAccessibilityForInput);
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const ok = await confirmDialog({
      title: 'Perbarui Pengaturan Sistem',
      message: 'Terapkan perubahan konfigurasi koneksi dan keamanan di seluruh sistem REMOTS?',
      confirmText: 'Terapkan Perubahan',
    });
    if (!ok) return;

    saveBtn.disabled = true;
    try {
      await window.RemotsApi.patch('/admin/settings', {
        connectionCodeTtlSeconds: Number(document.getElementById('connectionCodeTtlSeconds').value),
        requestTtlSeconds: Number(document.getElementById('requestTtlSeconds').value),
        maxSessionDurationSeconds: Number(document.getElementById('maxSessionDurationSeconds').value),
        heartbeatTimeoutSeconds: Number(document.getElementById('heartbeatTimeoutSeconds').value),
        allowNewRegistrations: document.getElementById('allowNewRegistrations').checked,
        requireAccessibilityForInput: document.getElementById('requireAccessibilityForInput').checked,
      });
      showToast('Pengaturan sistem berhasil diperbarui', 'success');
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      saveBtn.disabled = false;
    }
  });

  connectRealtime();
  loadSettings();
})();
