const Joi = require('joi');

// Helper to validate MongoDB ObjectId
const objectIdPattern = /^[0-9a-fA-F]{24}$/;
const objectIdSchema = Joi.string().regex(objectIdPattern).message('Invalid database ID format');

const schemas = {
  // Add item to cart
  addItem: Joi.object({
    productId: objectIdSchema.required(),
    quantity: Joi.number().integer().min(1).default(1).required(),
  }),

  // Update item quantity in cart
  updateItem: Joi.object({
    quantity: Joi.number().integer().min(0).required(), // 0 means remove from cart
  }),

  // Product creation validation (for seeding/admin utility)
  createProduct: Joi.object({
    sku: Joi.string().trim().uppercase().required(),
    name: Joi.string().trim().required(),
    category: Joi.string().trim().required(),
    price: Joi.number().min(0).required(),
    stock: Joi.number().integer().min(0).required(),
    description: Joi.string().trim().allow('').optional(),
    isActive: Joi.boolean().optional(),
  }),

  // Campaign creation validation (for seeding/admin utility)
  createCampaign: Joi.object({
    name: Joi.string().trim().required(),
    type: Joi.string().valid('value_based', 'diversity_based').required(),
    rules: Joi.object({
      minSubtotal: Joi.number().min(0).when('type', {
        is: 'value_based',
        then: Joi.required(),
        otherwise: Joi.forbidden(),
      }),
      minCategories: Joi.number().integer().min(0).when('type', {
        is: 'diversity_based',
        then: Joi.required(),
        otherwise: Joi.forbidden(),
      }),
      discountType: Joi.string().valid('percentage', 'flat').required(),
      discountValue: Joi.number().min(0).required(),
    }).required(),
    isActive: Joi.boolean().optional(),
    priority: Joi.number().integer().optional(),
  }),
};

// Validation middleware factory
const validate = (schemaName) => {
  return (req, res, next) => {
    const schema = schemas[schemaName];
    if (!schema) {
      return next(new Error(`Validation schema '${schemaName}' not defined`));
    }

    const { error, value } = schema.validate(req.body, {
      abortEarly: false,
      stripUnknown: true, // strip out unexpected query/body fields for security
    });

    if (error) {
      const messages = error.details.map((detail) => detail.message);
      return res.status(400).json({
        success: false,
        error: 'Bad Request: Input validation failed',
        details: messages,
      });
    }

    // Replace request body with validated & cast values (e.g. types formatted correctly)
    req.body = value;
    next();
  };
};

module.exports = validate;
