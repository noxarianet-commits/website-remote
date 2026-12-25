const prisma = require('../config/prisma');
const { verifyAccessToken } = require('../utils/jwt');
const { AppError } = require('../utils/errors');

function extractBearerToken(req) {
  const header = req.headers.authorization;
  if (header && header.startsWith('Bearer ')) {
    return header.slice(7).trim();
  }
  return null;
}

async function requireAdmin(req, res, next) {
  try {
    const token = req.cookies?.remots_admin_token || extractBearerToken(req);
    if (!token) {
      throw new AppError('Authentication required', 401, 'UNAUTHORIZED');
    }

    const payload = verifyAccessToken(token, 'remots-admin');
    if (payload.type !== 'admin') {
      throw new AppError('Invalid token type', 401, 'INVALID_TOKEN');
    }

    const admin = await prisma.admin.findUnique({
      where: { id: payload.sub },
      select: {
        id: true,
        username: true,
        displayName: true,
        role: true,
        isActive: true,
        lastLoginAt: true,
      },
    });

    if (!admin || !admin.isActive) {
      throw new AppError('Administrator account unavailable', 401, 'ADMIN_INACTIVE');
    }

    req.admin = admin;
    req.authActor = { type: 'ADMIN', id: admin.id };
    return next();
  } catch (err) {
    if (err instanceof AppError) {
      return next(err);
    }
    return next(new AppError('Invalid or expired administrator token', 401, 'TOKEN_EXPIRED'));
  }
}

async function requireDevice(req, res, next) {
  try {
    const token = extractBearerToken(req);
    if (!token) {
      throw new AppError('Device bearer token required', 401, 'UNAUTHORIZED');
    }

    const payload = verifyAccessToken(token, 'remots-device');
    if (payload.type !== 'device') {
      throw new AppError('Invalid device token type', 401, 'INVALID_TOKEN');
    }

    const device = await prisma.device.findUnique({
      where: { id: payload.sub },
      include: { permission: true },
    });

    if (!device || !device.isActive) {
      throw new AppError('Device is deactivated', 403, 'DEVICE_INACTIVE');
    }
    if (device.isBlocked) {
      throw new AppError('Device is blocked by administrator', 403, 'DEVICE_BLOCKED');
    }

    req.device = device;
    req.authActor = { type: 'DEVICE', id: device.id };
    return next();
  } catch (err) {
    if (err instanceof AppError) {
      return next(err);
    }
    return next(new AppError('Invalid or expired device token', 401, 'TOKEN_EXPIRED'));
  }
}

async function requireAdminOrDevice(req, res, next) {
  const hasCookie = Boolean(req.cookies?.remots_admin_token);
  const bearer = extractBearerToken(req);

  if (hasCookie) {
    return requireAdmin(req, res, next);
  }
  if (!bearer) {
    return next(new AppError('Authentication required', 401, 'UNAUTHORIZED'));
  }

  try {
    const decoded = verifyAccessToken(bearer);
    if (decoded.type === 'admin') {
      return requireAdmin(req, res, next);
    }
    if (decoded.type === 'device') {
      return requireDevice(req, res, next);
    }
    return next(new AppError('Unsupported token type', 401, 'INVALID_TOKEN'));
  } catch (_err) {
    return next(new AppError('Invalid or expired token', 401, 'TOKEN_EXPIRED'));
  }
}

module.exports = {
  requireAdmin,
  requireDevice,
  requireAdminOrDevice,
  extractBearerToken,
};
