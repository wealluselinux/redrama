import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { config } from './config.js';
import { initDatabase } from './db.js';
import apiRoutes from './routes/api.js';
import authRoutes from './routes/auth.js';
import adminRoutes from './routes/admin.js';
import downloadRoutes from './routes/download.js';

export function createApp() {
  const app = express();

  app.set('trust proxy', 1);
  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginEmbedderPolicy: false,
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    })
  );
  app.use(cors());
  app.use(express.json({ limit: '5mb' }));
  app.use(express.urlencoded({ extended: true }));

  // API Routes (auth & download mounted before protected /api media routes)
  app.use('/api/auth', authRoutes);
  app.use('/api/admin', adminRoutes);
  app.use('/api', downloadRoutes);
  app.use('/api', apiRoutes);

  // Static Frontend (prefer server/public in production after build, fallback to /web)
  const staticRoot =
    config.nodeEnv === 'production' &&
    fs.existsSync(path.join(config.publicDir, 'index.html'))
      ? config.publicDir
      : config.webDir;

  app.use(express.static(staticRoot, { extensions: ['html'] }));

  // Clean page routes
  const pages = [
    ['/', 'index.html'],
    ['/login', 'login.html'],
    ['/register', 'login.html'],
    ['/watch', 'watch.html'],
    ['/series', 'series.html'],
    ['/series/:slug', 'series.html'],
    ['/download', 'download.html'],
    ['/admin', 'admin.html'],
  ];

  for (const [routePath, fileName] of pages) {
    app.get(routePath, (_req, res) => {
      res.sendFile(path.join(staticRoot, fileName));
    });
  }

  // API 404 handler
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found' });
  });

  // Fallback for unknown frontend routes
  app.use((_req, res) => {
    res.status(404).sendFile(path.join(staticRoot, 'index.html'));
  });

  // Error handler
  app.use((err, _req, res, _next) => {
    console.error('[server] Error:', err);
    const status = err.status || 500;
    res.status(status).json({
      error: err.message || 'Internal server error',
    });
  });

  return app;
}

async function start() {
  await initDatabase();
  const app = createApp();
  app.listen(config.port, '0.0.0.0', () => {
    console.log(
      `[${config.appName}] Server running on http://localhost:${config.port} (${config.nodeEnv})`
    );
  });
}

start().catch((err) => {
  console.error('[server] Fatal boot error:', err);
  process.exit(1);
});
