const express = require('express');
const authRoutes = require('./auth.routes');
const deviceRoutes = require('./device.routes');
const connectionRoutes = require('./connection.routes');
const sessionRoutes = require('./session.routes');
const logRoutes = require('./log.routes');
const adminRoutes = require('./admin.routes');
const healthRoutes = require('./health.routes');

const router = express.Router();

router.use('/', healthRoutes);
router.use('/auth', authRoutes);
router.use('/devices', deviceRoutes);
router.use('/connections', connectionRoutes);
router.use('/sessions', sessionRoutes);
router.use('/logs', logRoutes);
router.use('/admin', adminRoutes);

module.exports = router;
