const jwt = require('jsonwebtoken');
const env = require('../config/env');
const { randomHex } = require('./crypto');

function signAdminAccessToken(admin) {
  return jwt.sign(
    {
      sub: admin.id,
      type: 'admin',
      role: admin.role,
      username: admin.username,
      jti: randomHex(12),
    },
    env.jwtSecret,
    { expiresIn: env.accessTokenTtl, issuer: 'remots-api', audience: 'remots-admin' }
  );
}

function signAdminRefreshToken(adminId, tokenFamily) {
  return jwt.sign(
    {
      sub: adminId,
      type: 'admin_refresh',
      family: tokenFamily,
      jti: randomHex(16),
    },
    env.jwtRefreshSecret,
    { expiresIn: `${env.adminRefreshTtlDays}d`, issuer: 'remots-api', audience: 'remots-admin' }
  );
}

function signDeviceAccessToken(device) {
  return jwt.sign(
    {
      sub: device.id,
      type: 'device',
      deviceKey: device.deviceKey,
      jti: randomHex(12),
    },
    env.jwtSecret,
    { expiresIn: env.accessTokenTtl, issuer: 'remots-api', audience: 'remots-device' }
  );
}

function signDeviceRefreshToken(deviceId, tokenFamily) {
  return jwt.sign(
    {
      sub: deviceId,
      type: 'device_refresh',
      family: tokenFamily,
      jti: randomHex(16),
    },
    env.jwtRefreshSecret,
    { expiresIn: `${env.deviceRefreshTtlDays}d`, issuer: 'remots-api', audience: 'remots-device' }
  );
}

function verifyAccessToken(token, expectedAudience) {
  return jwt.verify(token, env.jwtSecret, {
    issuer: 'remots-api',
    ...(expectedAudience ? { audience: expectedAudience } : {}),
  });
}

function verifyRefreshToken(token, expectedAudience) {
  return jwt.verify(token, env.jwtRefreshSecret, {
    issuer: 'remots-api',
    ...(expectedAudience ? { audience: expectedAudience } : {}),
  });
}

module.exports = {
  signAdminAccessToken,
  signAdminRefreshToken,
  signDeviceAccessToken,
  signDeviceRefreshToken,
  verifyAccessToken,
  verifyRefreshToken,
};
