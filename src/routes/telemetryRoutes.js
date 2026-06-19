'use strict';

const express = require('express');
const telemetryController = require('../controllers/telemetryController');

const router = express.Router();

router.get('/', telemetryController.showPage);

router.get('/api/drivers', telemetryController.getDrivers);

router.get('/api/telemetry', telemetryController.getTelemetry);

module.exports = router;
