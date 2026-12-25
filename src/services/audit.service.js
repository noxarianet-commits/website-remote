const prisma = require('../config/prisma');

async function recordAuditLog({
  actorType,
  actorId = null,
  adminId = null,
  deviceId = null,
  action,
  severity = 'INFO',
  ipAddress = null,
  userAgent = null,
  metadata = null,
}) {
  try {
    return await prisma.auditLog.create({
      data: {
        actorType,
        actorId,
        adminId,
        deviceId,
        action,
        severity,
        ipAddress,
        userAgent,
        metadata: metadata || undefined,
      },
    });
  } catch (err) {
    console.error('[REMOTS AUDIT ERROR]', err.message);
    return null;
  }
}

module.exports = { recordAuditLog };
