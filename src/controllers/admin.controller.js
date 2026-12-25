const prisma = require('../config/prisma');
const { getAllSettings, updateSettings } = require('../services/settings.service');
const { recordAuditLog } = require('../services/audit.service');

async function getDashboard(_req, res, next) {
  try {
    const sevenDaysAgo = new Date(Date.now() - 6 * 24 * 60 * 60 * 1000);
    sevenDaysAgo.setHours(0, 0, 0, 0);
    const last24h = new Date(Date.now() - 24 * 60 * 60 * 1000);

    const [
      totalDevices,
      onlineDevices,
      offlineDevices,
      blockedDevices,
      activeSessionsCount,
      totalConnections,
      securityAlerts24h,
      devices,
      activeSessions,
      recentActivity,
      recentConnectionLogs,
    ] = await Promise.all([
      prisma.device.count(),
      prisma.device.count({ where: { isOnline: true, isBlocked: false, isActive: true } }),
      prisma.device.count({ where: { isOnline: false, isBlocked: false, isActive: true } }),
      prisma.device.count({ where: { isBlocked: true } }),
      prisma.remoteSession.count({ where: { status: 'ACTIVE' } }),
      prisma.connectionLog.count(),
      prisma.auditLog.count({
        where: {
          createdAt: { gte: last24h },
          severity: { in: ['WARNING', 'CRITICAL'] },
        },
      }),
      prisma.device.findMany({
        include: {
          permission: true,
          blocks: { where: { isActive: true }, take: 1, orderBy: { blockedAt: 'desc' } },
          _count: {
            select: {
              controllerSessions: { where: { status: 'ACTIVE' } },
              targetSessions: { where: { status: 'ACTIVE' } },
            },
          },
        },
        orderBy: [{ isOnline: 'desc' }, { lastActiveAt: 'desc' }],
        take: 100,
      }),
      prisma.remoteSession.findMany({
        where: { status: 'ACTIVE' },
        include: {
          controller: {
            select: {
              id: true,
              deviceName: true,
              manufacturer: true,
              model: true,
              lastIp: true,
              networkType: true,
              locationCity: true,
            },
          },
          target: {
            select: {
              id: true,
              deviceName: true,
              manufacturer: true,
              model: true,
              lastIp: true,
              networkType: true,
              locationCity: true,
            },
          },
        },
        orderBy: { startedAt: 'desc' },
      }),
      prisma.auditLog.findMany({
        orderBy: { createdAt: 'desc' },
        take: 15,
        include: {
          admin: { select: { username: true } },
          device: { select: { deviceName: true, lastIp: true } },
        },
      }),
      prisma.connectionLog.findMany({
        where: { createdAt: { gte: sevenDaysAgo } },
        select: { createdAt: true, approvalStatus: true },
      }),
    ]);

    const dayBuckets = {};
    for (let i = 0; i < 7; i += 1) {
      const d = new Date(sevenDaysAgo.getTime() + i * 24 * 60 * 60 * 1000);
      const key = d.toISOString().slice(0, 10);
      dayBuckets[key] = { date: key, accepted: 0, rejected: 0, total: 0 };
    }

    for (const log of recentConnectionLogs) {
      const key = log.createdAt.toISOString().slice(0, 10);
      if (dayBuckets[key]) {
        dayBuckets[key].total += 1;
        if (log.approvalStatus === 'ACCEPTED') {
          dayBuckets[key].accepted += 1;
        } else {
          dayBuckets[key].rejected += 1;
        }
      }
    }

    return res.json({
      success: true,
      data: {
        metrics: {
          totalDevices,
          onlineDevices,
          offlineDevices,
          blockedDevices,
          activeSessions: activeSessionsCount,
          totalConnections,
          securityAlerts24h,
        },
        devices,
        activeSessions,
        analytics: Object.values(dayBuckets),
        recentActivity,
        serverStatus: {
          status: 'healthy',
          uptimeSeconds: Math.floor(process.uptime()),
          memoryRssMb: Math.round(process.memoryUsage().rss / 1024 / 1024),
          nodeVersion: process.version,
          timestamp: new Date().toISOString(),
        },
      },
    });
  } catch (err) {
    return next(err);
  }
}

async function getSettings(_req, res, next) {
  try {
    const settings = await getAllSettings();
    return res.json({ success: true, data: { settings } });
  } catch (err) {
    return next(err);
  }
}

async function patchSettings(req, res, next) {
  try {
    const settings = await updateSettings(req.body);
    await recordAuditLog({
      actorType: 'ADMIN',
      actorId: req.admin.id,
      adminId: req.admin.id,
      action: 'APP_SETTINGS_UPDATED',
      severity: 'WARNING',
      ipAddress: req.ip,
      metadata: req.body,
    });
    return res.json({ success: true, data: { settings } });
  } catch (err) {
    return next(err);
  }
}

module.exports = { getDashboard, getSettings, patchSettings };
