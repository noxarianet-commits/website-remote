const env = require('../config/env');
const { generateTurnCredentials } = require('../utils/crypto');

function getIceServersForParticipant({ sessionId, deviceId }) {
  const stunServers = [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun.cloudflare.com:3478' },
  ];

  const turnUrls = env.turnServerUrls.filter((u) => u.startsWith('turn:') || u.startsWith('turns:'));
  const extraStunUrls = env.turnServerUrls.filter((u) => u.startsWith('stun:'));

  const iceServers = [
    ...extraStunUrls.map((url) => ({ urls: url })),
    ...stunServers,
  ];

  if (turnUrls.length > 0) {
    if (env.turnUsername && env.turnCredential) {
      iceServers.push({
        urls: turnUrls,
        username: env.turnUsername,
        credential: env.turnCredential,
      });
    } else if (env.turnSecret) {
      const creds = generateTurnCredentials({
        userId: `${sessionId}_${deviceId}`,
        turnSecret: env.turnSecret,
        ttlSeconds: 43200,
      });

      iceServers.push({
        urls: turnUrls,
        username: creds.username,
        credential: creds.credential,
      });
    }
  }

  return {
    iceServers,
    iceTransportPolicy: 'all',
    ttlSeconds: 43200,
  };
}

module.exports = { getIceServersForParticipant };
