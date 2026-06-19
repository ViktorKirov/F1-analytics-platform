'use strict';

const express = require('express');
const raceController = require('../controllers/raceController');

const router = express.Router();

// before /:meetingKey so "session" isn't parsed as a meeting key
router.get('/:meetingKey/session/:sessionKey', raceController.getSessionResultsData);

router.get('/:meetingKey', raceController.showRacePage);

module.exports = router;
