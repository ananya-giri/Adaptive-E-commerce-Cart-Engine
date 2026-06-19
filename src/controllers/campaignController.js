const Campaign = require('../models/Campaign');

// GET /api/campaigns
exports.getCampaigns = async (req, res, next) => {
  try {
    const campaigns = await Campaign.find({ isActive: true }).sort({ priority: -1 });
    res.status(200).json({
      success: true,
      count: campaigns.length,
      campaigns,
    });
  } catch (err) {
    next(err);
  }
};

// POST /api/campaigns (Admin/Testing utility)
exports.createCampaign = async (req, res, next) => {
  try {
    const campaign = new Campaign(req.body);
    await campaign.save();
    res.status(201).json({
      success: true,
      campaign,
    });
  } catch (err) {
    // Handle duplication error for unique Campaign Name
    if (err.code === 11000) {
      return res.status(400).json({
        success: false,
        error: `A campaign with the name '${req.body.name}' already exists.`,
      });
    }
    next(err);
  }
};
