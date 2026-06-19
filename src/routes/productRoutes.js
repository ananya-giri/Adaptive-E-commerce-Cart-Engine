const express = require('express');
const productController = require('../controllers/productController');
const validate = require('../middlewares/validation');

const router = express.Router();

// GET /api/products - Get all active products
router.get('/', productController.getProducts);

// POST /api/products - Create a new product (validates schema)
router.post('/', validate('createProduct'), productController.createProduct);

module.exports = router;
