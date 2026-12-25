(() => {
  window.RemotsUI.initTheme();
  window.RemotsUI.refreshIcons();

  const form = document.getElementById('loginForm');
  const usernameInput = document.getElementById('username');
  const passwordInput = document.getElementById('password');
  const toggleBtn = document.getElementById('togglePasswordBtn');
  const errorBox = document.getElementById('loginError');
  const submitBtn = document.getElementById('loginSubmitBtn');
  const btnLabel = document.getElementById('loginBtnLabel');

  window.RemotsApi.get('/auth/me')
    .then(() => {
      window.location.href = '/index.html';
    })
    .catch(() => {});

  toggleBtn.addEventListener('click', () => {
    const isPassword = passwordInput.type === 'password';
    passwordInput.type = isPassword ? 'text' : 'password';
    toggleBtn.setAttribute('aria-label', isPassword ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi');
    const icon = document.getElementById('eyeIcon');
    if (icon) {
      icon.setAttribute('data-lucide', isPassword ? 'eye-off' : 'eye');
      window.RemotsUI.refreshIcons();
    }
  });

  function showError(msg) {
    errorBox.textContent = msg;
    errorBox.style.display = 'block';
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    errorBox.style.display = 'none';

    const username = usernameInput.value.trim();
    const password = passwordInput.value;

    if (username.length < 3) {
      showError('Username minimal harus 3 karakter.');
      return;
    }
    if (password.length < 6) {
      showError('Kata sandi minimal harus 6 karakter.');
      return;
    }

    submitBtn.disabled = true;
    btnLabel.textContent = 'Sedang masuk...';

    try {
      await window.RemotsApi.post('/auth/login', { username, password });
      window.location.href = '/index.html';
    } catch (err) {
      showError(err.message || 'Autentikasi gagal. Periksa username atau kata sandi.');
      submitBtn.disabled = false;
      btnLabel.textContent = 'Masuk ke Konsol';
    }
  });
})();
