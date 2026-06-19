'use strict';

const express = require('express');
const driversController = require('../controllers/driversController');

const router = express.Router();

router.get('/', driversController.showDriversPage);

router.get('/api', driversController.getDriversData);

// after /api so ":driverNumber" doesn't swallow it
router.get('/:driverNumber', driversController.showDriverDetails);

module.exports = router;
