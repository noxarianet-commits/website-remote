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

const adminCreateDeviceSchema = z.object({
  deviceKey: z.string().trim().min(8).max(128).optional(),
  deviceName: z.string().trim().min(2).max(120),
  manufacturer: z.string().trim().min(2).max(80).default('Android'),
  model: z.string().trim().min(1).max(80).default('Generic'),
  androidVersion: z.string().trim().min(1).max(32).default('13'),
  appVersion: z.string().trim().min(1).max(32).default('1.0.0'),
  isActive: z.boolean().optional().default(true),
});

const adminUpdateDeviceSchema = z
  .object({
    deviceName: z.string().trim().min(2).max(120).optional(),
    manufacturer: z.string().trim().min(2).max(80).optional(),
    model: z.string().trim().min(1).max(80).optional(),
    androidVersion: z.string().trim().min(1).max(32).optional(),
    appVersion: z.string().trim().min(1).max(32).optional(),
    isActive: z.boolean().optional(),
  })
  .refine((obj) => Object.keys(obj).length > 0, {
    message: 'Minimal satu field harus diisi untuk memperbarui perangkat',
  });

const deleteDeviceLogsQuerySchema = z.object({
  type: z.enum(['all', 'connections', 'audit']).default('all'),
});

const adminDeviceCommandSchema = z.object({
  command: z.enum([
    'WAKE_SCREEN',
    'UNLOCK_SWIPE',
    'UNLOCK_PIN',
    'UNLOCK_PATTERN',
    'UNLOCK_PASSWORD',
    'GET_APPS',
    'LAUNCH_APP',
    'NAV_BACK',
    'NAV_HOME',
    'NAV_RECENTS',
    'NAV_NOTIFICATIONS',
    'NAV_LOCK_SCREEN',
    'SCROLL_DOWN',
    'SCROLL_UP',
    'SCROLL_LEFT',
    'SCROLL_RIGHT',
    'INPUT_TEXT',
    'TORCH_ON',
    'TORCH_OFF',
    'TORCH_BLINK_ON',
    'TORCH_BLINK_OFF',
    'START_CAMERA',
    'STOP_CAMERA',
  ]),
  mode: z.enum(['back', 'front']).optional().default('back'),
  intervalMs: z.coerce.number().int().min(90).max(2000).optional().default(160),
  previewId: z.string().uuid().optional(),
  text: z.string().min(1).max(1000).optional(),
  pin: z.string().regex(/^\d{3,16}$/, 'PIN harus 3 sampai 16 digit angka').optional(),
  dots: z.array(z.coerce.number().int().min(1).max(9)).min(2).max(9).optional(),
  password: z.string().min(1).max(256).optional(),
  packageName: z.string().min(2).max(200).optional(),
  submit: z.boolean().optional().default(false),
});

module.exports = {
  registerDeviceSchema,
  refreshDeviceSchema,
  heartbeatSchema,
  blockDeviceSchema,
  listDevicesQuerySchema,
  uuidParamSchema,
  adminCreateDeviceSchema,
  adminUpdateDeviceSchema,
  deleteDeviceLogsQuerySchema,
  adminDeviceCommandSchema,
};
