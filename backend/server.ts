import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { createApp } from './app.ts';
import { connectMongoDatabase, type AppDatabase } from './config/db.ts';
import { loadConfig } from './config/env.ts';

async function main() {
  const config = loadConfig();
  fs.mkdirSync(config.uploadDir, { recursive: true });

  let db: AppDatabase | null = null;
  if (config.mongoUri) {
    db = await connectMongoDatabase(config);
    console.log(
      JSON.stringify({
        level: 'info',
        message: 'Connected to MongoDB',
        dbName: config.mongoDbName,
      }),
    );
  } else {
    console.warn(
      JSON.stringify({
        level: 'warn',
        message: 'MONGODB_URI is not set. Set MONGODB_URI to connect to real MongoDB.',
      }),
    );
  }

  const app = createApp({ db, config });

  if (config.nodeEnv !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(config.port, '0.0.0.0', () => {
    console.log(
      JSON.stringify({
        level: 'info',
        message: 'Deposit Proof server listening',
        port: config.port,
        mode: config.nodeEnv,
      }),
    );
  });
}

main().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
