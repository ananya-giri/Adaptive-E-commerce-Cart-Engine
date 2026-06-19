const Campaign = require('../models/Campaign');

/**
 * Calculates pricing details for a given cart, applying active promotional campaigns.
 * Uses Option A stacking logic: value-based promotions are applied first,
 * followed by diversity-based promotions.
 *
 * @param {Object} cart - The cart document containing items
 * @returns {Promise<Object>} Pricing summary object
 */
const calculatePricing = async (cart) => {
  const items = cart.items || [];
  
  // 1. Calculate base subtotal
  const subtotal = items.reduce((sum, item) => {
    return sum + item.priceAtAddition * item.quantity;
  }, 0);

  // If cart is empty, return empty summary immediately
  if (subtotal === 0) {
    return {
      subtotal: 0,
      appliedDiscounts: [],
      totalDiscount: 0,
      finalTotal: 0,
    };
  }

  // 2. Fetch active campaigns from database
  const activeCampaigns = await Campaign.find({ isActive: true }).sort({ priority: -1 });

  const appliedDiscounts = [];
  let currentRunningTotal = subtotal;

  // Split campaigns by type
  const valueCampaigns = activeCampaigns.filter((c) => c.type === 'value_based');
  const diversityCampaigns = activeCampaigns.filter((c) => c.type === 'diversity_based');

  // 3. Process Value-Based Campaigns (Highest Saving Wins)
  let bestValueDiscount = 0;
  let selectedValueCampaign = null;

  for (const campaign of valueCampaigns) {
    const { minSubtotal, discountType, discountValue } = campaign.rules;
    
    // Check eligibility
    if (subtotal >= minSubtotal) {
      let discountAmount = 0;
      if (discountType === 'percentage') {
        discountAmount = (subtotal * discountValue) / 100;
      } else if (discountType === 'flat') {
        discountAmount = discountValue;
      }

      // Cap discount at the subtotal
      discountAmount = Math.min(discountAmount, subtotal);

      if (discountAmount > bestValueDiscount) {
        bestValueDiscount = discountAmount;
        selectedValueCampaign = {
          campaignId: campaign._id,
          name: campaign.name,
          type: campaign.type,
          formula: discountType === 'percentage' ? `${discountValue}% of subtotal` : `Flat $${discountValue}`,
          amount: parseFloat(discountAmount.toFixed(2)),
        };
      }
    }
  }

  if (selectedValueCampaign && bestValueDiscount > 0) {
    appliedDiscounts.push(selectedValueCampaign);
    currentRunningTotal -= bestValueDiscount;
    // Round running total to avoid floating point precision issues
    currentRunningTotal = parseFloat(currentRunningTotal.toFixed(2));
  }

  // 4. Process Diversity-Based Campaigns (Highest Saving Wins)
  // Determine number of unique categories in cart
  const uniqueCategories = new Set(items.map((item) => item.category.toLowerCase().trim()));
  const diversityCount = uniqueCategories.size;

  let bestDiversityDiscount = 0;
  let selectedDiversityCampaign = null;

  for (const campaign of diversityCampaigns) {
    const { minCategories, discountType, discountValue } = campaign.rules;

    // Check eligibility
    if (diversityCount >= minCategories) {
      let discountAmount = 0;
      if (discountType === 'percentage') {
        // Multiplied by current running total (post value discount)
        discountAmount = (currentRunningTotal * discountValue) / 100;
      } else if (discountType === 'flat') {
        discountAmount = discountValue;
      }

      // Cap discount at the current running total to prevent negative price
      discountAmount = Math.min(discountAmount, currentRunningTotal);

      if (discountAmount > bestDiversityDiscount) {
        bestDiversityDiscount = discountAmount;
        selectedDiversityCampaign = {
          campaignId: campaign._id,
          name: campaign.name,
          type: campaign.type,
          formula: discountType === 'percentage' ? `${discountValue}% of post-value-discount subtotal` : `Flat $${discountValue}`,
          amount: parseFloat(discountAmount.toFixed(2)),
        };
      }
    }
  }

  if (selectedDiversityCampaign && bestDiversityDiscount > 0) {
    appliedDiscounts.push(selectedDiversityCampaign);
    currentRunningTotal -= bestDiversityDiscount;
    currentRunningTotal = parseFloat(currentRunningTotal.toFixed(2));
  }

  // 5. Final Calculations
  const totalDiscount = parseFloat((subtotal - currentRunningTotal).toFixed(2));
  const finalTotal = parseFloat(currentRunningTotal.toFixed(2));

  return {
    subtotal: parseFloat(subtotal.toFixed(2)),
    appliedDiscounts,
    totalDiscount,
    finalTotal,
    diversityCount,
  };
};

module.exports = {
  calculatePricing,
};
