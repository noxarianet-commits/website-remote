const test = require('node:test');
const assert = require('node:assert/strict');
const {
  sha256,
  generateConnectionCode,
  normalizeConnectionCode,
  generateTurnCredentials,
} = require('../src/utils/crypto');
const {
  signAdminAccessToken,
  signDeviceAccessToken,
  verifyAccessToken,
} = require('../src/utils/jwt');

test('generateConnectionCode produces 8-char formatted XXXX-XXXX codes', () => {
  const code = generateConnectionCode();
  assert.match(code, /^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
  assert.equal(normalizeConnectionCode(code.toLowerCase().replace('-', '')), code);
  assert.equal(normalizeConnectionCode('invalid'), null);
});

test('sha256 produces deterministic 64-char hex digest', () => {
  const h1 = sha256('REMOTS-TEST');
  const h2 = sha256('REMOTS-TEST');
  assert.equal(h1.length, 64);
  assert.equal(h1, h2);
});

test('generateTurnCredentials produces time-limited coturn HMAC-SHA1 credential', () => {
  const creds = generateTurnCredentials({
    userId: 'session-1_device-1',
    turnSecret: 'super-secret-turn-key',
    ttlSeconds: 600,
  });
  assert.ok(creds.username.endsWith(':session-1_device-1'));
  assert.ok(creds.credential.length > 10);
  assert.equal(creds.ttlSeconds, 600);
});

test('JWT audience isolation separates admin and device tokens', () => {
  const adminToken = signAdminAccessToken({
    id: '11111111-1111-1111-1111-111111111111',
    role: 'SUPER_ADMIN',
    username: 'admin',
  });
  const deviceToken = signDeviceAccessToken({
    id: '22222222-2222-2222-2222-222222222222',
    deviceKey: 'hw-key-123',
  });

  const adminDecoded = verifyAccessToken(adminToken, 'remots-admin');
  assert.equal(adminDecoded.type, 'admin');

  assert.throws(() => verifyAccessToken(deviceToken, 'remots-admin'));
  assert.throws(() => verifyAccessToken(adminToken, 'remots-device'));
});
