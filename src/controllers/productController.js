const Product = require('../models/Product');

// GET /api/products
exports.getProducts = async (req, res, next) => {
  try {
    const products = await Product.find({ isActive: true });
    res.status(200).json({
      success: true,
      count: products.length,
      products,
    });
  } catch (err) {
    next(err);
  }
};

// POST /api/products (Admin/Testing utility)
exports.createProduct = async (req, res, next) => {
  try {
    const product = new Product(req.body);
    await product.save();
    res.status(201).json({
      success: true,
      product,
    });
  } catch (err) {
    // Handle duplication error for unique SKU
    if (err.code === 11000) {
      return res.status(400).json({
        success: false,
        error: `A product with SKU '${req.body.sku}' already exists.`,
      });
    }
    next(err);
  }
};
