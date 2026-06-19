// Load Environment Variables
require('dotenv').config();

const app = require('./app');
const connectDB = require('./config/db');

const PORT = process.env.PORT || 3000;

// Start Server
const startServer = async () => {
  // Establish database connection
  await connectDB();

  const server = app.listen(PORT, () => {
    console.log(`============================================`);
    console.log(` Shopping Cart Engine Running Locally`);
    console.log(` Port: ${PORT}`);
    console.log(` Environment: ${process.env.NODE_ENV || 'development'}`);
    console.log(`============================================`);
  });

  // Handle system signals for graceful shutdown
  const gracefulShutdown = () => {
    console.log('Received shutdown signal. Closing HTTP server...');
    server.close(() => {
      console.log('HTTP server closed.');
      const mongoose = require('mongoose');
      mongoose.connection.close(false, () => {
        console.log('MongoDB connection closed. Process exit complete.');
        process.exit(0);
      });
    });
  };

  process.on('SIGTERM', gracefulShutdown);
  process.on('SIGINT', gracefulShutdown);
};

// Handle process-level exceptions to avoid silent crashes
process.on('unhandledRejection', (err) => {
  console.error(`[Unhandled Rejection] Critical error: ${err.message}`);
  console.error(err.stack);
  // Optional: Graceful restart or shutdown
});

process.on('uncaughtException', (err) => {
  console.error(`[Uncaught Exception] Critical error: ${err.message}`);
  console.error(err.stack);
  process.exit(1);
});

startServer();
