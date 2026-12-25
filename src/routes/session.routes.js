const express = require('express');
const sessionController = require('../controllers/session.controller');
const { requireAdmin, requireDevice, requireAdminOrDevice } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const { uuidParamSchema } = require('../validators/device.validator');

const router = express.Router();

router.get('/', requireAdminOrDevice, sessionController.listSessions);
router.get('/active', requireAdmin, sessionController.listActiveSessions);
router.post('/:id/end', requireAdminOrDevice, validate(uuidParamSchema, 'params'), sessionController.endSession);
router.delete('/:id', requireAdminOrDevice, validate(uuidParamSchema, 'params'), sessionController.deleteSession);
router.get(
  '/:id/ice-servers',
  requireDevice,
  validate(uuidParamSchema, 'params'),
  sessionController.getSessionIceServers
);

module.exports = router;
