const Cart = require('../models/Cart');
const Product = require('../models/Product');
const pricingService = require('../services/pricingService');

/**
 * Helper to fetch active cart and apply lazy expiration check.
 * If expired, it transitions the cart to 'expired' status.
 */
const getActiveCartHelper = async (userId) => {
  const cart = await Cart.findOne({ userId, status: 'active' });
  if (cart) {
    if (cart.isExpired()) {
      console.log(`Cart for user ${userId} has expired (TTL). Soft-deleting by transitioning status to 'expired'.`);
      cart.status = 'expired';
      await cart.save();
      return null;
    }
    return cart;
  }
  return null;
};

// GET /api/cart
exports.getCart = async (req, res, next) => {
  try {
    let cart = await getActiveCartHelper(req.userId);
    
    if (!cart) {
      return res.status(200).json({
        success: true,
        cart: {
          userId: req.userId,
          status: 'active',
          items: [],
          expiresAt: null,
        },
        message: 'No active cart found. Items can be added to create one.',
      });
    }

    res.status(200).json({
      success: true,
      cart,
    });
  } catch (err) {
    next(err);
  }
};

// POST /api/cart/items
exports.addItem = async (req, res, next) => {
  try {
    const { productId, quantity } = req.body;

    // 1. Fetch product and validate stock
    const product = await Product.findOne({ _id: productId, isActive: true });
    if (!product) {
      return res.status(404).json({
        success: false,
        error: 'Product not found or is currently inactive',
      });
    }

    if (product.stock < quantity) {
      return res.status(400).json({
        success: false,
        error: `Insufficient inventory stock. Requested: ${quantity}, Available: ${product.stock}`,
      });
    }

    // 2. Fetch or create active cart
    let cart = await getActiveCartHelper(req.userId);
    if (!cart) {
      cart = new Cart({
        userId: req.userId,
        status: 'active',
        items: [],
      });
    }

    // 3. Add or update item in cart
    const itemIndex = cart.items.findIndex((item) => item.productId.toString() === productId);

    if (itemIndex > -1) {
      // Item already in cart, update quantity
      const newQuantity = cart.items[itemIndex].quantity + quantity;
      
      // Re-verify stock for total combined quantity
      if (product.stock < newQuantity) {
        return res.status(400).json({
          success: false,
          error: `Cannot add items. Combined cart quantity (${newQuantity}) exceeds available stock (${product.stock}).`,
        });
      }

      cart.items[itemIndex].quantity = newQuantity;
      cart.items[itemIndex].priceAtAddition = product.price; // Update to locked current price
    } else {
      // Push new item subdocument
      cart.items.push({
        productId: product._id,
        sku: product.sku,
        name: product.name,
        category: product.category,
        quantity,
        priceAtAddition: product.price,
      });
    }

    await cart.save();

    res.status(200).json({
      success: true,
      message: 'Item successfully added to cart',
      cart,
    });
  } catch (err) {
    next(err);
  }
};

// PUT /api/cart/items/:productId
exports.updateItem = async (req, res, next) => {
  try {
    const { productId } = req.params;
    const { quantity } = req.body;

    // Fetch active cart
    const cart = await getActiveCartHelper(req.userId);
    if (!cart) {
      return res.status(404).json({
        success: false,
        error: 'No active cart found for this user',
      });
    }

    const itemIndex = cart.items.findIndex((item) => item.productId.toString() === productId);
    if (itemIndex === -1) {
      return res.status(404).json({
        success: false,
        error: 'Item not found in cart',
      });
    }

    if (quantity === 0) {
      // Remove item if quantity set to 0
      cart.items.splice(itemIndex, 1);
    } else {
      // Fetch product to verify stock
      const product = await Product.findOne({ _id: productId, isActive: true });
      if (!product) {
        return res.status(404).json({
          success: false,
          error: 'Product is no longer available',
        });
      }

      if (product.stock < quantity) {
        return res.status(400).json({
          success: false,
          error: `Insufficient inventory stock. Requested: ${quantity}, Available: ${product.stock}`,
        });
      }

      cart.items[itemIndex].quantity = quantity;
      cart.items[itemIndex].priceAtAddition = product.price; // Update locked price
    }

    await cart.save();

    res.status(200).json({
      success: true,
      message: 'Cart item successfully updated',
      cart,
    });
  } catch (err) {
    next(err);
  }
};

// DELETE /api/cart/items/:productId
exports.removeItem = async (req, res, next) => {
  try {
    const { productId } = req.params;

    const cart = await getActiveCartHelper(req.userId);
    if (!cart) {
      return res.status(404).json({
        success: false,
        error: 'No active cart found for this user',
      });
    }

    const itemIndex = cart.items.findIndex((item) => item.productId.toString() === productId);
    if (itemIndex === -1) {
      return res.status(404).json({
        success: false,
        error: 'Item not found in cart',
      });
    }

    cart.items.splice(itemIndex, 1);
    await cart.save();

    res.status(200).json({
      success: true,
      message: 'Item removed from cart successfully',
      cart,
    });
  } catch (err) {
    next(err);
  }
};

// DELETE /api/cart
exports.clearCart = async (req, res, next) => {
  try {
    const cart = await getActiveCartHelper(req.userId);
    if (!cart) {
      return res.status(404).json({
        success: false,
        error: 'No active cart found to clear',
      });
    }

    // Feature X: Soft Delete
    cart.status = 'abandoned';
    await cart.save();

    res.status(200).json({
      success: true,
      message: 'Cart cleared successfully (status transitioned to abandoned)',
    });
  } catch (err) {
    next(err);
  }
};

// GET /api/cart/checkout
exports.checkoutSummary = async (req, res, next) => {
  try {
    const cart = await getActiveCartHelper(req.userId);
    if (!cart || cart.items.length === 0) {
      return res.status(200).json({
        success: true,
        message: 'Cart is empty. Checkout summary cannot be computed.',
        summary: {
          subtotal: 0,
          appliedDiscounts: [],
          totalDiscount: 0,
          finalTotal: 0,
        },
      });
    }

    const summary = await pricingService.calculatePricing(cart);

    res.status(200).json({
      success: true,
      items: cart.items,
      summary,
    });
  } catch (err) {
    next(err);
  }
};

// POST /api/cart/checkout/confirm
exports.confirmCheckout = async (req, res, next) => {
  try {
    const cart = await getActiveCartHelper(req.userId);
    if (!cart || cart.items.length === 0) {
      return res.status(400).json({
        success: false,
        error: 'Cannot checkout. Active cart is empty or does not exist.',
      });
    }

    const items = cart.items;
    const deductedProducts = [];

    try {
      // Concurrency control: Atomic decrement with fallback
      for (const item of items) {
        // Attempt to atomically decrement stock if it is >= item.quantity
        const result = await Product.updateOne(
          { _id: item.productId, stock: { $gte: item.quantity }, isActive: true },
          { $inc: { stock: -item.quantity } }
        );

        if (result.modifiedCount === 0) {
          // Fetch current stock to report exact conflict error
          const prod = await Product.findById(item.productId);
          const availableStock = prod ? prod.stock : 0;
          throw new Error(
            `Stock conflict for product "${item.name}". Requested: ${item.quantity}, Available: ${availableStock}. Checkout aborted.`
          );
        }

        // Keep track of successful deductions in case we need to roll back
        deductedProducts.push({
          productId: item.productId,
          quantity: item.quantity,
        });
      }
    } catch (checkoutErr) {
      // Rollback logic: increment stock back for successfully deducted items
      console.warn(`Checkout failed. Initiating inventory rollback for:`, deductedProducts);
      for (const item of deductedProducts) {
        await Product.updateOne({ _id: item.productId }, { $inc: { stock: item.quantity } });
      }

      return res.status(400).json({
        success: false,
        error: checkoutErr.message,
      });
    }

    // Calculate final pricing summary
    const summary = await pricingService.calculatePricing(cart);

    // Transition cart to completed
    cart.status = 'completed';
    await cart.save();

    res.status(200).json({
      success: true,
      message: 'Checkout confirmed successfully! Order placed.',
      order: {
        userId: cart.userId,
        cartId: cart._id,
        items,
        summary,
        status: 'completed',
        timestamp: new Date(),
      },
    });
  } catch (err) {
    next(err);
  }
};
