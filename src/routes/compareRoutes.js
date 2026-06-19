'use strict';

const express = require('express');
const compareController = require('../controllers/compareController');

const router = express.Router();

router.get('/', compareController.showPage);
router.get('/api/season', compareController.getSeasonData);
router.get('/api/race', compareController.getRaceData);

module.exports = router;
