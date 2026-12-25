const test = require('node:test');
const assert = require('node:assert/strict');
const { loginSchema, changePasswordSchema } = require('../src/validators/auth.validator');
const { registerDeviceSchema, blockDeviceSchema } = require('../src/validators/device.validator');
const { requestConnectionSchema } = require('../src/validators/connection.validator');
const { updateSettingsSchema } = require('../src/validators/admin.validator');

test('loginSchema validates username and password lengths', () => {
  assert.equal(loginSchema.safeParse({ username: 'admin', password: 'Password123' }).success, true);
  assert.equal(loginSchema.safeParse({ username: 'ab', password: '123' }).success, false);
});

test('changePasswordSchema enforces complexity requirements', () => {
  assert.equal(
    changePasswordSchema.safeParse({ currentPassword: 'OldPass123', newPassword: 'weak' }).success,
    false
  );
  assert.equal(
    changePasswordSchema.safeParse({ currentPassword: 'OldPass123', newPassword: 'StrongPass2026' }).success,
    true
  );
});

test('registerDeviceSchema accepts Redmi Android 13 metadata', () => {
  const res = registerDeviceSchema.safeParse({
    deviceKey: 'redmi-uuid-12345678',
    deviceName: 'Redmi Note 12',
    manufacturer: 'Xiaomi',
    model: 'Redmi Note 12',
    androidVersion: '13',
    appVersion: '1.0.0',
  });
  assert.equal(res.success, true);
});

test('blockDeviceSchema requires a reason', () => {
  assert.equal(blockDeviceSchema.safeParse({ reason: 'ab' }).success, false);
  assert.equal(blockDeviceSchema.safeParse({ reason: 'Suspicious connection flood' }).success, true);
});

test('requestConnectionSchema validates capabilities', () => {
  assert.equal(
    requestConnectionSchema.safeParse({ code: 'ABCD-2345', requestedCapabilities: ['SCREEN_SHARE'] }).success,
    true
  );
  assert.equal(
    requestConnectionSchema.safeParse({ code: 'ABCD-2345', requestedCapabilities: ['ROOT_SHELL'] }).success,
    false
  );
});

test('updateSettingsSchema enforces safe TTL bounds and unlimited session (0)', () => {
  assert.equal(updateSettingsSchema.safeParse({ connectionCodeTtlSeconds: 10 }).success, false);
  assert.equal(updateSettingsSchema.safeParse({ connectionCodeTtlSeconds: 300 }).success, true);
  assert.equal(updateSettingsSchema.safeParse({ maxSessionDurationSeconds: 0 }).success, true);
});
