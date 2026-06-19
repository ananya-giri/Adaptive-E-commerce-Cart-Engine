const request = require('supertest');
const mongoose = require('mongoose');
const app = require('../src/app');
const Product = require('../src/models/Product');
const Campaign = require('../src/models/Campaign');
const Cart = require('../src/models/Cart');

const TEST_MONGO_URI = 'mongodb://127.0.0.1:27017/shopping-cart-test';

let testProducts = [];
let testCampaigns = [];

beforeAll(async () => {
  // Connect to the test database
  if (mongoose.connection.readyState === 0) {
    await mongoose.connect(TEST_MONGO_URI);
  }
});

afterAll(async () => {
  // Close database connection
  if (mongoose.connection.db) {
    await mongoose.connection.db.dropDatabase();
  }
  await mongoose.connection.close();
});

beforeEach(async () => {
  // Clear collections and re-seed clean test data before each test
  await Product.deleteMany({});
  await Campaign.deleteMany({});
  await Cart.deleteMany({});

  // Seed test products
  testProducts = await Product.insertMany([
    { sku: 'TEST-LAP', name: 'Test Laptop', category: 'Electronics', price: 1000.0, stock: 5 },
    { sku: 'TEST-MOU', name: 'Test Mouse', category: 'Electronics', price: 50.0, stock: 10 },
    { sku: 'TEST-SHI', name: 'Test Shirt', category: 'Apparel', price: 30.0, stock: 50 },
    { sku: 'TEST-BOK', name: 'Test Book', category: 'Books', price: 20.0, stock: 15 },
    { sku: 'TEST-MUG', name: 'Test Mug', category: 'Kitchen', price: 10.0, stock: 2 },
  ]);

  // Seed test campaigns
  testCampaigns = await Campaign.insertMany([
    {
      name: 'Test Value Save (10% off $100)',
      type: 'value_based',
      rules: { minSubtotal: 100, discountType: 'percentage', discountValue: 10 },
      priority: 1,
    },
    {
      name: 'Test Value Save (15% off $200)',
      type: 'value_based',
      rules: { minSubtotal: 200, discountType: 'percentage', discountValue: 15 },
      priority: 2,
    },
    {
      name: 'Test Diversity Save (3+ Categories gets $15)',
      type: 'diversity_based',
      rules: { minCategories: 3, discountType: 'flat', discountValue: 15.0 },
      priority: 1,
    },
  ]);
});

describe('Shopping Cart Engine Integration Tests', () => {
  
  // 1. Multi-Tenant Session & Schema Isolation
  describe('Multi-Tenant Session Isolation', () => {
    it('should return a clean empty cart for a new user session', async () => {
      const res = await request(app)
        .get('/api/cart')
        .set('x-user-id', 'user_abc');
      
      expect(res.statusCode).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.cart).toBeDefined();
      expect(res.body.cart.items).toEqual([]);
      expect(res.body.cart.status).toBe('active');
    });

    it('should isolate carts between different users', async () => {
      const laptop = testProducts[0];

      // Add item to User A's cart
      await request(app)
        .post('/api/cart/items')
        .set('x-user-id', 'user_a')
        .send({ productId: laptop._id, quantity: 1 });

      // Verify User A has 1 laptop in cart
      const resA = await request(app)
        .get('/api/cart')
        .set('x-user-id', 'user_a');
      expect(resA.body.cart.items.length).toBe(1);
      expect(resA.body.cart.items[0].sku).toBe('TEST-LAP');

      // Verify User B's cart is still empty/isolated
      const resB = await request(app)
        .get('/api/cart')
        .set('x-user-id', 'user_b');
      expect(resB.body.cart).toBeDefined();
      expect(resB.body.cart.items).toEqual([]); // Isolated
    });

    it('should reject requests with missing x-user-id header', async () => {
      const res = await request(app).get('/api/cart');
      expect(res.statusCode).toBe(401);
      expect(res.body.success).toBe(false);
      expect(res.body.error).toContain('Missing or empty x-user-id header');
    });
  });

  // 2. Input Validation
  describe('Input Validation & Security', () => {
    it('should return 400 when adding items with invalid quantity format', async () => {
      const laptop = testProducts[0];
      const res = await request(app)
        .post('/api/cart/items')
        .set('x-user-id', 'user_a')
        .send({ productId: laptop._id, quantity: -5 }); // negative

      expect(res.statusCode).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.details).toBeDefined();
    });

    it('should return 400 when adding items with invalid productId structure', async () => {
      const res = await request(app)
        .post('/api/cart/items')
        .set('x-user-id', 'user_a')
        .send({ productId: 'invalid-id-format', quantity: 1 });

      expect(res.statusCode).toBe(400);
      expect(res.body.success).toBe(false);
    });
  });

  // 3. Item Ingestion & Inventory Check
  describe('Item Ingestion & Inventory Check', () => {
    it('should successfully add an item to the cart', async () => {
      const shirt = testProducts[2];
      const res = await request(app)
        .post('/api/cart/items')
        .set('x-user-id', 'user_a')
        .send({ productId: shirt._id, quantity: 2 });

      expect(res.statusCode).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.cart.items.length).toBe(1);
      expect(res.body.cart.items[0].quantity).toBe(2);
    });

    it('should block adding quantity that exceeds product stock limits', async () => {
      const mug = testProducts[4]; // Mug stock is 2
      const res = await request(app)
        .post('/api/cart/items')
        .set('x-user-id', 'user_a')
        .send({ productId: mug._id, quantity: 3 }); // Exceeds stock

      expect(res.statusCode).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.error).toContain('Insufficient inventory stock');
    });

    it('should allow modifying quantities in-cart within stock limits', async () => {
      const shirt = testProducts[2];
      // Add first
      await request(app)
        .post('/api/cart/items')
        .set('x-user-id', 'user_a')
        .send({ productId: shirt._id, quantity: 10 });

      // Update quantity to 20
      const res = await request(app)
        .put(`/api/cart/items/${shirt._id}`)
        .set('x-user-id', 'user_a')
        .send({ quantity: 20 });

      expect(res.statusCode).toBe(200);
      expect(res.body.cart.items[0].quantity).toBe(20);
    });
  });

  // 4. Dynamic Campaign Pricing Checkout
  describe('Dynamic Campaign Pricing Checkout Engine', () => {
    it('should apply tiered value discounts based on subtotal thresholds', async () => {
      const laptop = testProducts[0]; // Price: $1000
      
      // Add laptop ($1000) -> qualifies for 15% off ($200+ tier)
      await request(app)
        .post('/api/cart/items')
        .set('x-user-id', 'user_a')
        .send({ productId: laptop._id, quantity: 1 });

      const res = await request(app)
        .get('/api/cart/checkout')
        .set('x-user-id', 'user_a');

      expect(res.statusCode).toBe(200);
      expect(res.body.summary.subtotal).toBe(1000.0);
      // Selected best value-based tier: 15% off $1000 = $150
      expect(res.body.summary.appliedDiscounts.length).toBe(1);
      expect(res.body.summary.appliedDiscounts[0].name).toContain('Test Value Save (15% off $200)');
      expect(res.body.summary.totalDiscount).toBe(150.0);
      expect(res.body.summary.finalTotal).toBe(850.0);
    });

    it('should apply stacked discounts for value-based and diversity-based criteria', async () => {
      const mouse = testProducts[1];  // Price: 50 (Electronics)
      const shirt = testProducts[2];  // Price: 30 (Apparel)
      const book = testProducts[3];   // Price: 20 (Books)
      
      // Subtotal = 50 + 30 + 20 = 100
      // 3 unique categories (Electronics, Apparel, Books)
      // Stacking logic (Option A):
      // 1. Base Subtotal: 100.00
      // 2. Value-based: 10% off $100 = $10. New Subtotal: 90.00
      // 3. Diversity-based: 3+ categories gets Flat $15 off. Final Total: 75.00
      // Total discount = $25.00

      await request(app)
        .post('/api/cart/items')
        .set('x-user-id', 'user_a')
        .send({ productId: mouse._id, quantity: 1 });

      await request(app)
        .post('/api/cart/items')
        .set('x-user-id', 'user_a')
        .send({ productId: shirt._id, quantity: 1 });

      await request(app)
        .post('/api/cart/items')
        .set('x-user-id', 'user_a')
        .send({ productId: book._id, quantity: 1 });

      const res = await request(app)
        .get('/api/cart/checkout')
        .set('x-user-id', 'user_a');

      expect(res.statusCode).toBe(200);
      expect(res.body.summary.subtotal).toBe(100.0);
      expect(res.body.summary.appliedDiscounts.length).toBe(2);
      expect(res.body.summary.totalDiscount).toBe(25.0);
      expect(res.body.summary.finalTotal).toBe(75.0);
    });

    it('should cap flat discounts at current running total to prevent negative price', async () => {
      const book = testProducts[3];   // Price: 20 (Books)
      const shirt = testProducts[2];  // Price: 30 (Apparel)
      const mug = testProducts[4];    // Price: 10 (Kitchen)
      
      // Subtotal = 60. Categories = 3 (Books, Apparel, Kitchen).
      // Value-based: None (subtotal is less than 100).
      // Diversity-based: flat $15.00 off.
      // But let's mock another campaign that is extremely high:
      const superCampaign = await Campaign.create({
        name: 'Huge flat discount',
        type: 'diversity_based',
        rules: { minCategories: 3, discountType: 'flat', discountValue: 100.0 }, // Exceeds subtotal
        priority: 10,
      });

      await request(app)
        .post('/api/cart/items')
        .set('x-user-id', 'user_a')
        .send({ productId: book._id, quantity: 1 });

      await request(app)
        .post('/api/cart/items')
        .set('x-user-id', 'user_a')
        .send({ productId: shirt._id, quantity: 1 });

      await request(app)
        .post('/api/cart/items')
        .set('x-user-id', 'user_a')
        .send({ productId: mug._id, quantity: 1 });

      const res = await request(app)
        .get('/api/cart/checkout')
        .set('x-user-id', 'user_a');

      expect(res.statusCode).toBe(200);
      expect(res.body.summary.subtotal).toBe(60.0);
      // Flat discount of $100 is capped at running subtotal of $60
      expect(res.body.summary.totalDiscount).toBe(60.0);
      expect(res.body.summary.finalTotal).toBe(0.0);

      // Clean up super campaign
      await Campaign.deleteOne({ _id: superCampaign._id });
    });
  });

  // 5. Checkout Confirm & Concurrency Stock Rollback
  describe('Checkout Confirmation & Rollback', () => {
    it('should finalize order, deduct stock, and transition status to completed', async () => {
      const laptop = testProducts[0]; // Stock: 5

      await request(app)
        .post('/api/cart/items')
        .set('x-user-id', 'user_a')
        .send({ productId: laptop._id, quantity: 2 });

      const res = await request(app)
        .post('/api/cart/checkout/confirm')
        .set('x-user-id', 'user_a');

      expect(res.statusCode).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.order.status).toBe('completed');

      // Verify product stock in DB was reduced to 3
      const updatedProduct = await Product.findById(laptop._id);
      expect(updatedProduct.stock).toBe(3);

      // Verify cart status in DB is completed
      const cart = await Cart.findById(res.body.order.cartId);
      expect(cart.status).toBe('completed');
    });

    it('should rollback stock deductions if a concurrent stock conflict occurs', async () => {
      const laptop = testProducts[0]; // Stock: 5
      const mug = testProducts[4];    // Stock: 2

      // User A adds 2 laptops and 2 mugs
      await request(app)
        .post('/api/cart/items')
        .set('x-user-id', 'user_a')
        .send({ productId: laptop._id, quantity: 2 });

      await request(app)
        .post('/api/cart/items')
        .set('x-user-id', 'user_a')
        .send({ productId: mug._id, quantity: 2 });

      // Before User A checks out, simulate another transaction depleting mug stock to 0
      await Product.updateOne({ _id: mug._id }, { $set: { stock: 0 } });

      // User A attempts checkout. This will trigger a stock conflict on Mug.
      // Expected behavior: checkout fails, and the 2 laptops already deducted are rolled back!
      const res = await request(app)
        .post('/api/cart/checkout/confirm')
        .set('x-user-id', 'user_a');

      expect(res.statusCode).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.error).toContain('Stock conflict for product');

      // Verify Laptop stock remains 5 (successfully rolled back!)
      const dbLaptop = await Product.findById(laptop._id);
      expect(dbLaptop.stock).toBe(5);

      // Verify Cart remains active
      const dbCart = await Cart.findOne({ userId: 'user_a', status: 'active' });
      expect(dbCart).toBeTruthy();
      expect(dbCart.status).toBe('active');
    });
  });

  // 6. Feature X: Cart Lazy Expiration (TTL)
  describe('Feature X: Cart Lazy Expiration (TTL)', () => {
    it('should transition cart status to expired and return empty when TTL is exceeded', async () => {
      const laptop = testProducts[0];

      // Add item
      await request(app)
        .post('/api/cart/items')
        .set('x-user-id', 'user_a')
        .send({ productId: laptop._id, quantity: 1 });

      // Manually set cart's expiresAt to 10 seconds in the past in the DB
      await Cart.updateOne(
        { userId: 'user_a', status: 'active' },
        { $set: { expiresAt: new Date(Date.now() - 10000) } }
      );

      // Query the cart: this should trigger the lazy check, transitioning it to expired
      const res = await request(app)
        .get('/api/cart')
        .set('x-user-id', 'user_a');

      expect(res.statusCode).toBe(200);
      expect(res.body.cart).toBeDefined();
      expect(res.body.cart.items).toEqual([]); // Returns empty
      expect(res.body.message).toContain('No active cart found');

      // Verify database state: cart is now marked as 'expired'
      const expiredCart = await Cart.findOne({ userId: 'user_a', status: 'expired' });
      expect(expiredCart).toBeTruthy();
      expect(expiredCart.status).toBe('expired');
      expect(expiredCart.ttlExpiresAt).toBeDefined(); // Hard-purge scheduled
    });
  });
});
