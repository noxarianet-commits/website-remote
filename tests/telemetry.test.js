const test = require('node:test');
const assert = require('node:assert/strict');
const {
  normalizeIp,
  extractClientIp,
  isPrivateOrLocalIp,
  buildDeviceTelemetryUpdate,
} = require('../src/services/telemetry.service');
const { heartbeatSchema } = require('../src/validators/device.validator');

test('normalizeIp and extractClientIp strip IPv6-mapped IPv4 prefixes and proxy chains', () => {
  assert.equal(normalizeIp('::ffff:192.168.1.15'), '192.168.1.15');
  assert.equal(
    extractClientIp({ headers: { 'x-forwarded-for': '103.10.20.30, 10.0.0.1' }, ip: '127.0.0.1' }),
    '103.10.20.30'
  );
  assert.equal(isPrivateOrLocalIp('127.0.0.1'), true);
  assert.equal(isPrivateOrLocalIp('192.168.1.10'), true);
  assert.equal(isPrivateOrLocalIp('103.10.20.30'), false);
});

test('buildDeviceTelemetryUpdate handles local IPs and prioritizes valid GPS coordinates', async () => {
  const result = await buildDeviceTelemetryUpdate({
    clientIp: '127.0.0.1',
    telemetry: {
      localIp: '192.168.1.44',
      networkType: 'WIFI',
      networkName: 'Kantor-5G',
      latitude: -6.2088,
      longitude: 106.8456,
      batteryLevel: 87,
    },
  });

  assert.equal(result.lastIp, '127.0.0.1');
  assert.equal(result.localIp, '192.168.1.44');
  assert.equal(result.networkType, 'WIFI');
  assert.equal(result.networkName, 'Kantor-5G');
  assert.equal(result.latitude, -6.2088);
  assert.equal(result.longitude, 106.8456);
  assert.equal(result.locationSource, 'GPS');
  assert.equal(result.batteryLevel, 87);
});

test('heartbeatSchema accepts optional telemetry fields', () => {
  const parsed = heartbeatSchema.safeParse({
    appVersion: '1.0.0',
    telemetry: {
      localIp: '192.168.0.21',
      networkType: 'CELLULAR',
      networkName: 'Telkomsel',
      latitude: -6.9175,
      longitude: 107.6191,
      batteryLevel: 64,
    },
  });
  assert.equal(parsed.success, true);
});
