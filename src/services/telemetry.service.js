const GEO_CACHE = new Map();
const CACHE_TTL_MS = 60 * 60 * 1000;
const MAX_CACHE_ENTRIES = 500;

function normalizeIp(rawIp) {
  if (!rawIp) return null;
  let ip = String(rawIp).split(',')[0].trim();
  if (ip.startsWith('::ffff:')) {
    ip = ip.slice(7);
  }
  return ip || null;
}

function extractClientIp(reqOrHeaders, fallbackAddress = null) {
  if (!reqOrHeaders) return normalizeIp(fallbackAddress);
  const headers = reqOrHeaders.headers || reqOrHeaders;
  const candidate =
    headers['cf-connecting-ip'] ||
    headers['x-real-ip'] ||
    headers['x-forwarded-for'] ||
    reqOrHeaders.ip ||
    fallbackAddress;
  return normalizeIp(candidate);
}

function isPrivateOrLocalIp(ip) {
  if (!ip) return true;
  if (ip === '127.0.0.1' || ip === '::1' || ip === 'localhost') return true;
  if (ip.startsWith('10.') || ip.startsWith('192.168.') || ip.startsWith('169.254.')) return true;
  if (ip.startsWith('fc') || ip.startsWith('fd') || ip.startsWith('fe80:')) return true;
  const parts = ip.split('.').map(Number);
  if (parts.length === 4 && parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) {
    return true;
  }
  return false;
}

async function lookupIpGeolocation(rawIp) {
  const ip = normalizeIp(rawIp);
  if (!ip) return {};

  if (isPrivateOrLocalIp(ip)) {
    return {
      lastIp: ip,
      isp: 'Jaringan Lokal / Private',
      locationCity: 'Lokal (LAN / Localhost)',
      locationRegion: 'Jaringan Internal',
      locationCountry: 'ID',
      locationSource: 'LOCAL',
    };
  }

  const cached = GEO_CACHE.get(ip);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  try {
    const res = await fetch(`https://ipwho.is/${encodeURIComponent(ip)}`, {
      signal: AbortSignal.timeout(2500),
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) {
      return { lastIp: ip };
    }
    const json = await res.json();
    if (!json || json.success === false) {
      return { lastIp: ip };
    }

    const geo = {
      lastIp: ip,
      isp: json.connection?.isp || json.connection?.org || null,
      locationCity: json.city || null,
      locationRegion: json.region || null,
      locationCountry: json.country || null,
      latitude: typeof json.latitude === 'number' ? json.latitude : null,
      longitude: typeof json.longitude === 'number' ? json.longitude : null,
      locationSource: 'IP',
    };

    if (GEO_CACHE.size >= MAX_CACHE_ENTRIES) {
      const oldestKey = GEO_CACHE.keys().next().value;
      if (oldestKey) GEO_CACHE.delete(oldestKey);
    }
    GEO_CACHE.set(ip, { data: geo, expiresAt: Date.now() + CACHE_TTL_MS });
    return geo;
  } catch (_err) {
    return { lastIp: ip };
  }
}

async function buildDeviceTelemetryUpdate({ clientIp, telemetry = {} }) {
  const ipData = await lookupIpGeolocation(clientIp);
  const update = { ...ipData };

  if (telemetry.localIp) update.localIp = String(telemetry.localIp).slice(0, 64);
  if (telemetry.networkType) update.networkType = String(telemetry.networkType).slice(0, 32);
  if (telemetry.networkName) update.networkName = String(telemetry.networkName).slice(0, 120);
  if (typeof telemetry.batteryLevel === 'number') {
    update.batteryLevel = Math.max(0, Math.min(100, Math.round(telemetry.batteryLevel)));
  }

  if (
    typeof telemetry.latitude === 'number' &&
    typeof telemetry.longitude === 'number' &&
    telemetry.latitude >= -90 &&
    telemetry.latitude <= 90 &&
    telemetry.longitude >= -180 &&
    telemetry.longitude <= 180
  ) {
    update.latitude = telemetry.latitude;
    update.longitude = telemetry.longitude;
    update.locationSource = 'GPS';
  }

  return update;
}

module.exports = {
  normalizeIp,
  extractClientIp,
  isPrivateOrLocalIp,
  lookupIpGeolocation,
  buildDeviceTelemetryUpdate,
};
