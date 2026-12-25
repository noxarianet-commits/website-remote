const express = require('express');
const adminController = require('../controllers/admin.controller');
const { requireAdmin } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const { updateSettingsSchema } = require('../validators/admin.validator');

const router = express.Router();

router.use(requireAdmin);

router.get('/dashboard', adminController.getDashboard);
router.get('/settings', adminController.getSettings);
router.patch('/settings', validate(updateSettingsSchema), adminController.patchSettings);

module.exports = router;
