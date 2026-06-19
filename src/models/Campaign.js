const mongoose = require('mongoose');

const campaignSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    description: {
      type: String,
      trim: true,
    },
    type: {
      type: String,
      required: true,
      enum: ['value_based', 'diversity_based'],
      index: true,
    },
    rules: {
      // For value_based campaigns
      minSubtotal: {
        type: Number,
        min: 0,
      },
      // For diversity_based campaigns
      minCategories: {
        type: Number,
        min: 0,
      },
      discountType: {
        type: String,
        required: true,
        enum: ['percentage', 'flat'],
      },
      discountValue: {
        type: Number,
        required: true,
        min: [0, 'Discount value cannot be negative'],
      },
    },
    isActive: {
      type: Boolean,
      default: true,
      index: true,
    },
    priority: {
      type: Number,
      default: 0, // Higher priority campaigns are processed first if needed
    },
  },
  {
    timestamps: true,
  }
);

// Indexing active campaigns
campaignSchema.index({ isActive: 1, type: 1 });

module.exports = mongoose.model('Campaign', campaignSchema);
