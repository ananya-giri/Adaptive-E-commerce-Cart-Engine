require('dotenv').config();
const mongoose = require('mongoose');
const Product = require('./src/models/Product');
const Campaign = require('./src/models/Campaign');
const Cart = require('./src/models/Cart');

const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/shopping-cart';

const products = [
  { sku: 'LAP-DELL-XPS', name: 'Dell XPS 15 Laptop', category: 'Electronics', price: 1500.0, stock: 10, description: 'High-end developer laptop' },
  { sku: 'MOU-LOGI-MX', name: 'Logitech MX Master 3S', category: 'Electronics', price: 100.0, stock: 50, description: 'Ergonomic wireless mouse' },
  { sku: 'MOU-LOGI-PEB', name: 'Logitech Pebble Mouse', category: 'Electronics', price: 29.99, stock: 5, description: 'Slim portable mouse' },
  { sku: 'SHI-UNIQ-OXF', name: 'Uniqlo Oxford Cotton Shirt', category: 'Apparel', price: 39.99, stock: 100, description: 'Comfortable formal shirt' },
  { sku: 'JEA-LEVI-501', name: "Levi's 501 Original Jeans", category: 'Apparel', price: 79.99, stock: 35, description: 'Classic straight-fit jeans' },
  { sku: 'BOK-SAPIENS', name: 'Sapiens: A Brief History of Humankind', category: 'Books', price: 19.99, stock: 15, description: 'Book by Yuval Noah Harari' },
  { sku: 'BOK-ATOMIC', name: 'Atomic Habits', category: 'Books', price: 17.5, stock: 25, description: 'Book by James Clear' },
  { sku: 'COF-STAR-ROA', name: 'Starbucks Medium Roast Coffee Beans', category: 'Pantry', price: 14.99, stock: 200, description: 'Whole bean coffee bags' },
  { sku: 'MUG-CER-WHT', name: 'Classic Ceramic Mug (White)', category: 'Kitchen', price: 9.99, stock: 8, description: '12oz ceramic coffee mug' },
];

const campaigns = [
  // Value-Based Campaign Tiers (percentage discounts based on cart subtotal)
  {
    name: 'Volume Savings Tier 1 (Spend $100)',
    type: 'value_based',
    rules: { minSubtotal: 100, discountType: 'percentage', discountValue: 10 },
    priority: 1,
  },
  {
    name: 'Volume Savings Tier 2 (Spend $200)',
    type: 'value_based',
    rules: { minSubtotal: 200, discountType: 'percentage', discountValue: 15 },
    priority: 2,
  },
  {
    name: 'Volume Savings Tier 3 (Spend $500)',
    type: 'value_based',
    rules: { minSubtotal: 500, discountType: 'percentage', discountValue: 20 },
    priority: 3,
  },

  // Diversity-Based Campaign Tiers (flat rewards based on unique categories)
  {
    name: 'Category Explorer Tier 1 (3+ Categories)',
    type: 'diversity_based',
    rules: { minCategories: 3, discountType: 'flat', discountValue: 15.0 },
    priority: 1,
  },
  {
    name: 'Category Explorer Tier 2 (5+ Categories)',
    type: 'diversity_based',
    rules: { minCategories: 5, discountType: 'flat', discountValue: 40.0 },
    priority: 2,
  },
];

const seedDB = async () => {
  try {
    console.log(`Connecting to database for seeding: ${MONGODB_URI}...`);
    await mongoose.connect(MONGODB_URI, {
      useNewUrlParser: true,
      useUnifiedTopology: true,
    });
    console.log('Database connected.');

    // Clean existing data
    console.log('Cleaning existing products, campaigns, and carts...');
    await Product.deleteMany({});
    await Campaign.deleteMany({});
    await Cart.deleteMany({});

    // Seed products
    console.log(`Seeding ${products.length} products...`);
    await Product.insertMany(products);
    console.log('Products seeded successfully.');

    // Seed campaigns
    console.log(`Seeding ${campaigns.length} campaigns...`);
    await Campaign.insertMany(campaigns);
    console.log('Campaigns seeded successfully.');

    console.log('Database seeding finished successfully!');
    process.exit(0);
  } catch (err) {
    console.error('Error seeding database:', err);
    process.exit(1);
  }
};

seedDB();
