import 'dotenv/config';
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import { pool, onRailway } from './db/pool.js';
import { upgradeSchema } from './db/upgrade.js';
import { loadClock } from './lib/clock.js';
import { optionalAuth } from './lib/auth.js';
import { initRealtime } from './lib/realtime.js';
import { startJobs } from './lib/jobs.js';
import authRoutes from './routes/auth.js';
import catalogRoutes from './routes/catalog.js';
import orderRoutes from './routes/orders.js';
import groupRoutes from './routes/groups.js';
import notificationRoutes from './routes/notifications.js';
import adminRoutes from './routes/admin.js';
import { kitchen, shipper } from './routes/staff.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
app.use(cors());
app.use(express.json({ limit: '3mb' }));
app.get('/health', (_req, res) => res.json({ ok: true }));
let checkDeadlines;
app.use('/api', (req, res, next) => checkDeadlines(req, res, next));
app.use('/api', optionalAuth);

app.use('/api/auth', authRoutes);
app.use('/api', catalogRoutes);
app.use('/api/orders', orderRoutes);
app.use('/api/groups', groupRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/kitchen', kitchen);
app.use('/api/shipper', shipper);
app.use('/api/admin', adminRoutes);
app.use('/api', (_req, res) => res.status(404).json({ error: 'Không tìm thấy API' }));

// Bản build giao diện (npm run build) được phục vụ cùng cổng
const dist = path.resolve(__dirname, '../../client/dist');
if (fs.existsSync(dist)) {
  app.use(express.static(dist));
  app.get('*', (_req, res) => res.sendFile(path.join(dist, 'index.html')));
}

// eslint-disable-next-line no-unused-vars
app.use((err, _req, res, _next) => {
  const status = err.status || (err.type === 'entity.parse.failed' ? 400 : 500);
  if (status >= 500) console.error(err);
  res.status(status).json({ error: status >= 500 ? 'Lỗi máy chủ, vui lòng thử lại' : err.message });
});

const PORT = Number((onRailway ? process.env.PORT : process.env.API_PORT) || 4000);

async function prepareRailway() {
  // MySQL có thể khởi động sau ứng dụng hoặc đang thức dậy từ chế độ ngủ.
  for (let attempt = 0; ; attempt++) {
    try { await pool.query('SELECT 1'); break; }
    catch (e) {
      if (attempt >= 10 || !['ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT', 'ENOTFOUND', 'EAI_AGAIN', 'PROTOCOL_CONNECTION_LOST'].includes(e.code)) throw e;
      await sleep(3000);
    }
  }
  const { ensureDemoDatabase } = await import('./db/bootstrap.js');
  await ensureDemoDatabase();
}

async function start() {
  if (onRailway) await prepareRailway();
  try {
    await pool.query('SELECT 1 FROM settings LIMIT 1');
  } catch (e) {
    console.error('✘ Không kết nối được cơ sở dữ liệu:', e.message);
    console.error('  → Kiểm tra MySQL và cấu hình server/.env. Dùng start.bat để thiết lập lần đầu trên Windows.');
    process.exit(1);
  }
  await upgradeSchema();
  await loadClock();
  const server = http.createServer(app);
  const io = initRealtime(server);
  checkDeadlines = startJobs({ sleepWhenIdle: onRailway, isConnected: () => io.engine.clientsCount > 0 });
  const host = process.env.API_HOST || (onRailway ? '0.0.0.0' : '127.0.0.1');
  server.listen(PORT, host, () => console.log(`✔ Máy chủ Bếp Sáu chạy tại http://${host}:${PORT}`));
}
start().catch((e) => {
  console.error('Không thể khởi động Bếp Sáu:', e.code || e.message);
  process.exit(1);
});
