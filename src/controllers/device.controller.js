const crypto = require('crypto');
const prisma = require('../config/prisma');
const env = require('../config/env');
const { AppError } = require('../utils/errors');
const { sha256 } = require('../utils/crypto');
const {
  signDeviceAccessToken,
  signDeviceRefreshToken,
  verifyRefreshToken,
} = require('../utils/jwt');
const { recordAuditLog } = require('../services/audit.service');
const { getAllSettings } = require('../services/settings.service');
const { getIceServersForParticipant } = require('../services/turn.service');
const { extractClientIp, buildDeviceTelemetryUpdate } = require('../services/telemetry.service');
const { emitToAdmins, emitToDevice, disconnectDeviceSockets } = require('../sockets');

async function registerDevice(req, res, next) {
  try {
    const settings = await getAllSettings();
    const {
      deviceKey,
      deviceName,
      manufacturer,
      model,
      androidVersion,
      appVersion,
      publicFingerprint,
      telemetry,
    } = req.body;

    const clientIp = extractClientIp(req);
    const telemetryUpdate = await buildDeviceTelemetryUpdate({ clientIp, telemetry });

    let device = await prisma.device.findUnique({ where: { deviceKey } });

    if (!device && !settings.allowNewRegistrations) {
      throw new AppError('New device registrations are currently disabled', 403, 'REGISTRATIONS_DISABLED');
    }

    if (device && device.isBlocked) {
      throw new AppError('This device has been blocked by an administrator', 403, 'DEVICE_BLOCKED');
    }

    if (!device) {
      device = await prisma.device.create({
        data: {
          deviceKey,
          deviceName,
          manufacturer,
          model,
          androidVersion,
          appVersion,
          publicFingerprint: publicFingerprint || null,
          ...telemetryUpdate,
          isActive: true,
          permission: { create: {} },
        },
        include: { permission: true },
      });

      await recordAuditLog({
        actorType: 'DEVICE',
        actorId: device.id,
        deviceId: device.id,
        action: 'DEVICE_REGISTERED',
        severity: 'INFO',
        ipAddress: clientIp || req.ip,
        metadata: { manufacturer, model, androidVersion, appVersion, ...telemetryUpdate },
      });
    } else {
      device = await prisma.device.update({
        where: { id: device.id },
        data: {
          deviceName,
          manufacturer,
          model,
          androidVersion,
          appVersion,
          publicFingerprint: publicFingerprint || device.publicFingerprint,
          ...telemetryUpdate,
          isActive: true,
          lastActiveAt: new Date(),
        },
        include: { permission: true },
      });
    }

    const tokenFamily = crypto.randomUUID();
    const accessToken = signDeviceAccessToken(device);
    const refreshToken = signDeviceRefreshToken(device.id, tokenFamily);
    const expiresAt = new Date(Date.now() + env.deviceRefreshTtlDays * 24 * 60 * 60 * 1000);

    await prisma.deviceSession.create({
      data: {
        deviceId: device.id,
        tokenFamily,
        refreshTokenHash: sha256(refreshToken),
        ipAddress: clientIp || req.ip,
        expiresAt,
      },
    });

    emitToAdmins('device:registered', { id: device.id, deviceName: device.deviceName });

    return res.status(201).json({
      success: true,
      data: {
        device,
        accessToken,
        refreshToken,
      },
    });
  } catch (err) {
    return next(err);
  }
}

async function refreshDeviceToken(req, res, next) {
  try {
    const { refreshToken } = req.body;
    const payload = verifyRefreshToken(refreshToken, 'remots-device');
    if (payload.type !== 'device_refresh') {
      throw new AppError('Invalid device refresh token', 401, 'INVALID_REFRESH_TOKEN');
    }

    const session = await prisma.deviceSession.findUnique({
      where: { refreshTokenHash: sha256(refreshToken) },
      include: { device: true },
    });

    if (!session) {
      if (payload.family) {
        await prisma.deviceSession.updateMany({
          where: { tokenFamily: payload.family, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      }
      throw new AppError('Refresh token reuse detected', 401, 'REFRESH_REUSE_DETECTED');
    }

    if (
      session.revokedAt ||
      session.expiresAt < new Date() ||
      !session.device.isActive ||
      session.device.isBlocked
    ) {
      throw new AppError('Device session is revoked or blocked', 401, 'DEVICE_SESSION_REVOKED');
    }

    const newAccessToken = signDeviceAccessToken(session.device);
    const newRefreshToken = signDeviceRefreshToken(session.device.id, session.tokenFamily);
    const expiresAt = new Date(Date.now() + env.deviceRefreshTtlDays * 24 * 60 * 60 * 1000);

    await prisma.$transaction([
      prisma.deviceSession.update({
        where: { id: session.id },
        data: { revokedAt: new Date() },
      }),
      prisma.deviceSession.create({
        data: {
          deviceId: session.device.id,
          tokenFamily: session.tokenFamily,
          refreshTokenHash: sha256(newRefreshToken),
          ipAddress: req.ip,
          expiresAt,
        },
      }),
    ]);

    return res.json({
      success: true,
      data: {
        accessToken: newAccessToken,
        refreshToken: newRefreshToken,
      },
    });
  } catch (err) {
    if (err instanceof AppError) return next(err);
    return next(new AppError('Failed to refresh device token', 401, 'REFRESH_FAILED'));
  }
}

async function getMyDevice(req, res) {
  return res.json({
    success: true,
    data: { device: req.device },
  });
}

async function heartbeat(req, res, next) {
  try {
    const { appVersion, deviceName, permissions, telemetry } = req.body;
    const clientIp = extractClientIp(req);
    const telemetryUpdate = await buildDeviceTelemetryUpdate({ clientIp, telemetry });

    const device = await prisma.device.update({
      where: { id: req.device.id },
      data: {
        isOnline: true,
        lastActiveAt: new Date(),
        ...telemetryUpdate,
        ...(appVersion ? { appVersion } : {}),
        ...(deviceName ? { deviceName } : {}),
        ...(permissions
          ? {
              permission: {
                upsert: {
                  create: permissions,
                  update: permissions,
                },
              },
            }
          : {}),
      },
      include: { permission: true },
    });

    emitToAdmins('device:telemetry', { device });

    return res.json({
      success: true,
      data: {
        device,
        serverTime: new Date().toISOString(),
      },
    });
  } catch (err) {
    return next(err);
  }
}

async function listDevices(req, res, next) {
  try {
    const { page, limit, search, status } = req.query;
    const where = {};

    if (search) {
      where.OR = [
        { deviceName: { contains: search, mode: 'insensitive' } },
        { manufacturer: { contains: search, mode: 'insensitive' } },
        { model: { contains: search, mode: 'insensitive' } },
        { deviceKey: { contains: search, mode: 'insensitive' } },
        { lastIp: { contains: search, mode: 'insensitive' } },
        { locationCity: { contains: search, mode: 'insensitive' } },
      ];
    }

    if (status === 'online') {
      where.isOnline = true;
      where.isBlocked = false;
      where.isActive = true;
    } else if (status === 'offline') {
      where.isOnline = false;
      where.isBlocked = false;
      where.isActive = true;
    } else if (status === 'blocked') {
      where.isBlocked = true;
    } else if (status === 'inactive') {
      where.isActive = false;
    }

    const [total, devices] = await Promise.all([
      prisma.device.count({ where }),
      prisma.device.findMany({
        where,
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
        skip: (page - 1) * limit,
        take: limit,
      }),
    ]);

    return res.json({
      success: true,
      data: {
        devices,
        pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
      },
    });
  } catch (err) {
    return next(err);
  }
}

async function createDeviceByAdmin(req, res, next) {
  try {
    const {
      deviceKey,
      deviceName,
      manufacturer,
      model,
      androidVersion,
      appVersion,
      isActive,
    } = req.body;

    const resolvedKey = deviceKey || `manual-${crypto.randomUUID()}`;
    const existing = await prisma.device.findUnique({ where: { deviceKey: resolvedKey } });
    if (existing) {
      throw new AppError('Device Key sudah terdaftar', 409, 'DEVICE_KEY_EXISTS');
    }

    const device = await prisma.device.create({
      data: {
        deviceKey: resolvedKey,
        deviceName,
        manufacturer,
        model,
        androidVersion,
        appVersion,
        isOnline: false,
        isActive,
        permission: { create: {} },
      },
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
    });

    await recordAuditLog({
      actorType: 'ADMIN',
      actorId: req.admin.id,
      adminId: req.admin.id,
      deviceId: device.id,
      action: 'DEVICE_CREATED_BY_ADMIN',
      severity: 'INFO',
      ipAddress: extractClientIp(req),
      metadata: { deviceName, manufacturer, model, isActive },
    });

    emitToAdmins('device:registered', { device });

    return res.status(201).json({ success: true, data: { device } });
  } catch (err) {
    return next(err);
  }
}

async function clearMyActivity(req, res, next) {
  try {
    const deviceId = req.device.id;

    const deleted = await prisma.$transaction(async (tx) => {
      const connRes = await tx.connectionLog.deleteMany({
        where: {
          AND: [
            { OR: [{ controllerDeviceId: deviceId }, { targetDeviceId: deviceId }] },
            { OR: [{ sessionId: null }, { session: { status: { not: 'ACTIVE' } } }] },
          ],
        },
      });
      const sessRes = await tx.remoteSession.deleteMany({
        where: {
          status: { not: 'ACTIVE' },
          OR: [{ controllerDeviceId: deviceId }, { targetDeviceId: deviceId }],
        },
      });
      const auditRes = await tx.auditLog.deleteMany({
        where: { deviceId },
      });

      return {
        deletedConnections: connRes.count,
        deletedSessions: sessRes.count,
        deletedAudit: auditRes.count,
      };
    });

    emitToAdmins('device:activity-cleared', { deviceId });
    return res.json({ success: true, data: deleted });
  } catch (err) {
    return next(err);
  }
}

async function getDeviceById(req, res, next) {
  try {
    const { id } = req.params;
    const [device, connectionLogs, auditLogs] = await Promise.all([
      prisma.device.findUnique({
        where: { id },
        include: {
          permission: true,
          blocks: { orderBy: { blockedAt: 'desc' }, take: 10 },
          connectionCodes: {
            orderBy: { createdAt: 'desc' },
            take: 10,
            select: {
              id: true,
              code: true,
              expiresAt: true,
              usedAt: true,
              isRevoked: true,
              createdAt: true,
            },
          },
          sessions: {
            orderBy: { createdAt: 'desc' },
            take: 5,
            select: {
              id: true,
              ipAddress: true,
              createdAt: true,
              expiresAt: true,
              revokedAt: true,
            },
          },
          controllerSessions: {
            orderBy: { startedAt: 'desc' },
            take: 10,
            include: { target: { select: { id: true, deviceName: true, model: true } } },
          },
          targetSessions: {
            orderBy: { startedAt: 'desc' },
            take: 10,
            include: { controller: { select: { id: true, deviceName: true, model: true } } },
          },
          _count: {
            select: {
              sessions: true,
              connectionCodes: true,
              controllerSessions: true,
              targetSessions: true,
              controllerLogs: true,
              targetLogs: true,
              auditLogs: true,
            },
          },
        },
      }),
      prisma.connectionLog.findMany({
        where: { OR: [{ controllerDeviceId: id }, { targetDeviceId: id }] },
        include: {
          controller: { select: { id: true, deviceName: true, model: true } },
          target: { select: { id: true, deviceName: true, model: true } },
        },
        orderBy: { createdAt: 'desc' },
        take: 25,
      }),
      prisma.auditLog.findMany({
        where: { deviceId: id },
        include: { admin: { select: { id: true, username: true } } },
        orderBy: { createdAt: 'desc' },
        take: 25,
      }),
    ]);

    if (!device) {
      throw new AppError('Device not found', 404, 'DEVICE_NOT_FOUND');
    }

    return res.json({ success: true, data: { device, connectionLogs, auditLogs } });
  } catch (err) {
    return next(err);
  }
}

async function updateDeviceByAdmin(req, res, next) {
  try {
    const { id } = req.params;
    const existing = await prisma.device.findUnique({ where: { id } });
    if (!existing) {
      throw new AppError('Device not found', 404, 'DEVICE_NOT_FOUND');
    }

    const updateData = {};
    for (const key of ['deviceName', 'manufacturer', 'model', 'androidVersion', 'appVersion', 'isActive']) {
      if (req.body[key] !== undefined) {
        updateData[key] = req.body[key];
      }
    }

    const deactivating = updateData.isActive === false && existing.isActive;
    if (deactivating) {
      updateData.isOnline = false;
    }

    const device = await prisma.device.update({
      where: { id },
      data: updateData,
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
    });

    if (deactivating) {
      await prisma.deviceSession.updateMany({
        where: { deviceId: id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      await terminateDeviceSessions(id, 'Perangkat dinonaktifkan oleh administrator', req.admin.username);
      await disconnectDeviceSockets(id, 'DEVICE_DEACTIVATED');
      emitToAdmins('device:offline', { id, deviceName: device.deviceName });
    }

    await recordAuditLog({
      actorType: 'ADMIN',
      actorId: req.admin.id,
      adminId: req.admin.id,
      deviceId: id,
      action: 'DEVICE_UPDATED_BY_ADMIN',
      severity: deactivating ? 'WARNING' : 'INFO',
      ipAddress: extractClientIp(req),
      metadata: updateData,
    });

    emitToAdmins('device:telemetry', { device });

    return res.json({ success: true, data: { device } });
  } catch (err) {
    return next(err);
  }
}

async function terminateDeviceSessions(deviceId, reason, endedBy) {
  const activeSessions = await prisma.remoteSession.findMany({
    where: {
      status: 'ACTIVE',
      OR: [{ controllerDeviceId: deviceId }, { targetDeviceId: deviceId }],
    },
  });

  const now = new Date();
  for (const session of activeSessions) {
    const durationSeconds = Math.max(0, Math.floor((now.getTime() - session.startedAt.getTime()) / 1000));
    await prisma.$transaction([
      prisma.remoteSession.update({
        where: { id: session.id },
        data: {
          status: 'TERMINATED_BY_ADMIN',
          endedAt: now,
          endedBy,
          endReason: reason,
        },
      }),
      prisma.connectionLog.updateMany({
        where: { sessionId: session.id },
        data: { durationSeconds, endedAt: now, result: 'TERMINATED_BY_ADMIN' },
      }),
    ]);

    emitToDevice(session.controllerDeviceId, 'session:ended', {
      sessionId: session.id,
      reason,
      endedBy,
    });
    emitToDevice(session.targetDeviceId, 'session:ended', {
      sessionId: session.id,
      reason,
      endedBy,
    });
  }
  return activeSessions.length;
}

async function blockDevice(req, res, next) {
  try {
    const { id } = req.params;
    const { reason, expiresAt } = req.body;

    const existing = await prisma.device.findUnique({ where: { id } });
    if (!existing) {
      throw new AppError('Device not found', 404, 'DEVICE_NOT_FOUND');
    }

    await prisma.$transaction([
      prisma.device.update({
        where: { id },
        data: { isBlocked: true, isOnline: false },
      }),
      prisma.blockedDevice.create({
        data: {
          deviceId: id,
          blockedByAdminId: req.admin.id,
          reason,
          expiresAt: expiresAt ? new Date(expiresAt) : null,
          isActive: true,
        },
      }),
      prisma.deviceSession.updateMany({
        where: { deviceId: id, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
    ]);

    await terminateDeviceSessions(id, `Device blocked: ${reason}`, req.admin.username);
    await disconnectDeviceSockets(id, 'DEVICE_BLOCKED');
    emitToAdmins('device:offline', { id, deviceName: existing.deviceName });

    await recordAuditLog({
      actorType: 'ADMIN',
      actorId: req.admin.id,
      adminId: req.admin.id,
      deviceId: id,
      action: 'DEVICE_BLOCKED',
      severity: 'CRITICAL',
      ipAddress: extractClientIp(req),
      metadata: { reason },
    });

    return res.json({ success: true, data: { blocked: true } });
  } catch (err) {
    return next(err);
  }
}

async function unblockDevice(req, res, next) {
  try {
    const { id } = req.params;
    const existing = await prisma.device.findUnique({ where: { id } });
    if (!existing) {
      throw new AppError('Device not found', 404, 'DEVICE_NOT_FOUND');
    }

    await prisma.$transaction([
      prisma.device.update({
        where: { id },
        data: { isBlocked: false },
      }),
      prisma.blockedDevice.updateMany({
        where: { deviceId: id, isActive: true },
        data: { isActive: false, unblockedAt: new Date() },
      }),
    ]);

    await recordAuditLog({
      actorType: 'ADMIN',
      actorId: req.admin.id,
      adminId: req.admin.id,
      deviceId: id,
      action: 'DEVICE_UNBLOCKED',
      severity: 'INFO',
      ipAddress: req.ip,
    });

    return res.json({ success: true, data: { blocked: false } });
  } catch (err) {
    return next(err);
  }
}

async function deactivateDevice(req, res, next) {
  try {
    const { id } = req.params;
    const existing = await prisma.device.findUnique({ where: { id } });
    if (!existing) {
      throw new AppError('Device not found', 404, 'DEVICE_NOT_FOUND');
    }

    await prisma.$transaction([
      prisma.device.update({
        where: { id },
        data: { isActive: false, isOnline: false },
      }),
      prisma.deviceSession.updateMany({
        where: { deviceId: id, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
    ]);

    await terminateDeviceSessions(id, 'Device deactivated by administrator', req.admin.username);
    await disconnectDeviceSockets(id, 'DEVICE_DEACTIVATED');
    emitToAdmins('device:offline', { id, deviceName: existing.deviceName });

    await recordAuditLog({
      actorType: 'ADMIN',
      actorId: req.admin.id,
      adminId: req.admin.id,
      deviceId: id,
      action: 'DEVICE_DEACTIVATED',
      severity: 'WARNING',
      ipAddress: req.ip,
    });

    return res.json({ success: true, data: { active: false } });
  } catch (err) {
    return next(err);
  }
}

async function getDeviceLogs(req, res, next) {
  try {
    const { id } = req.params;
    const existing = await prisma.device.findUnique({ where: { id }, select: { id: true, deviceName: true } });
    if (!existing) {
      throw new AppError('Device not found', 404, 'DEVICE_NOT_FOUND');
    }

    const [connectionLogs, auditLogs] = await Promise.all([
      prisma.connectionLog.findMany({
        where: { OR: [{ controllerDeviceId: id }, { targetDeviceId: id }] },
        include: {
          controller: { select: { id: true, deviceName: true, model: true } },
          target: { select: { id: true, deviceName: true, model: true } },
        },
        orderBy: { createdAt: 'desc' },
        take: 50,
      }),
      prisma.auditLog.findMany({
        where: { deviceId: id },
        include: { admin: { select: { id: true, username: true } } },
        orderBy: { createdAt: 'desc' },
        take: 50,
      }),
    ]);

    return res.json({ success: true, data: { device: existing, connectionLogs, auditLogs } });
  } catch (err) {
    return next(err);
  }
}

async function deleteDeviceLogs(req, res, next) {
  try {
    const { id } = req.params;
    const type = req.query.type || 'all';
    const existing = await prisma.device.findUnique({ where: { id }, select: { id: true, deviceName: true } });
    if (!existing) {
      throw new AppError('Device not found', 404, 'DEVICE_NOT_FOUND');
    }

    let deletedConnections = 0;
    let deletedAudit = 0;

    if (type === 'all' || type === 'connections') {
      const resConn = await prisma.connectionLog.deleteMany({
        where: { OR: [{ controllerDeviceId: id }, { targetDeviceId: id }] },
      });
      deletedConnections = resConn.count;
    }

    if (type === 'all' || type === 'audit') {
      const resAudit = await prisma.auditLog.deleteMany({
        where: { deviceId: id },
      });
      deletedAudit = resAudit.count;
    }

    await recordAuditLog({
      actorType: 'ADMIN',
      actorId: req.admin.id,
      adminId: req.admin.id,
      action: 'DEVICE_LOGS_CLEARED',
      severity: 'WARNING',
      ipAddress: extractClientIp(req),
      metadata: {
        clearedDeviceId: id,
        deviceName: existing.deviceName,
        type,
        deletedConnections,
        deletedAudit,
      },
    });

    return res.json({
      success: true,
      data: { deletedConnections, deletedAudit },
    });
  } catch (err) {
    return next(err);
  }
}

async function sendDeviceCommandByAdmin(req, res, next) {
  try {
    const { id } = req.params;
    const {
      command,
      mode,
      intervalMs,
      previewId: requestedPreviewId,
      text,
      pin,
      dots,
      password,
      packageName,
      submit,
    } = req.body;

    const existing = await prisma.device.findUnique({ where: { id } });
    if (!existing) {
      throw new AppError('Perangkat tidak ditemukan', 404, 'DEVICE_NOT_FOUND');
    }
    if (existing.isBlocked || !existing.isActive) {
      throw new AppError('Perangkat sedang diblokir atau nonaktif', 403, 'DEVICE_UNAVAILABLE');
    }
    if (!existing.isOnline) {
      throw new AppError(
        'Perangkat sedang offline. Perintah kontrol web hanya bisa dikirim saat HP online.',
        409,
        'DEVICE_OFFLINE'
      );
    }
    if (command === 'INPUT_TEXT' && !text) {
      throw new AppError('Teks atau sandi wajib diisi.', 400, 'TEXT_REQUIRED');
    }
    if (command === 'UNLOCK_PIN' && !pin) {
      throw new AppError('PIN angka wajib diisi (3-16 digit).', 400, 'PIN_REQUIRED');
    }
    if (command === 'UNLOCK_PATTERN' && (!Array.isArray(dots) || dots.length < 2)) {
      throw new AppError('Urutan titik pola minimal 2 titik (1-9).', 400, 'PATTERN_REQUIRED');
    }
    if (command === 'UNLOCK_PASSWORD' && !password) {
      throw new AppError('Sandi layar wajib diisi.', 400, 'PASSWORD_REQUIRED');
    }
    if (command === 'LAUNCH_APP' && !packageName) {
      throw new AppError('Nama paket aplikasi wajib dipilih.', 400, 'PACKAGE_REQUIRED');
    }

    let previewId = requestedPreviewId;
    let iceConfig = null;
    if (command === 'START_CAMERA') {
      previewId = previewId || crypto.randomUUID();
      iceConfig = getIceServersForParticipant({ sessionId: previewId, deviceId: id });
    }

    emitToDevice(id, 'admin:device-command', {
      command,
      mode,
      intervalMs,
      previewId,
      iceConfig,
      text,
      pin,
      dots,
      password,
      packageName,
      submit: Boolean(submit),
    });

    await recordAuditLog({
      actorType: 'ADMIN',
      actorId: req.admin.id,
      adminId: req.admin.id,
      deviceId: id,
      action: `ADMIN_COMMAND_${command}`,
      severity: 'INFO',
      ipAddress: extractClientIp(req),
      metadata: {
        command,
        mode,
        intervalMs,
        previewId,
        ...(command === 'INPUT_TEXT' ? { textLength: text.length, submit: Boolean(submit) } : {}),
        ...(command === 'UNLOCK_PIN' ? { pinLength: pin.length } : {}),
        ...(command === 'UNLOCK_PATTERN' ? { dotCount: dots.length } : {}),
        ...(command === 'UNLOCK_PASSWORD' ? { passwordLength: password.length } : {}),
        ...(command === 'LAUNCH_APP' ? { packageName } : {}),
      },
    });

    return res.json({
      success: true,
      data: {
        sent: true,
        command,
        previewId: previewId || null,
        iceConfig,
      },
    });
  } catch (err) {
    return next(err);
  }
}

async function deleteDevice(req, res, next) {
  try {
    const { id } = req.params;
    const existing = await prisma.device.findUnique({ where: { id } });
    if (!existing) {
      throw new AppError('Device not found', 404, 'DEVICE_NOT_FOUND');
    }

    await terminateDeviceSessions(id, 'Device registration removed', req.admin.username);
    await disconnectDeviceSockets(id, 'DEVICE_REMOVED');
    await prisma.device.delete({ where: { id } });
    emitToAdmins('device:deleted', { id, deviceName: existing.deviceName });

    await recordAuditLog({
      actorType: 'ADMIN',
      actorId: req.admin.id,
      adminId: req.admin.id,
      action: 'DEVICE_REMOVED',
      severity: 'CRITICAL',
      ipAddress: extractClientIp(req) || req.ip,
      metadata: { deviceKey: existing.deviceKey, deviceName: existing.deviceName },
    });

    return res.json({ success: true, data: { deleted: true } });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  registerDevice,
  refreshDeviceToken,
  getMyDevice,
  heartbeat,
  clearMyActivity,
  listDevices,
  createDeviceByAdmin,
  getDeviceById,
  updateDeviceByAdmin,
  getDeviceLogs,
  deleteDeviceLogs,
  sendDeviceCommandByAdmin,
  blockDevice,
  unblockDevice,
  deactivateDevice,
  deleteDevice,
};
