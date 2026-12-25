const prisma = require('../config/prisma');

const DEFAULTS = {
  connection_code_ttl_seconds: '300',
  request_ttl_seconds: '90',
  max_session_duration_seconds: '0',
  heartbeat_timeout_seconds: '90',
  allow_new_registrations: 'true',
  require_accessibility_for_input: 'true',
};

async function getAllSettings() {
  const rows = await prisma.appSetting.findMany();
  const map = { ...DEFAULTS };
  for (const row of rows) {
    map[row.key] = row.value;
  }
  const parsedMaxDuration = Number(map.max_session_duration_seconds);
  return {
    connectionCodeTtlSeconds: Number(map.connection_code_ttl_seconds) || 300,
    requestTtlSeconds: Number(map.request_ttl_seconds) || 90,
    maxSessionDurationSeconds: Number.isFinite(parsedMaxDuration) && parsedMaxDuration >= 0 ? parsedMaxDuration : 0,
    heartbeatTimeoutSeconds: Number(map.heartbeat_timeout_seconds) || 90,
    allowNewRegistrations: map.allow_new_registrations === 'true',
    requireAccessibilityForInput: map.require_accessibility_for_input === 'true',
  };
}

async function updateSettings(updates) {
  const keyMap = {
    connectionCodeTtlSeconds: 'connection_code_ttl_seconds',
    requestTtlSeconds: 'request_ttl_seconds',
    maxSessionDurationSeconds: 'max_session_duration_seconds',
    heartbeatTimeoutSeconds: 'heartbeat_timeout_seconds',
    allowNewRegistrations: 'allow_new_registrations',
    requireAccessibilityForInput: 'require_accessibility_for_input',
  };

  const ops = [];
  for (const [prop, dbKey] of Object.entries(keyMap)) {
    if (updates[prop] !== undefined) {
      ops.push(
        prisma.appSetting.upsert({
          where: { key: dbKey },
          update: { value: String(updates[prop]) },
          create: { key: dbKey, value: String(updates[prop]) },
        })
      );
    }
  }

  if (ops.length > 0) {
    await prisma.$transaction(ops);
  }
  return getAllSettings();
}

module.exports = { getAllSettings, updateSettings };
