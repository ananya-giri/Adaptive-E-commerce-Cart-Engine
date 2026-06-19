const mongoose = require('mongoose');

const cartItemSchema = new mongoose.Schema({
  productId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Product',
    required: true,
  },
  sku: {
    type: String,
    required: true,
  },
  name: {
    type: String,
    required: true,
  },
  category: {
    type: String,
    required: true,
    index: true,
  },
  quantity: {
    type: Number,
    required: true,
    min: [1, 'Quantity must be at least 1'],
  },
  priceAtAddition: {
    type: Number,
    required: true,
    min: [0, 'Price cannot be negative'],
  },
});

const cartSchema = new mongoose.Schema(
  {
    userId: {
      type: String,
      required: true,
      index: true,
    },
    status: {
      type: String,
      required: true,
      enum: ['active', 'completed', 'abandoned', 'expired'],
      default: 'active',
      index: true,
    },
    items: [cartItemSchema],
    // Time when the active cart becomes inactive/expired (lazy expiration check field)
    expiresAt: {
      type: Date,
      index: true,
    },
    // MongoDB TTL Index field: documents will be hard-deleted when this date is reached
    // We set this to 30 days in the future ONLY when a cart enters a terminal state (completed, abandoned, expired)
    ttlExpiresAt: {
      type: Date,
      index: { expireAfterSeconds: 0 },
    },
  },
  {
    timestamps: true,
  }
);

// LLD Best Practice: Ensure a user can only have ONE 'active' cart at a time.
// This partial index prevents concurrency/race condition bugs at the database constraint layer.
cartSchema.index(
  { userId: 1, status: 1 },
  { unique: true, partialFilterExpression: { status: 'active' } }
);

// Middleware to calculate/update cart expiry before saving
cartSchema.pre('save', function () {
  if (this.status === 'active') {
    const ttlSeconds = parseInt(process.env.CART_TTL_SECONDS, 10) || 86400; // default 24h
    this.expiresAt = new Date(Date.now() + ttlSeconds * 1000);
    this.ttlExpiresAt = undefined; // Do not hard-delete active carts
  } else {
    // If cart is completed, abandoned, or expired, remove expiresAt
    this.expiresAt = undefined;
    // Set hard purge date (e.g. 30 days from now) to clean up database size in production
    if (!this.ttlExpiresAt) {
      this.ttlExpiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000); // 30 days
    }
  }
});

// Instance method to check if the cart is lazily expired
cartSchema.methods.isExpired = function () {
  return this.status === 'active' && this.expiresAt && new Date() > this.expiresAt;
};

module.exports = mongoose.model('Cart', cartSchema);
