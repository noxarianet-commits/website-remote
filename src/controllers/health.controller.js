const prisma = require('../config/prisma');

async function healthCheck(_req, res) {
  let database = 'ok';
  try {
    await prisma.$queryRaw`SELECT 1`;
  } catch (_err) {
    database = 'error';
  }

  const statusCode = database === 'ok' ? 200 : 503;
  return res.status(statusCode).json({
    success: database === 'ok',
    data: {
      service: 'REMOTS API & Realtime Gateway',
      status: database === 'ok' ? 'healthy' : 'degraded',
      database,
      uptimeSeconds: Math.floor(process.uptime()),
      timestamp: new Date().toISOString(),
    },
  });
}

module.exports = { healthCheck };
