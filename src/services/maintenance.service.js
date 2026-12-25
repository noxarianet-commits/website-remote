const prisma = require('../config/prisma');
const { getAllSettings } = require('./settings.service');
const { emitToDevice, emitToAdmins } = require('../sockets');

let intervalId = null;

async function runMaintenanceSweep() {
  try {
    const settings = await getAllSettings();
    const now = new Date();
    const staleThreshold = new Date(now.getTime() - settings.heartbeatTimeoutSeconds * 1000);

    // Mark devices with stale heartbeats as offline
    const staleDevices = await prisma.device.findMany({
      where: { isOnline: true, lastActiveAt: { lt: staleThreshold } },
      select: { id: true, deviceName: true },
    });

    if (staleDevices.length > 0) {
      await prisma.device.updateMany({
        where: { id: { in: staleDevices.map((d) => d.id) } },
        data: { isOnline: false },
      });
      for (const dev of staleDevices) {
        emitToAdmins('device:offline', { id: dev.id, deviceName: dev.deviceName });
      }
    }

    // Expire pending connection requests past TTL
    await prisma.connectionRequest.updateMany({
      where: { status: 'PENDING', expiresAt: { lt: now } },
      data: { status: 'EXPIRED', respondedAt: now },
    });

    // Expire active sessions only when a finite max session duration (> 0) is configured
    const expiredSessions =
      settings.maxSessionDurationSeconds > 0
        ? await prisma.remoteSession.findMany({
            where: { status: 'ACTIVE', expiresAt: { lt: now } },
          })
        : [];

    for (const session of expiredSessions) {
      const durationSeconds = Math.max(0, Math.floor((now.getTime() - session.startedAt.getTime()) / 1000));
      await prisma.$transaction([
        prisma.remoteSession.update({
          where: { id: session.id },
          data: {
            status: 'TIMED_OUT',
            endedAt: now,
            endedBy: 'system',
            endReason: 'Maximum session duration reached',
          },
        }),
        prisma.connectionLog.updateMany({
          where: { sessionId: session.id },
          data: { durationSeconds, endedAt: now, result: 'TIMED_OUT' },
        }),
      ]);

      const payload = {
        sessionId: session.id,
        status: 'TIMED_OUT',
        reason: 'Maximum session duration reached',
      };
      emitToDevice(session.controllerDeviceId, 'session:ended', payload);
      emitToDevice(session.targetDeviceId, 'session:ended', payload);
      emitToAdmins('session:ended', payload);
    }
  } catch (err) {
    console.warn(`[REMOTS MAINTENANCE] Sweep skipped: ${err.message.split('\n')[0]}`);
  }
}

function startMaintenanceLoop() {
  if (intervalId) return;
  intervalId = setInterval(runMaintenanceSweep, 60 * 1000);
  if (typeof intervalId.unref === 'function') {
    intervalId.unref();
  }
}

function stopMaintenanceLoop() {
  if (intervalId) {
    clearInterval(intervalId);
    intervalId = null;
  }
}

module.exports = { runMaintenanceSweep, startMaintenanceLoop, stopMaintenanceLoop };
