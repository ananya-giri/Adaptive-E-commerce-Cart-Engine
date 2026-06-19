const express = require('express');
const campaignController = require('../controllers/campaignController');
const validate = require('../middlewares/validation');

const router = express.Router();

// GET /api/campaigns - Get all active promotional campaigns
router.get('/', campaignController.getCampaigns);

// POST /api/campaigns - Create a new campaign (validates nested criteria)
router.post('/', validate('createCampaign'), campaignController.createCampaign);

module.exports = router;
