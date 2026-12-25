const express = require('express');
const connectionController = require('../controllers/connection.controller');
const { requireDevice } = require('../middleware/auth');
const { connectionCodeLimiter } = require('../middleware/rateLimiter');
const { validate } = require('../middleware/validate');
const { uuidParamSchema } = require('../validators/device.validator');
const {
  validateCodeSchema,
  requestConnectionSchema,
  acceptConnectionSchema,
  rejectConnectionSchema,
} = require('../validators/connection.validator');

const router = express.Router();

router.use(requireDevice);

router.post('/code', connectionCodeLimiter, connectionController.generateCode);
router.post('/validate', connectionCodeLimiter, validate(validateCodeSchema), connectionController.validateCode);
router.post('/request', connectionCodeLimiter, validate(requestConnectionSchema), connectionController.requestConnection);
router.post(
  '/:id/accept',
  validate(uuidParamSchema, 'params'),
  validate(acceptConnectionSchema),
  connectionController.acceptConnection
);
router.post(
  '/:id/reject',
  validate(uuidParamSchema, 'params'),
  validate(rejectConnectionSchema),
  connectionController.rejectConnection
);
router.delete('/:id', validate(uuidParamSchema, 'params'), connectionController.cancelConnection);

module.exports = router;
