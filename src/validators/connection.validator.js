const { z } = require('zod');

const validateCodeSchema = z.object({
  code: z.string().trim().min(8).max(16),
});

const requestConnectionSchema = z.object({
  code: z.string().trim().min(8).max(16),
  requestedCapabilities: z
    .array(z.enum(['SCREEN_SHARE', 'REMOTE_INPUT']))
    .min(1)
    .default(['SCREEN_SHARE']),
});

const acceptConnectionSchema = z.object({
  grantedCapabilities: z
    .array(z.enum(['SCREEN_SHARE', 'REMOTE_INPUT']))
    .min(1)
    .optional(),
});

const rejectConnectionSchema = z.object({
  reason: z.string().trim().max(255).optional(),
});

module.exports = {
  validateCodeSchema,
  requestConnectionSchema,
  acceptConnectionSchema,
  rejectConnectionSchema,
};
