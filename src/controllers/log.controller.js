const prisma = require('../config/prisma');

async function listLogs(req, res, next) {
  try {
    const { page, limit } = req.query;
    const [totalConnections, recentConnections, recentAudit] = await Promise.all([
      prisma.connectionLog.count(),
      prisma.connectionLog.findMany({
        include: {
          controller: { select: { id: true, deviceName: true, model: true } },
          target: { select: { id: true, deviceName: true, model: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.auditLog.findMany({
        include: {
          admin: { select: { id: true, username: true } },
          device: { select: { id: true, deviceName: true } },
        },
        orderBy: { createdAt: 'desc' },
        take: 25,
      }),
    ]);

    return res.json({
      success: true,
      data: {
        connections: recentConnections,
        security: recentAudit,
        pagination: {
          page,
          limit,
          total: totalConnections,
          totalPages: Math.max(1, Math.ceil(totalConnections / limit)),
        },
      },
    });
  } catch (err) {
    return next(err);
  }
}

async function listConnectionLogs(req, res, next) {
  try {
    const { page, limit, search } = req.query;
    const where = {};

    if (search) {
      where.OR = [
        { result: { contains: search, mode: 'insensitive' } },
        { controller: { deviceName: { contains: search, mode: 'insensitive' } } },
        { target: { deviceName: { contains: search, mode: 'insensitive' } } },
      ];
    }

    const [total, logs] = await Promise.all([
      prisma.connectionLog.count({ where }),
      prisma.connectionLog.findMany({
        where,
        include: {
          controller: { select: { id: true, deviceName: true, model: true, manufacturer: true } },
          target: { select: { id: true, deviceName: true, model: true, manufacturer: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
    ]);

    return res.json({
      success: true,
      data: {
        logs,
        pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
      },
    });
  } catch (err) {
    return next(err);
  }
}

async function listSecurityLogs(req, res, next) {
  try {
    const { page, limit, search, severity } = req.query;
    const where = {};

    if (severity && severity !== 'ALL') {
      where.severity = severity;
    }
    if (search) {
      where.OR = [
        { action: { contains: search, mode: 'insensitive' } },
        { ipAddress: { contains: search, mode: 'insensitive' } },
      ];
    }

    const [total, logs] = await Promise.all([
      prisma.auditLog.count({ where }),
      prisma.auditLog.findMany({
        where,
        include: {
          admin: { select: { id: true, username: true } },
          device: { select: { id: true, deviceName: true, model: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
    ]);

    return res.json({
      success: true,
      data: {
        logs,
        pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
      },
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  listLogs,
  listConnectionLogs,
  listSecurityLogs,
};
