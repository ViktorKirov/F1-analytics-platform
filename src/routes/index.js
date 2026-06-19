'use strict';

const express = require('express');
const homeRoutes = require('./homeRoutes');
const driversRoutes = require('./driversRoutes');
const standingsRoutes = require('./standingsRoutes');
const calendarRoutes = require('./calendarRoutes');
const raceRoutes = require('./raceRoutes');
const telemetryRoutes = require('./telemetryRoutes');
const compareRoutes = require('./compareRoutes');

const router = express.Router();

router.use('/', homeRoutes);
router.use('/drivers', driversRoutes);
router.use('/standings', standingsRoutes);
router.use('/calendar', calendarRoutes);
router.use('/race', raceRoutes);
router.use('/telemetry', telemetryRoutes);
router.use('/compare', compareRoutes);

module.exports = router;
