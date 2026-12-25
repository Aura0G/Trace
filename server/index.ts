import fs from 'node:fs';
import path from 'node:path';
import { createApp } from './app.js';
import { TraceStore } from './store.js';

const root = process.cwd();
const dataDir = process.env.TRACE_DATA_DIR ? path.resolve(process.env.TRACE_DATA_DIR) : path.join(root, 'data');
const filePath = process.env.TRACE_DATA_FILE ? path.resolve(process.env.TRACE_DATA_FILE) : path.join(dataDir, 'trace.json');
const staticDir = process.env.TRACE_STATIC_DIR ? path.resolve(process.env.TRACE_STATIC_DIR) : path.join(root, 'dist', 'client');
const port = Number.parseInt(process.env.PORT ?? '3000', 10) || 3000;
const host = process.env.HOST ?? '0.0.0.0';

const store = new TraceStore({ filePath });
const app = createApp({ store, staticDir: fs.existsSync(path.join(staticDir, 'index.html')) ? staticDir : null });

const server = app.listen(port, host, () => {
  console.log(`Trace listening on http://${host}:${port}`);
  console.log(`Data file: ${filePath}`);
  if (!fs.existsSync(path.join(staticDir, 'index.html'))) {
    console.warn('No built client found (dist/client). Run "npm run build" or use the Vite dev server.');
  }
});

function shutdown(signal: string): void {
  console.log(`Trace received ${signal}, shutting down.`);
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 3000).unref();
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
