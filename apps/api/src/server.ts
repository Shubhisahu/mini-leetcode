import http from 'http';
import express from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import dotenv from 'dotenv';

dotenv.config();

import problemRoutes    from './routes/problems';
import submissionRoutes from './routes/submissions';
import authRoutes       from './routes/auth';
import contestRoutes    from './routes/contests';
import { initSocket }   from './ws/socket';

const app  = express();
const PORT = process.env.PORT || 8080;

const ALLOWED_ORIGINS = [
  'http://localhost:3000',
  'http://localhost:3001',
  'http://localhost:3002',
];

app.use(cors({
  origin: (origin, callback) => {
    if (!origin || ALLOWED_ORIGINS.includes(origin)) callback(null, true);
    else callback(new Error(`CORS: origin ${origin} not allowed`));
  },
  credentials: true,
}));
app.use(express.json());
app.use(cookieParser());

app.get('/health', (_req, res) => {
  res.status(200).json({ status: 'healthy', service: 'leetcode-clone-api' });
});

app.use('/api/problems',    problemRoutes);
app.use('/api/submissions', submissionRoutes);
app.use('/api/auth',        authRoutes);
app.use('/api/contests',    contestRoutes);

// ── Create HTTP server + attach Socket.io ────────────────────────────────────
// Socket.io must attach to the raw HTTP server, not to Express directly.
const httpServer = http.createServer(app);
initSocket(httpServer);

httpServer.listen(PORT, () => {
  console.log(`[API] Server is running on port ${PORT}`);
  console.log(`[API] WebSocket server ready on ws://localhost:${PORT}`);
});
