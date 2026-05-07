const Bull = require('bull');
const logger = require('../utils/logger');

let taskQueue;

const connectRedis = async () => {
  const redisConfig = {
    host: process.env.REDIS_HOST || 'localhost',
    port: parseInt(process.env.REDIS_PORT) || 6379,
    password: process.env.REDIS_PASSWORD || undefined,
    maxRetriesPerRequest: 3,
    enableReadyCheck: false,
    retryStrategy(times) {
      const delay = Math.min(times * 50, 2000);
      logger.warn(`Redis retry attempt ${times}, waiting ${delay}ms`);
      return delay;
    },
  };

  taskQueue = new Bull('task-processing', {
    redis: redisConfig,
    defaultJobOptions: {
      attempts: 3,
      backoff: { type: 'exponential', delay: 2000 },
      removeOnComplete: 100,
      removeOnFail: 200,
    },
  });

  taskQueue.on('error', err => {
    logger.error('Bull Queue error:', err);
  });

  taskQueue.on('ready', () => {
    logger.info('Redis / Bull Queue connected successfully');
  });

  // Test connection
  await taskQueue.isReady();
  return taskQueue;
};

const getQueue = () => {
  if (!taskQueue) throw new Error('Queue not initialized. Call connectRedis() first.');
  return taskQueue;
};

module.exports = connectRedis;
module.exports.getQueue = getQueue;
