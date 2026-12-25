const express = require('express');
const deviceController = require('../controllers/device.controller');
const { requireAdmin, requireDevice } = require('../middleware/auth');
const { deviceAuthLimiter } = require('../middleware/rateLimiter');
const { validate } = require('../middleware/validate');
const {
  registerDeviceSchema,
  refreshDeviceSchema,
  heartbeatSchema,
  blockDeviceSchema,
  listDevicesQuerySchema,
  uuidParamSchema,
} = require('../validators/device.validator');

const router = express.Router();

router.post('/register', deviceAuthLimiter, validate(registerDeviceSchema), deviceController.registerDevice);
router.post('/refresh', deviceAuthLimiter, validate(refreshDeviceSchema), deviceController.refreshDeviceToken);

router.get('/me', requireDevice, deviceController.getMyDevice);
router.post('/heartbeat', requireDevice, validate(heartbeatSchema), deviceController.heartbeat);

router.get('/', requireAdmin, validate(listDevicesQuerySchema, 'query'), deviceController.listDevices);
router.get('/:id', requireAdmin, validate(uuidParamSchema, 'params'), deviceController.getDeviceById);
router.patch(
  '/:id/block',
  requireAdmin,
  validate(uuidParamSchema, 'params'),
  validate(blockDeviceSchema),
  deviceController.blockDevice
);
router.patch('/:id/unblock', requireAdmin, validate(uuidParamSchema, 'params'), deviceController.unblockDevice);
router.patch(
  '/:id/deactivate',
  requireAdmin,
  validate(uuidParamSchema, 'params'),
  deviceController.deactivateDevice
);
router.delete('/:id', requireAdmin, validate(uuidParamSchema, 'params'), deviceController.deleteDevice);

module.exports = router;
