const express = require('express');
const http = require('http');
const path = require('path');
const cors = require('cors');
const helmet = require('helmet');
const cookieParser = require('cookie-parser');
const morgan = require('morgan');

const env = require('./src/config/env');
const prisma = require('./src/config/prisma');
const apiRouter = require('./src/routes');
const { apiLimiter } = require('./src/middleware/rateLimiter');
const { notFoundHandler, errorHandler } = require('./src/middleware/errorHandler');
const { initSocketServer } = require('./src/sockets');
const { startMaintenanceLoop, stopMaintenanceLoop } = require('./src/services/maintenance.service');

const app = express();
const server = http.createServer(app);
server.keepAliveTimeout = 65000;
server.headersTimeout = 66000;

app.set('trust proxy', 1);

app.use(
  helmet({
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    crossOriginOpenerPolicy: false,
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'", 'https://unpkg.com'],
        styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com', 'https://unpkg.com'],
        fontSrc: ["'self'", 'https://fonts.gstatic.com'],
        imgSrc: [
          "'self'",
          'data:',
          'https://tile.openstreetmap.org',
          'https://*.tile.openstreetmap.org',
          'https://server.arcgisonline.com',
        ],
        mediaSrc: ["'self'", 'blob:', 'mediastream:'],
        connectSrc: ["'self'", 'wss:', 'ws:', ...env.corsOrigins],
        upgradeInsecureRequests: null,
      },
    },
    crossOriginEmbedderPolicy: false,
  })
);

app.use(
  cors({
    origin(origin, callback) {
      if (!origin || env.corsOrigins.includes(origin)) {
        return callback(null, true);
      }
      return callback(new Error('Not allowed by CORS'));
    },
    credentials: true,
  })
);

app.use(cookieParser());
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: false }));

if (env.nodeEnv !== 'test') {
  app.use(morgan(env.isProduction ? 'combined' : 'dev'));
}

// Serve ONLY static public assets (never src/, prisma/, or .env)
app.use(express.static(path.join(__dirname, 'public')));

// REST API
app.use('/api', apiLimiter, apiRouter);

// Fallback & Error Handlers
app.use(notFoundHandler);
app.use(errorHandler);

// Socket.IO + WebRTC Signaling
initSocketServer(server);

async function startServer() {
  const port = Number(process.env.SERVER_PORT || process.env.PORT || env.port || 3000);
  try {
    await prisma.$queryRaw`SELECT 1`;
    console.log('[REMOTS] PostgreSQL connected.');
    startMaintenanceLoop();
  } catch (err) {
    console.warn(`[REMOTS] PostgreSQL not ready yet (${err.message.split('\n')[0]}). Run "npm run db:check" to verify .env.`);
  }

  server.listen(port, '0.0.0.0', () => {
    console.log(`[REMOTS] Server listening on http://0.0.0.0:${port} (${env.nodeEnv})`);
  });
  return server;
}

if (require.main === module) {
  startServer();
}

process.on('SIGTERM', async () => {
  stopMaintenanceLoop();
  await prisma.$disconnect();
  server.close(() => process.exit(0));
});

process.on('SIGINT', async () => {
  stopMaintenanceLoop();
  await prisma.$disconnect();
  server.close(() => process.exit(0));
});

module.exports = { app, server, startServer };
