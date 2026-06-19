const rateLimit = require('express-rate-limit');

const windowMs = parseInt(process.env.RATE_LIMIT_WINDOW_MS, 10) || 900000; // default 15 minutes
const max = parseInt(process.env.RATE_LIMIT_MAX_REQ, 10) || 100; // default 100 requests

const limiter = rateLimit({
  windowMs,
  max,
  message: {
    success: false,
    error: 'Too many requests from this IP, please try again later.',
  },
  standardHeaders: true, // Return rate limit info in the `RateLimit-*` headers
  legacyHeaders: false, // Disable the `X-RateLimit-*` headers
});

module.exports = limiter;
