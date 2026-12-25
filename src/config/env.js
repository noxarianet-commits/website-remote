const dotenv = require('dotenv');
const path = require('path');

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const parseOrigins = (raw) => {
  if (!raw) {
    return ['https://noxarianet.web.id', 'https://noxarianet.biz.id'];
  }
  return raw
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
};

const appUrl = process.env.APP_URL || 'https://noxarianet.web.id';
const apiUrl = process.env.API_URL || 'https://noxarianet.biz.id/api';
const cookieSecure = process.env.COOKIE_SECURE
  ? process.env.COOKIE_SECURE === 'true'
  : process.env.NODE_ENV === 'production';

let isCrossSiteApi = false;
try {
  isCrossSiteApi = new URL(appUrl).hostname !== new URL(apiUrl).hostname;
} catch (_err) {
  isCrossSiteApi = false;
}

const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  isProduction: process.env.NODE_ENV === 'production',
  port: Number(process.env.SERVER_PORT || process.env.PORT || 3000),
  databaseUrl: process.env.DATABASE_URL || '',
  jwtSecret: process.env.JWT_SECRET || 'dev_insecure_access_secret_change_in_production',
  jwtRefreshSecret: process.env.JWT_REFRESH_SECRET || 'dev_insecure_refresh_secret_change_in_production',
  appUrl,
  apiUrl,
  corsOrigins: parseOrigins(process.env.CORS_ORIGINS),
  turnServerUrls: (process.env.TURN_SERVER_URL || 'stun:stun.l.google.com:19302')
    .split(',')
    .map((u) => u.trim())
    .filter(Boolean),
  turnSecret: process.env.TURN_SECRET || '',
  turnUsername: process.env.TURN_USERNAME || '',
  turnCredential: process.env.TURN_CREDENTIAL || '',
  turnUsername: process.env.TURN_USERNAME || '',
  turnCredential: process.env.TURN_CREDENTIAL || '',
  cookieSecure,
  cookieSameSite: cookieSecure && isCrossSiteApi ? 'none' : 'strict',
  accessTokenTtl: '15m',
  adminRefreshTtlDays: 7,
  deviceRefreshTtlDays: 3650,
};

module.exports = env;
