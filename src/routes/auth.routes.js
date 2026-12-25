const express = require('express');
const authController = require('../controllers/auth.controller');
const { requireAdmin } = require('../middleware/auth');
const { authLimiter } = require('../middleware/rateLimiter');
const { validate } = require('../middleware/validate');
const { loginSchema, changePasswordSchema } = require('../validators/auth.validator');

const router = express.Router();

router.post('/login', authLimiter, validate(loginSchema), authController.login);
router.post('/refresh', authController.refresh);
router.post('/logout', authController.logout);
router.get('/me', requireAdmin, authController.me);
router.patch('/password', requireAdmin, validate(changePasswordSchema), authController.changePassword);
router.get('/sessions', requireAdmin, authController.listAdminSessions);
router.post('/sessions/revoke-all', requireAdmin, authController.revokeAllAdminSessions);

module.exports = router;
