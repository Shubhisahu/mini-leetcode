"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.submissionQueue = void 0;
const bullmq_1 = require("bullmq");
const ioredis_1 = __importDefault(require("ioredis"));
// Connect to the Redis container running on localhost (from docker-compose)
const connection = new ioredis_1.default('redis://localhost:6379', {
    maxRetriesPerRequest: null,
});
// Create the submission queue
exports.submissionQueue = new bullmq_1.Queue('submissions', { connection });
console.log('[Queue] Initialized BullMQ Submission Queue on Redis');
