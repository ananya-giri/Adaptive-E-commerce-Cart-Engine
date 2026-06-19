const mongoose = require('mongoose');

const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/shopping-cart';

const connectDB = async (retries = 5, delay = 5000) => {
  while (retries > 0) {
    try {
      console.log(`Connecting to MongoDB at: ${MONGODB_URI}...`);
      await mongoose.connect(MONGODB_URI);
      console.log('MongoDB connection established successfully.');
      break;
    } catch (err) {
      console.error(`MongoDB connection failed: ${err.message}`);
      retries -= 1;
      console.log(`Retries remaining: ${retries}. Waiting ${delay / 1000}s before next attempt...`);
      if (retries === 0) {
        console.error('Could not connect to MongoDB. Exiting application.');
        process.exit(1);
      }
      await new Promise((res) => setTimeout(res, delay));
    }
  }
};

// Monitor connection events
mongoose.connection.on('disconnected', () => {
  console.warn('MongoDB warning: Connection lost. Mongoose will attempt to reconnect automatically.');
});

mongoose.connection.on('error', (err) => {
  console.error(`MongoDB connection error: ${err}`);
});

module.exports = connectDB;
