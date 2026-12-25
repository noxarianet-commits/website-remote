const prisma = require('../config/prisma');
const { AppError } = require('../utils/errors');
const { getIceServersForParticipant } = require('../services/turn.service');
const { recordAuditLog } = require('../services/audit.service');
const { emitToDevice, emitToAdmins } = require('../sockets');

async function listSessions(req, res, next) {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 25));

    const where = {};
    if (req.device) {
      where.OR = [
        { controllerDeviceId: req.device.id },
        { targetDeviceId: req.device.id },
      ];
    }
    if (req.query.status && ['ACTIVE', 'ENDED', 'TERMINATED_BY_ADMIN', 'TIMED_OUT'].includes(req.query.status)) {
      where.status = req.query.status;
    }

    const [total, sessions] = await Promise.all([
      prisma.remoteSession.count({ where }),
      prisma.remoteSession.findMany({
        where,
        include: {
          controller: { select: { id: true, deviceName: true, model: true, manufacturer: true } },
          target: { select: { id: true, deviceName: true, model: true, manufacturer: true } },
        },
        orderBy: { startedAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
    ]);

    return res.json({
      success: true,
      data: {
        sessions,
        pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
      },
    });
  } catch (err) {
    return next(err);
  }
}

async function listActiveSessions(req, res, next) {
  try {
    const sessions = await prisma.remoteSession.findMany({
      where: { status: 'ACTIVE' },
      include: {
        controller: {
          select: { id: true, deviceName: true, model: true, manufacturer: true, isOnline: true },
        },
        target: {
          select: { id: true, deviceName: true, model: true, manufacturer: true, isOnline: true },
        },
      },
      orderBy: { startedAt: 'desc' },
    });

    return res.json({ success: true, data: { sessions } });
  } catch (err) {
    return next(err);
  }
}

async function endSession(req, res, next) {
  try {
    const { id } = req.params;
    const session = await prisma.remoteSession.findUnique({ where: { id } });

    if (!session) {
      throw new AppError('Session not found', 404, 'SESSION_NOT_FOUND');
    }

    const isAdmin = Boolean(req.admin);
    const isParticipant =
      Boolean(req.device) &&
      (session.controllerDeviceId === req.device.id || session.targetDeviceId === req.device.id);

    if (!isAdmin && !isParticipant) {
      throw new AppError('Not authorized to end this session', 403, 'FORBIDDEN');
    }

    if (session.status !== 'ACTIVE') {
      return res.json({ success: true, data: { session } });
    }

    const now = new Date();
    const durationSeconds = Math.max(0, Math.floor((now.getTime() - session.startedAt.getTime()) / 1000));
    const newStatus = isAdmin ? 'TERMINATED_BY_ADMIN' : 'ENDED';
    const endedBy = isAdmin ? `admin:${req.admin.username}` : `device:${req.device.id}`;
    const reason = req.body?.reason || (isAdmin ? 'Terminated by administrator' : 'Ended by participant');

    const [updated] = await prisma.$transaction([
      prisma.remoteSession.update({
        where: { id: session.id },
        data: {
          status: newStatus,
          endedAt: now,
          endedBy,
          endReason: reason,
        },
      }),
      prisma.connectionLog.updateMany({
        where: { sessionId: session.id },
        data: {
          durationSeconds,
          endedAt: now,
          result: newStatus,
        },
      }),
    ]);

    const endedPayload = {
      sessionId: session.id,
      status: newStatus,
      endedBy,
      reason,
      durationSeconds,
    };

    emitToDevice(session.controllerDeviceId, 'session:ended', endedPayload);
    emitToDevice(session.targetDeviceId, 'session:ended', endedPayload);
    emitToAdmins('session:ended', endedPayload);

    await recordAuditLog({
      actorType: isAdmin ? 'ADMIN' : 'DEVICE',
      actorId: isAdmin ? req.admin.id : req.device.id,
      adminId: isAdmin ? req.admin.id : null,
      deviceId: isAdmin ? null : req.device.id,
      action: isAdmin ? 'SESSION_TERMINATED_BY_ADMIN' : 'SESSION_ENDED',
      severity: isAdmin ? 'WARNING' : 'INFO',
      ipAddress: req.ip,
      metadata: { sessionId: session.id, durationSeconds, reason },
    });

    return res.json({ success: true, data: { session: updated } });
  } catch (err) {
    return next(err);
  }
}

async function getSessionIceServers(req, res, next) {
  try {
    const { id } = req.params;
    const session = await prisma.remoteSession.findUnique({ where: { id } });

    if (!session || session.status !== 'ACTIVE') {
      throw new AppError('Active session not found', 404, 'SESSION_NOT_FOUND');
    }

    if (
      session.controllerDeviceId !== req.device.id &&
      session.targetDeviceId !== req.device.id
    ) {
      throw new AppError('Not a participant in this session', 403, 'FORBIDDEN');
    }

    const iceConfig = getIceServersForParticipant({
      sessionId: session.id,
      deviceId: req.device.id,
    });

    return res.json({ success: true, data: iceConfig });
  } catch (err) {
    return next(err);
  }
}

async function deleteSession(req, res, next) {
  try {
    const { id } = req.params;
    const session = await prisma.remoteSession.findUnique({ where: { id } });
    if (!session) {
      throw new AppError('Sesi tidak ditemukan', 404, 'SESSION_NOT_FOUND');
    }

    const isAdmin = Boolean(req.admin);
    const isParticipant =
      Boolean(req.device) &&
      (session.controllerDeviceId === req.device.id || session.targetDeviceId === req.device.id);

    if (!isAdmin && !isParticipant) {
      throw new AppError('Tidak diizinkan menghapus riwayat sesi ini', 403, 'FORBIDDEN');
    }

    if (session.status === 'ACTIVE') {
      throw new AppError('Akhiri sesi yang sedang berjalan sebelum menghapus riwayatnya', 409, 'SESSION_ACTIVE');
    }

    await prisma.$transaction([
      prisma.connectionLog.deleteMany({ where: { sessionId: session.id } }),
      prisma.remoteSession.delete({ where: { id: session.id } }),
    ]);

    return res.json({ success: true, data: { deleted: true } });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  listSessions,
  listActiveSessions,
  endSession,
  deleteSession,
  getSessionIceServers,
};
