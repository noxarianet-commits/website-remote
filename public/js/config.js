window.REMOTS_CONFIG = {
  API_BASE_URL:
    window.location.hostname === 'noxarianet.web.id'
      ? 'https://noxarianet.biz.id/api'
      : '/api',
  SOCKET_URL:
    window.location.hostname === 'noxarianet.web.id'
      ? 'https://noxarianet.biz.id'
      : window.location.origin,
};
