const express = require('express');
const router = express.Router();
const {
  generateRevenuePrediction,
  getPredictionHistory
} = require('../controllers/predictionController');

router.post('/revenue', generateRevenuePrediction);
router.get('/history', getPredictionHistory);

module.exports = router;