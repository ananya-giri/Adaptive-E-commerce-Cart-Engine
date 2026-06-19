const express = require('express');
const cartController = require('../controllers/cartController');
const auth = require('../middlewares/auth');
const validate = require('../middlewares/validation');
const rateLimiter = require('../middlewares/rateLimiter');

const router = express.Router();

// Enforce session/tenant isolation across all cart routes
router.use(auth);

// GET /api/cart - Get current active cart
router.get('/', cartController.getCart);

// POST /api/cart/items - Add item to cart
router.post('/items', validate('addItem'), cartController.addItem);

// PUT /api/cart/items/:productId - Update item quantity in cart
router.put('/items/:productId', validate('updateItem'), cartController.updateItem);

// DELETE /api/cart/items/:productId - Remove item from cart
router.delete('/items/:productId', cartController.removeItem);

// DELETE /api/cart - Clear cart (status -> abandoned)
router.delete('/', cartController.clearCart);

// GET /api/cart/checkout - Calculate subtotal and active discounts
router.get('/checkout', cartController.checkoutSummary);

// POST /api/cart/checkout/confirm - Atomic checkout confirmation with stock update (rate-limited)
router.post('/checkout/confirm', rateLimiter, cartController.confirmCheckout);

module.exports = router;
