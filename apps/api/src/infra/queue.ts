import { Queue } from 'bullmq';
import IORedis from 'ioredis';

// Connect to the Redis container running on localhost (from docker-compose)
const connection = new IORedis('redis://localhost:6379', {
  maxRetriesPerRequest: null,
});

// Create the submission queue
export const submissionQueue = new Queue('submissions', { connection });

console.log('[Queue] Initialized BullMQ Submission Queue on Redis');
