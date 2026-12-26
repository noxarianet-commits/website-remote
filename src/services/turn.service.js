const env = require('../config/env');
const { generateTurnCredentials } = require('../utils/crypto');

function getIceServersForParticipant({ sessionId, deviceId }) {
  const defaultStuns = [
    'stun:stun.l.google.com:19302',
    'stun:stun.cloudflare.com:3478',
  ];

  const turnUrls = env.turnServerUrls.filter((u) => u.startsWith('turn:') || u.startsWith('turns:'));
  const extraStunUrls = env.turnServerUrls.filter((u) => u.startsWith('stun:'));
  const uniqueStuns = Array.from(new Set([...extraStunUrls.slice(0, 1), ...defaultStuns])).slice(0, 2);

  const iceServers = uniqueStuns.map((url) => ({ urls: url }));

  if (turnUrls.length > 0 && env.turnSecret) {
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
  } else if (turnUrls.length > 0 && env.turnUsername && env.turnCredential) {
    iceServers.push({
      urls: turnUrls,
      username: env.turnUsername,
      credential: env.turnCredential,
    });
  }

  return {
    iceServers,
    iceTransportPolicy: 'all',
    ttlSeconds: 43200,
  };
}

module.exports = { getIceServersForParticipant };
