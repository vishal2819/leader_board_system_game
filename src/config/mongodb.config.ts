import mongoose from 'mongoose';
import { logger } from './logger.config';

const mongodbUrl = process.env.MONGODB_URL || 'mongodb://localhost:27017/leaderboard';
const poolSize = parseInt(process.env.MONGODB_POOL_SIZE || '10', 10);

export const connectMongoDB = async (): Promise<void> => {
  try {
    await mongoose.connect(mongodbUrl, {
      maxPoolSize: poolSize,
      minPoolSize: 2,
      serverSelectionTimeoutMS: 5000,
      socketTimeoutMS: 45000,
      family: 4, // Use IPv4
    });

    logger.info('MongoDB connection established successfully', {
      url: mongodbUrl.replace(/\/\/.*@/, '//<credentials>@'), // Hide credentials in logs
      poolSize,
    });

    mongoose.connection.on('connected', () => {
      logger.info('Mongoose connected to MongoDB');
    });

    mongoose.connection.on('error', (err: Error) => {
      logger.error('Mongoose connection error', { error: err.message, stack: err.stack });
    });

    mongoose.connection.on('disconnected', () => {
      logger.warn('Mongoose disconnected from MongoDB');
    });

    process.on('SIGINT', async () => {
      await mongoose.connection.close();
      logger.info('Mongoose connection closed due to app termination');
      process.exit(0);
    });
  } catch (error) {
    logger.error('Failed to connect to MongoDB', { error });
    throw error;
  }
};

export const disconnectMongoDB = async (): Promise<void> => {
  try {
    await mongoose.connection.close();
    logger.info('MongoDB connection closed gracefully');
  } catch (error) {
    logger.error('Error closing MongoDB connection', { error });
    throw error;
  }
};

export const getMongoDBStatus = async (): Promise<'connected' | 'disconnected'> => {
  const state = mongoose.connection.readyState;
  // 0 = disconnected, 1 = connected, 2 = connecting, 3 = disconnecting
  return state === 1 ? 'connected' : 'disconnected';
};

export { mongoose };
