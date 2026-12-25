const { z } = require('zod');

const registerDeviceSchema = z.object({
  deviceKey: z.string().trim().min(8).max(128),
  deviceName: z.string().trim().min(2).max(120),
  manufacturer: z.string().trim().min(1).max(80),
  model: z.string().trim().min(1).max(80),
  androidVersion: z.string().trim().min(1).max(32),
  appVersion: z.string().trim().min(1).max(32),
  publicFingerprint: z.string().trim().max(256).optional().nullable(),
  telemetry: z
    .object({
      localIp: z.string().trim().max(64).optional().nullable(),
      networkType: z.string().trim().max(32).optional().nullable(),
      networkName: z.string().trim().max(120).optional().nullable(),
      latitude: z.coerce.number().min(-90).max(90).optional().nullable(),
      longitude: z.coerce.number().min(-180).max(180).optional().nullable(),
      batteryLevel: z.coerce.number().int().min(0).max(100).optional().nullable(),
    })
    .optional(),
});

const refreshDeviceSchema = z.object({
  refreshToken: z.string().min(16),
});

const heartbeatSchema = z.object({
  appVersion: z.string().trim().max(32).optional(),
  deviceName: z.string().trim().min(2).max(120).optional(),
  permissions: z
    .object({
      mediaProjectionGranted: z.boolean().optional(),
      accessibilityEnabled: z.boolean().optional(),
      notificationsEnabled: z.boolean().optional(),
      foregroundServiceReady: z.boolean().optional(),
    })
    .optional(),
  telemetry: z
    .object({
      localIp: z.string().trim().max(64).optional().nullable(),
      networkType: z.string().trim().max(32).optional().nullable(),
      networkName: z.string().trim().max(120).optional().nullable(),
      latitude: z.coerce.number().min(-90).max(90).optional().nullable(),
      longitude: z.coerce.number().min(-180).max(180).optional().nullable(),
      batteryLevel: z.coerce.number().int().min(0).max(100).optional().nullable(),
    })
    .optional(),
});

const blockDeviceSchema = z.object({
  reason: z.string().trim().min(3).max(500),
  expiresAt: z.string().datetime().optional().nullable(),
});

const listDevicesQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(100).optional(),
  status: z.enum(['all', 'online', 'offline', 'blocked', 'inactive']).default('all'),
});

const uuidParamSchema = z.object({
  id: z.string().uuid(),
});

module.exports = {
  registerDeviceSchema,
  refreshDeviceSchema,
  heartbeatSchema,
  blockDeviceSchema,
  listDevicesQuerySchema,
  uuidParamSchema,
};
