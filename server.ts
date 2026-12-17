import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { createApp } from './server/app.ts';
import { openDatabase } from './server/config/db.ts';
import { loadConfig } from './server/config/env.ts';

async function main() {
  const config = loadConfig();
  fs.mkdirSync(config.uploadDir, { recursive: true });
  const db = openDatabase(config.dbPath);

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
