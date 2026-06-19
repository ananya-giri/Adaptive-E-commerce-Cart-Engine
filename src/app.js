const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');

const cartRoutes = require('./routes/cartRoutes');
const productRoutes = require('./routes/productRoutes');
const campaignRoutes = require('./routes/campaignRoutes');
const errorHandler = require('./middlewares/errorHandler');

const app = express();

// Standard Security & Logging Middlewares
app.use(helmet());
app.use(cors());
app.use(express.json());

// Log HTTP requests in development or test modes
if (process.env.NODE_ENV !== 'test') {
  app.use(morgan('dev'));
}

// Health Check Route
app.get('/health', (req, res) => {
  res.status(200).json({
    success: true,
    status: 'UP',
    timestamp: new Date(),
    uptime: process.uptime(),
  });
});

// Mount Endpoint Routes
app.use('/api/cart', cartRoutes);
app.use('/api/products', productRoutes);
app.use('/api/campaigns', campaignRoutes);

// Catch-all 404 Route for unmatched paths
app.use((req, res, next) => {
  res.status(404).json({
    success: false,
    error: `Resource not found: ${req.method} ${req.originalUrl}`,
  });
});

// Global Error Handler Middleware
app.use(errorHandler);

module.exports = app;
