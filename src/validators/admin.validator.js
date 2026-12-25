const { z } = require('zod');

const paginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  search: z.string().trim().max(100).optional(),
  severity: z.enum(['ALL', 'INFO', 'WARNING', 'CRITICAL']).default('ALL'),
});

const updateSettingsSchema = z.object({
  connectionCodeTtlSeconds: z.coerce.number().int().min(60).max(1800).optional(),
  requestTtlSeconds: z.coerce.number().int().min(30).max(300).optional(),
  maxSessionDurationSeconds: z.coerce.number().int().min(300).max(14400).optional(),
  heartbeatTimeoutSeconds: z.coerce.number().int().min(30).max(600).optional(),
  allowNewRegistrations: z.boolean().optional(),
  requireAccessibilityForInput: z.boolean().optional(),
});

module.exports = { paginationQuerySchema, updateSettingsSchema };
