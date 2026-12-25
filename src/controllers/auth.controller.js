const argon2 = require('argon2');
const crypto = require('crypto');
const prisma = require('../config/prisma');
const env = require('../config/env');
const { AppError } = require('../utils/errors');
const { sha256 } = require('../utils/crypto');
const {
  signAdminAccessToken,
  signAdminRefreshToken,
  verifyRefreshToken,
} = require('../utils/jwt');
const { recordAuditLog } = require('../services/audit.service');
const { extractClientIp } = require('../services/telemetry.service');

function setAdminCookies(res, accessToken, refreshToken) {
  const baseOptions = {
    httpOnly: true,
    secure: env.cookieSecure,
    sameSite: env.cookieSameSite,
    path: '/',
  };
  res.cookie('remots_admin_token', accessToken, {
    ...baseOptions,
    maxAge: 15 * 60 * 1000,
  });
  res.cookie('remots_admin_refresh', refreshToken, {
    ...baseOptions,
    maxAge: env.adminRefreshTtlDays * 24 * 60 * 60 * 1000,
  });
}

function clearAdminCookies(res) {
  const baseOptions = {
    httpOnly: true,
    secure: env.cookieSecure,
    sameSite: env.cookieSameSite,
    path: '/',
  };
  res.clearCookie('remots_admin_token', baseOptions);
  res.clearCookie('remots_admin_refresh', baseOptions);
}

async function login(req, res, next) {
  try {
    const { username, password } = req.body;
    const ipAddress = extractClientIp(req);
    const userAgent = req.get('user-agent') || null;

    const admin = await prisma.admin.findUnique({ where: { username } });
    if (!admin || !admin.isActive) {
      await recordAuditLog({
        actorType: 'ADMIN',
        action: 'ADMIN_LOGIN_FAILED',
        severity: 'WARNING',
        ipAddress,
        userAgent,
        metadata: { username, reason: 'UNKNOWN_OR_INACTIVE' },
      });
      throw new AppError('Invalid username or password', 401, 'INVALID_CREDENTIALS');
    }

    const valid = await argon2.verify(admin.passwordHash, password);
    if (!valid) {
      await recordAuditLog({
        actorType: 'ADMIN',
        actorId: admin.id,
        adminId: admin.id,
        action: 'ADMIN_LOGIN_FAILED',
        severity: 'WARNING',
        ipAddress,
        userAgent,
        metadata: { username, reason: 'BAD_PASSWORD' },
      });
      throw new AppError('Invalid username or password', 401, 'INVALID_CREDENTIALS');
    }

    const tokenFamily = crypto.randomUUID();
    const accessToken = signAdminAccessToken(admin);
    const refreshToken = signAdminRefreshToken(admin.id, tokenFamily);
    const expiresAt = new Date(Date.now() + env.adminRefreshTtlDays * 24 * 60 * 60 * 1000);

    await prisma.$transaction([
      prisma.adminSession.create({
        data: {
          adminId: admin.id,
          tokenFamily,
          refreshTokenHash: sha256(refreshToken),
          ipAddress,
          userAgent,
          expiresAt,
        },
      }),
      prisma.admin.update({
        where: { id: admin.id },
        data: { lastLoginAt: new Date() },
      }),
    ]);

    await recordAuditLog({
      actorType: 'ADMIN',
      actorId: admin.id,
      adminId: admin.id,
      action: 'ADMIN_LOGIN_SUCCESS',
      severity: 'INFO',
      ipAddress,
      userAgent,
    });

    setAdminCookies(res, accessToken, refreshToken);

    return res.json({
      success: true,
      data: {
        admin: {
          id: admin.id,
          username: admin.username,
          displayName: admin.displayName,
          role: admin.role,
          lastLoginAt: admin.lastLoginAt,
        },
        accessToken,
      },
    });
  } catch (err) {
    return next(err);
  }
}

async function refresh(req, res, next) {
  try {
    const token = req.cookies?.remots_admin_refresh || req.body?.refreshToken;
    if (!token) {
      throw new AppError('Refresh token required', 401, 'NO_REFRESH_TOKEN');
    }

    const payload = verifyRefreshToken(token, 'remots-admin');
    if (payload.type !== 'admin_refresh') {
      throw new AppError('Invalid refresh token', 401, 'INVALID_REFRESH_TOKEN');
    }

    const hash = sha256(token);
    const session = await prisma.adminSession.findUnique({
      where: { refreshTokenHash: hash },
      include: { admin: true },
    });

    if (!session) {
      // Possible replay attack: revoke entire family
      if (payload.family) {
        await prisma.adminSession.updateMany({
          where: { tokenFamily: payload.family, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      }
      throw new AppError('Refresh token reuse detected', 401, 'REFRESH_REUSE_DETECTED');
    }

    if (session.revokedAt || session.expiresAt < new Date() || !session.admin.isActive) {
      await prisma.adminSession.updateMany({
        where: { tokenFamily: session.tokenFamily, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      throw new AppError('Refresh session expired or revoked', 401, 'REFRESH_REVOKED');
    }

    const newAccessToken = signAdminAccessToken(session.admin);
    const newRefreshToken = signAdminRefreshToken(session.admin.id, session.tokenFamily);
    const newExpiresAt = new Date(Date.now() + env.adminRefreshTtlDays * 24 * 60 * 60 * 1000);

    await prisma.$transaction([
      prisma.adminSession.update({
        where: { id: session.id },
        data: { revokedAt: new Date() },
      }),
      prisma.adminSession.create({
        data: {
          adminId: session.admin.id,
          tokenFamily: session.tokenFamily,
          refreshTokenHash: sha256(newRefreshToken),
          ipAddress: req.ip,
          userAgent: req.get('user-agent') || null,
          expiresAt: newExpiresAt,
        },
      }),
    ]);

    setAdminCookies(res, newAccessToken, newRefreshToken);

    return res.json({
      success: true,
      data: { accessToken: newAccessToken },
    });
  } catch (err) {
    if (err instanceof AppError) return next(err);
    return next(new AppError('Failed to refresh session', 401, 'REFRESH_FAILED'));
  }
}

async function logout(req, res, next) {
  try {
    const token = req.cookies?.remots_admin_refresh || req.body?.refreshToken;
    if (token) {
      await prisma.adminSession.updateMany({
        where: { refreshTokenHash: sha256(token), revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }
    if (req.admin) {
      await recordAuditLog({
        actorType: 'ADMIN',
        actorId: req.admin.id,
        adminId: req.admin.id,
        action: 'ADMIN_LOGOUT',
        severity: 'INFO',
        ipAddress: req.ip,
      });
    }
    clearAdminCookies(res);
    return res.json({ success: true, data: { loggedOut: true } });
  } catch (err) {
    return next(err);
  }
}

async function me(req, res) {
  return res.json({
    success: true,
    data: { admin: req.admin },
  });
}

async function changePassword(req, res, next) {
  try {
    const { currentPassword, newPassword } = req.body;
    const admin = await prisma.admin.findUnique({ where: { id: req.admin.id } });
    const valid = await argon2.verify(admin.passwordHash, currentPassword);
    if (!valid) {
      throw new AppError('Current password is incorrect', 400, 'INVALID_CURRENT_PASSWORD');
    }

    const newHash = await argon2.hash(newPassword, {
      type: argon2.argon2id,
      memoryCost: 65536,
      timeCost: 3,
      parallelism: 4,
    });

    await prisma.$transaction([
      prisma.admin.update({
        where: { id: admin.id },
        data: { passwordHash: newHash },
      }),
      prisma.adminSession.updateMany({
        where: { adminId: admin.id, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
    ]);

    await recordAuditLog({
      actorType: 'ADMIN',
      actorId: admin.id,
      adminId: admin.id,
      action: 'ADMIN_PASSWORD_CHANGED',
      severity: 'WARNING',
      ipAddress: req.ip,
    });

    clearAdminCookies(res);
    return res.json({
      success: true,
      data: { message: 'Password updated. Please log in again.' },
    });
  } catch (err) {
    return next(err);
  }
}

async function listAdminSessions(req, res, next) {
  try {
    const sessions = await prisma.adminSession.findMany({
      where: { adminId: req.admin.id, revokedAt: null, expiresAt: { gt: new Date() } },
      select: {
        id: true,
        ipAddress: true,
        userAgent: true,
        createdAt: true,
        expiresAt: true,
      },
      orderBy: { createdAt: 'desc' },
    });
    return res.json({ success: true, data: { sessions } });
  } catch (err) {
    return next(err);
  }
}

async function revokeAllAdminSessions(req, res, next) {
  try {
    await prisma.adminSession.updateMany({
      where: { adminId: req.admin.id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    await recordAuditLog({
      actorType: 'ADMIN',
      actorId: req.admin.id,
      adminId: req.admin.id,
      action: 'ADMIN_SESSIONS_REVOKED_ALL',
      severity: 'WARNING',
      ipAddress: req.ip,
    });
    clearAdminCookies(res);
    return res.json({ success: true, data: { revoked: true } });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  login,
  refresh,
  logout,
  me,
  changePassword,
  listAdminSessions,
  revokeAllAdminSessions,
};
