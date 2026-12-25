const crypto = require('crypto');

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function sha256(value) {
  return crypto.createHash('sha256').update(String(value)).digest('hex');
}

function randomHex(bytes = 32) {
  return crypto.randomBytes(bytes).toString('hex');
}

function generateConnectionCode() {
  const bytes = crypto.randomBytes(8);
  let raw = '';
  for (let i = 0; i < 8; i += 1) {
    raw += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  }
  return `${raw.slice(0, 4)}-${raw.slice(4, 8)}`;
}

function normalizeConnectionCode(code) {
  const clean = String(code || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
  if (clean.length !== 8) {
    return null;
  }
  return `${clean.slice(0, 4)}-${clean.slice(4, 8)}`;
}

function generateTurnCredentials({ userId, turnSecret, ttlSeconds = 3600 }) {
  const expiryTimestamp = Math.floor(Date.now() / 1000) + ttlSeconds;
  const username = `${expiryTimestamp}:${userId}`;
  const hmac = crypto.createHmac('sha1', turnSecret);
  hmac.update(username);
  const credential = hmac.digest('base64');
  return { username, credential, ttlSeconds, expiresAt: expiryTimestamp * 1000 };
}

module.exports = {
  sha256,
  randomHex,
  generateConnectionCode,
  normalizeConnectionCode,
  generateTurnCredentials,
};
