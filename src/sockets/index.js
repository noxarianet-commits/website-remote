const { Server } = require('socket.io');
const prisma = require('../config/prisma');
const env = require('../config/env');
const { verifyAccessToken } = require('../utils/jwt');
const { recordAuditLog } = require('../services/audit.service');
const { extractClientIp, buildDeviceTelemetryUpdate } = require('../services/telemetry.service');

let ioInstance = null;

function parseCookies(cookieHeader = '') {
  const cookies = {};
  cookieHeader.split(';').forEach((part) => {
    const idx = part.indexOf('=');
    if (idx > 0) {
      const key = part.slice(0, idx).trim();
      const val = decodeURIComponent(part.slice(idx + 1).trim());
      cookies[key] = val;
    }
  });
  return cookies;
}

function getIo() {
  return ioInstance;
}

function emitToDevice(deviceId, event, payload) {
  if (ioInstance) {
    ioInstance.to(`device:${deviceId}`).emit(event, payload);
  }
}

function emitToAdmins(event, payload) {
  if (ioInstance) {
    ioInstance.to('admins').emit(event, payload);
  }
}

async function disconnectDeviceSockets(deviceId, reason = 'DEVICE_REVOKED') {
  if (!ioInstance) return;
  const sockets = await ioInstance.in(`device:${deviceId}`).fetchSockets();
  for (const sock of sockets) {
    sock.emit('device:revoked', { reason });
    sock.disconnect(true);
  }
}

async function verifySessionParticipant(sessionId, deviceId) {
  if (!sessionId || !deviceId) return null;
  const session = await prisma.remoteSession.findUnique({
    where: { id: sessionId },
  });
  if (!session || session.status !== 'ACTIVE') {
    return null;
  }
  if (session.expiresAt < new Date()) {
    await prisma.remoteSession.update({
      where: { id: session.id },
      data: { status: 'TIMED_OUT', endedAt: new Date(), endReason: 'Session TTL expired' },
    });
    return null;
  }
  if (session.controllerDeviceId !== deviceId && session.targetDeviceId !== deviceId) {
    return null;
  }
  return session;
}

function initSocketServer(httpServer) {
  const io = new Server(httpServer, {
    cors: {
      origin: env.corsOrigins,
      credentials: true,
    },
    pingTimeout: 45000,
    pingInterval: 25000,
  });

  ioInstance = io;

  io.use(async (socket, next) => {
    try {
      const cookies = parseCookies(socket.handshake.headers?.cookie || '');
      const token = socket.handshake.auth?.token || cookies.remots_admin_token;

      if (!token) {
        return next(new Error('UNAUTHORIZED'));
      }

      const payload = verifyAccessToken(token);

      if (payload.type === 'admin') {
        const admin = await prisma.admin.findUnique({
          where: { id: payload.sub },
          select: { id: true, username: true, role: true, isActive: true },
        });
        if (!admin || !admin.isActive) {
          return next(new Error('ADMIN_INACTIVE'));
        }
        socket.data.actorType = 'ADMIN';
        socket.data.actorId = admin.id;
        socket.data.admin = admin;
        return next();
      }

      if (payload.type === 'device') {
        const device = await prisma.device.findUnique({
          where: { id: payload.sub },
        });
        if (!device || !device.isActive || device.isBlocked) {
          return next(new Error('DEVICE_UNAUTHORIZED'));
        }
        socket.data.actorType = 'DEVICE';
        socket.data.actorId = device.id;
        socket.data.device = device;
        return next();
      }

      return next(new Error('INVALID_TOKEN_TYPE'));
    } catch (_err) {
      return next(new Error('TOKEN_INVALID'));
    }
  });

  io.on('connection', async (socket) => {
    if (socket.data.actorType === 'ADMIN') {
      socket.join('admins');

      socket.on('admin:preview:join', ({ previewId } = {}) => {
        if (previewId && typeof previewId === 'string') {
          socket.join(`admin-preview:${previewId}`);
        }
      });

      socket.on('admin:webrtc:answer', ({ deviceId, previewId, sdp } = {}) => {
        if (deviceId && previewId && sdp) {
          emitToDevice(deviceId, 'admin:webrtc:answer', { previewId, sdp });
        }
      });

      socket.on('admin:webrtc:ice-candidate', ({ deviceId, previewId, candidate } = {}) => {
        if (deviceId && previewId && candidate) {
          emitToDevice(deviceId, 'admin:webrtc:ice-candidate', { previewId, candidate });
        }
      });

      return;
    }

    const deviceId = socket.data.actorId;
    socket.join(`device:${deviceId}`);

    try {
      const clientIp = extractClientIp(socket.handshake, socket.handshake.address);
      const telemetryUpdate = await buildDeviceTelemetryUpdate({ clientIp });
      const updated = await prisma.device.update({
        where: { id: deviceId },
        data: { isOnline: true, lastActiveAt: new Date(), ...telemetryUpdate },
        include: { permission: true },
      });
      emitToAdmins('device:online', updated);
    } catch (err) {
      console.error('[SOCKET] device online update error:', err.message);
    }

    socket.on('device:telemetry', async (telemetry = {}) => {
      try {
        const clientIp = extractClientIp(socket.handshake, socket.handshake.address);
        const telemetryUpdate = await buildDeviceTelemetryUpdate({ clientIp, telemetry });
        const updated = await prisma.device.update({
          where: { id: deviceId },
          data: { lastActiveAt: new Date(), ...telemetryUpdate },
          include: { permission: true },
        });
        emitToAdmins('device:telemetry', { device: updated });
      } catch (_err) {
        // ignore invalid telemetry payload
      }
    });

    socket.on('session:join', async ({ sessionId } = {}, ack) => {
      try {
        const session = await verifySessionParticipant(sessionId, deviceId);
        if (!session) {
          if (typeof ack === 'function') ack({ ok: false, error: 'SESSION_UNAUTHORIZED' });
          return;
        }
        socket.join(`session:${session.id}`);
        if (typeof ack === 'function') ack({ ok: true, sessionId: session.id });
      } catch (_err) {
        if (typeof ack === 'function') ack({ ok: false, error: 'INTERNAL_ERROR' });
      }
    });

    const relaySignaling = (eventName) => async (payload = {}) => {
      const { sessionId } = payload;
      const session = await verifySessionParticipant(sessionId, deviceId);
      if (!session) {
        socket.emit('signaling:error', { event: eventName, code: 'SESSION_UNAUTHORIZED' });
        return;
      }
      const peerId =
        session.controllerDeviceId === deviceId
          ? session.targetDeviceId
          : session.controllerDeviceId;

      emitToDevice(peerId, eventName, {
        ...payload,
        sessionId: session.id,
        fromDeviceId: deviceId,
      });
    };

    socket.on('webrtc:ready', relaySignaling('webrtc:ready'));
    socket.on('webrtc:offer', relaySignaling('webrtc:offer'));
    socket.on('webrtc:answer', relaySignaling('webrtc:answer'));
    socket.on('webrtc:ice-candidate', relaySignaling('webrtc:ice-candidate'));
    socket.on('remote:input:status', relaySignaling('remote:input:status'));
    socket.on('remote:apps-list', relaySignaling('remote:apps-list'));
    socket.on('session:screen-state', relaySignaling('session:screen-state'));

    socket.on('admin:webrtc:offer', ({ previewId, sdp } = {}) => {
      if (ioInstance && previewId && sdp) {
        ioInstance.to(`admin-preview:${previewId}`).emit('admin:webrtc:offer', {
          deviceId,
          previewId,
          sdp,
        });
      }
    });

    socket.on('admin:webrtc:ice-candidate', ({ previewId, candidate } = {}) => {
      if (ioInstance && previewId && candidate) {
        ioInstance.to(`admin-preview:${previewId}`).emit('admin:webrtc:ice-candidate', {
          deviceId,
          previewId,
          candidate,
        });
      }
    });

    socket.on('admin:command:status', (payload = {}) => {
      emitToAdmins('admin:command:status', { deviceId, ...payload });
    });

    socket.on('admin:apps-list', (payload = {}) => {
      emitToAdmins('admin:apps-list', {
        deviceId,
        apps: Array.isArray(payload.apps) ? payload.apps : [],
      });
    });

    socket.on('remote:input', async (payload = {}) => {
      const { sessionId, action } = payload;
      const session = await verifySessionParticipant(sessionId, deviceId);
      if (!session) {
        socket.emit('signaling:error', { event: 'remote:input', code: 'SESSION_UNAUTHORIZED' });
        return;
      }
      if (session.controllerDeviceId !== deviceId) {
        await recordAuditLog({
          actorType: 'DEVICE',
          actorId: deviceId,
          deviceId,
          action: 'UNAUTHORIZED_INPUT_ATTEMPT',
          severity: 'WARNING',
          metadata: { sessionId },
        });
        return;
      }
      if (!session.grantedCapabilities.includes('REMOTE_INPUT')) {
        socket.emit('signaling:error', { event: 'remote:input', code: 'CAPABILITY_NOT_GRANTED' });
        return;
      }
      emitToDevice(session.targetDeviceId, 'remote:input', {
        sessionId: session.id,
        fromDeviceId: deviceId,
        action,
      });
    });

    socket.on('disconnect', async () => {
      try {
        const remaining = await io.in(`device:${deviceId}`).fetchSockets();
        if (remaining.length === 0) {
          const updated = await prisma.device.update({
            where: { id: deviceId },
            data: { isOnline: false, lastActiveAt: new Date() },
            select: { id: true, deviceName: true, lastActiveAt: true },
          });
          emitToAdmins('device:offline', updated);
        }
      } catch (_err) {
        // Device may have been deleted while disconnecting
      }
    });
  });

  return io;
}

module.exports = {
  initSocketServer,
  getIo,
  emitToDevice,
  emitToAdmins,
  disconnectDeviceSockets,
};
