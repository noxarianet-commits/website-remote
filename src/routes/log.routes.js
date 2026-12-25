const express = require('express');
const logController = require('../controllers/log.controller');
const { requireAdmin } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const { paginationQuerySchema } = require('../validators/admin.validator');
const { uuidParamSchema } = require('../validators/device.validator');

const router = express.Router();

router.use(requireAdmin);

router.get('/', validate(paginationQuerySchema, 'query'), logController.listLogs);
router.get('/connections', validate(paginationQuerySchema, 'query'), logController.listConnectionLogs);
router.delete('/connections/:id', validate(uuidParamSchema, 'params'), logController.deleteConnectionLog);
router.get('/security', validate(paginationQuerySchema, 'query'), logController.listSecurityLogs);
router.delete('/security/:id', validate(uuidParamSchema, 'params'), logController.deleteSecurityLog);

module.exports = router;
