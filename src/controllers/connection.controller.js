const prisma = require('../config/prisma');
const { AppError } = require('../utils/errors');
const {
  sha256,
  randomHex,
  generateConnectionCode,
  normalizeConnectionCode,
} = require('../utils/crypto');
const { getAllSettings } = require('../services/settings.service');
const { getIceServersForParticipant } = require('../services/turn.service');
const { recordAuditLog } = require('../services/audit.service');
const { emitToDevice, emitToAdmins } = require('../sockets');

async function generateCode(req, res, next) {
  try {
    const settings = await getAllSettings();
    const deviceId = req.device.id;

    // Revoke previous unused active codes for this device
    await prisma.connectionCode.updateMany({
      where: { deviceId, isRevoked: false, usedAt: null },
      data: { isRevoked: true },
    });

    const plainCode = generateConnectionCode();
    const expiresAt = new Date(Date.now() + settings.connectionCodeTtlSeconds * 1000);

    const record = await prisma.connectionCode.create({
      data: {
        deviceId,
        code: plainCode,
        codeHash: sha256(plainCode),
        expiresAt,
      },
    });

    return res.status(201).json({
      success: true,
      data: {
        id: record.id,
        code: plainCode,
        expiresAt: record.expiresAt,
        ttlSeconds: settings.connectionCodeTtlSeconds,
      },
    });
  } catch (err) {
    return next(err);
  }
}

async function lookupActiveCode(rawCode, requesterDeviceId) {
  const normalized = normalizeConnectionCode(rawCode);
  if (!normalized) {
    throw new AppError('Invalid connection code format', 400, 'INVALID_CODE_FORMAT');
  }

  const codeRecord = await prisma.connectionCode.findUnique({
    where: { codeHash: sha256(normalized) },
    include: {
      device: {
        select: {
          id: true,
          deviceName: true,
          manufacturer: true,
          model: true,
          androidVersion: true,
          isOnline: true,
          isActive: true,
          isBlocked: true,
        },
      },
    },
  });

  if (!codeRecord || codeRecord.isRevoked || codeRecord.usedAt) {
    throw new AppError('Connection code is invalid or already used', 404, 'CODE_NOT_FOUND');
  }

  if (codeRecord.expiresAt < new Date()) {
    throw new AppError('Connection code has expired', 410, 'CODE_EXPIRED');
  }

  if (codeRecord.deviceId === requesterDeviceId) {
    throw new AppError('Cannot connect to your own device', 400, 'SELF_CONNECTION_FORBIDDEN');
  }

  if (!codeRecord.device.isActive || codeRecord.device.isBlocked) {
    throw new AppError('Target device is unavailable', 403, 'TARGET_UNAVAILABLE');
  }

  return codeRecord;
}

async function validateCode(req, res, next) {
  try {
    const codeRecord = await lookupActiveCode(req.body.code, req.device.id);
    return res.json({
      success: true,
      data: {
        valid: true,
        expiresAt: codeRecord.expiresAt,
        target: {
          id: codeRecord.device.id,
          deviceName: codeRecord.device.deviceName,
          manufacturer: codeRecord.device.manufacturer,
          model: codeRecord.device.model,
          androidVersion: codeRecord.device.androidVersion,
          isOnline: codeRecord.device.isOnline,
        },
      },
    });
  } catch (err) {
    return next(err);
  }
}

async function requestConnection(req, res, next) {
  try {
    const settings = await getAllSettings();
    const { code, requestedCapabilities } = req.body;
    const controller = req.device;
    const codeRecord = await lookupActiveCode(code, controller.id);

    const requestExpiresAt = new Date(Date.now() + settings.requestTtlSeconds * 1000);
    const request = await prisma.connectionRequest.create({
      data: {
        connectionCodeId: codeRecord.id,
        controllerDeviceId: controller.id,
        targetDeviceId: codeRecord.deviceId,
        requestedCapabilities,
        nonce: randomHex(24),
        expiresAt: requestExpiresAt,
      },
    });

    const payload = {
      requestId: request.id,
      requestedCapabilities: request.requestedCapabilities,
      expiresAt: request.expiresAt,
      controller: {
        id: controller.id,
        deviceName: controller.deviceName,
        manufacturer: controller.manufacturer,
        model: controller.model,
        androidVersion: controller.androidVersion,
      },
    };

    emitToDevice(codeRecord.deviceId, 'connection:request', payload);

    await recordAuditLog({
      actorType: 'DEVICE',
      actorId: controller.id,
      deviceId: controller.id,
      action: 'CONNECTION_REQUEST_SENT',
      severity: 'INFO',
      ipAddress: req.ip,
      metadata: { requestId: request.id, targetDeviceId: codeRecord.deviceId },
    });

    return res.status(201).json({
      success: true,
      data: {
        request,
        target: {
          id: codeRecord.device.id,
          deviceName: codeRecord.device.deviceName,
          model: codeRecord.device.model,
        },
      },
    });
  } catch (err) {
    return next(err);
  }
}

async function acceptConnection(req, res, next) {
  try {
    const settings = await getAllSettings();
    const { id } = req.params;
    const targetDevice = req.device;

    const request = await prisma.connectionRequest.findUnique({
      where: { id },
      include: {
        controller: {
          select: { id: true, deviceName: true, model: true, manufacturer: true },
        },
      },
    });

    if (!request) {
      throw new AppError('Connection request not found', 404, 'REQUEST_NOT_FOUND');
    }
    if (request.targetDeviceId !== targetDevice.id) {
      throw new AppError('Only the target device owner can accept this request', 403, 'FORBIDDEN');
    }
    if (request.status !== 'PENDING') {
      throw new AppError(`Request already ${request.status.toLowerCase()}`, 409, 'INVALID_REQUEST_STATE');
    }
    if (request.expiresAt < new Date()) {
      await prisma.connectionRequest.update({
        where: { id: request.id },
        data: { status: 'EXPIRED', respondedAt: new Date() },
      });
      throw new AppError('Connection request expired', 410, 'REQUEST_EXPIRED');
    }

    const grantedCapabilities = (req.body?.grantedCapabilities || request.requestedCapabilities).filter((cap) =>
      request.requestedCapabilities.includes(cap)
    );
    if (grantedCapabilities.length === 0) {
      grantedCapabilities.push('SCREEN_SHARE');
    }

    const sessionExpiresAt =
      settings.maxSessionDurationSeconds > 0
        ? new Date(Date.now() + settings.maxSessionDurationSeconds * 1000)
        : new Date('2099-12-31T23:59:59.000Z');
    const now = new Date();

    const [, , session] = await prisma.$transaction([
      prisma.connectionRequest.update({
        where: { id: request.id },
        data: { status: 'ACCEPTED', respondedAt: now },
      }),
      prisma.connectionCode.update({
        where: { id: request.connectionCodeId },
        data: { usedAt: now },
      }),
      prisma.remoteSession.create({
        data: {
          connectionRequestId: request.id,
          controllerDeviceId: request.controllerDeviceId,
          targetDeviceId: targetDevice.id,
          grantedCapabilities,
          status: 'ACTIVE',
          startedAt: now,
          expiresAt: sessionExpiresAt,
        },
      }),
    ]);

    await prisma.connectionLog.create({
      data: {
        sessionId: session.id,
        controllerDeviceId: request.controllerDeviceId,
        targetDeviceId: targetDevice.id,
        approvalStatus: 'ACCEPTED',
        result: 'SESSION_STARTED',
        startedAt: now,
      },
    });

    const targetIce = getIceServersForParticipant({ sessionId: session.id, deviceId: targetDevice.id });
    const controllerIce = getIceServersForParticipant({
      sessionId: session.id,
      deviceId: request.controllerDeviceId,
    });

    emitToDevice(request.controllerDeviceId, 'connection:accepted', {
      requestId: request.id,
      sessionId: session.id,
      grantedCapabilities,
      expiresAt: session.expiresAt,
      iceConfig: controllerIce,
      target: {
        id: targetDevice.id,
        deviceName: targetDevice.deviceName,
        model: targetDevice.model,
      },
    });

    const startedPayload = {
      sessionId: session.id,
      controllerDeviceId: session.controllerDeviceId,
      targetDeviceId: session.targetDeviceId,
      grantedCapabilities,
      startedAt: session.startedAt,
      expiresAt: session.expiresAt,
    };
    emitToDevice(request.controllerDeviceId, 'session:started', startedPayload);
    emitToDevice(targetDevice.id, 'session:started', startedPayload);
    emitToAdmins('session:started', startedPayload);

    await recordAuditLog({
      actorType: 'DEVICE',
      actorId: targetDevice.id,
      deviceId: targetDevice.id,
      action: 'CONNECTION_REQUEST_ACCEPTED',
      severity: 'INFO',
      ipAddress: req.ip,
      metadata: { sessionId: session.id, controllerDeviceId: request.controllerDeviceId },
    });

    return res.json({
      success: true,
      data: {
        session,
        iceConfig: targetIce,
      },
    });
  } catch (err) {
    return next(err);
  }
}

async function rejectConnection(req, res, next) {
  try {
    const { id } = req.params;
    const reason = req.body?.reason || 'Rejected by device owner';
    const targetDevice = req.device;

    const request = await prisma.connectionRequest.findUnique({ where: { id } });
    if (!request) {
      throw new AppError('Connection request not found', 404, 'REQUEST_NOT_FOUND');
    }
    if (request.targetDeviceId !== targetDevice.id) {
      throw new AppError('Only the target device owner can reject this request', 403, 'FORBIDDEN');
    }
    if (request.status !== 'PENDING') {
      throw new AppError(`Request already ${request.status.toLowerCase()}`, 409, 'INVALID_REQUEST_STATE');
    }

    const now = new Date();
    await prisma.$transaction([
      prisma.connectionRequest.update({
        where: { id: request.id },
        data: { status: 'REJECTED', respondedAt: now },
      }),
      prisma.connectionLog.create({
        data: {
          controllerDeviceId: request.controllerDeviceId,
          targetDeviceId: request.targetDeviceId,
          approvalStatus: 'REJECTED',
          result: reason,
          startedAt: now,
          endedAt: now,
        },
      }),
    ]);

    emitToDevice(request.controllerDeviceId, 'connection:rejected', {
      requestId: request.id,
      reason,
    });

    await recordAuditLog({
      actorType: 'DEVICE',
      actorId: targetDevice.id,
      deviceId: targetDevice.id,
      action: 'CONNECTION_REQUEST_REJECTED',
      severity: 'INFO',
      ipAddress: req.ip,
      metadata: { requestId: request.id, reason },
    });

    return res.json({ success: true, data: { rejected: true } });
  } catch (err) {
    return next(err);
  }
}

async function cancelConnection(req, res, next) {
  try {
    const { id } = req.params;
    const deviceId = req.device.id;

    const request = await prisma.connectionRequest.findUnique({ where: { id } });
    if (!request) {
      throw new AppError('Connection request not found', 404, 'REQUEST_NOT_FOUND');
    }
    if (request.controllerDeviceId !== deviceId && request.targetDeviceId !== deviceId) {
      throw new AppError('Not authorized to cancel this request', 403, 'FORBIDDEN');
    }
    if (request.status !== 'PENDING') {
      throw new AppError('Only pending requests can be cancelled', 409, 'INVALID_REQUEST_STATE');
    }

    await prisma.connectionRequest.update({
      where: { id: request.id },
      data: { status: 'CANCELLED', respondedAt: new Date() },
    });

    const peerId = request.controllerDeviceId === deviceId ? request.targetDeviceId : request.controllerDeviceId;
    emitToDevice(peerId, 'connection:cancelled', { requestId: request.id });

    return res.json({ success: true, data: { cancelled: true } });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  generateCode,
  validateCode,
  requestConnection,
  acceptConnection,
  rejectConnection,
  cancelConnection,
};
