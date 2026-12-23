// npm test chạy các ca máy chủ. npm run test:all kiểm tra thêm bản build và giao diện.
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { createRequire } from 'node:module';
import { createServer } from 'node:net';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const server = join(root, 'server');
const require = createRequire(join(server, 'package.json'));
const mysql = require('mysql2/promise');
require('dotenv').config({ path: join(server, '.env') });

const apiOnly = process.argv.includes('--api-only');
const host = '127.0.0.1';
const database = 'bepsau_test_' + randomBytes(10).toString('hex');
const env = { ...process.env, DB_NAME: database, API_HOST: host };
const children = new Map();
let interrupted = false;

function stopChildren() {
  for (const child of children.keys()) child.kill();
}

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    interrupted = true;
    stopChildren();
  });
}

function launch(command, args, cwd = server) {
  if (interrupted) throw new Error('Đã dừng kiểm thử');
  const child = spawn(command, args, { env, cwd, stdio: 'inherit', windowsHide: true });
  const finished = new Promise((resolve) => {
    let error;
    child.on('error', (err) => { error = err; });
    child.once('close', (code, signal) => {
      children.delete(child);
      resolve({ code, signal, error });
    });
  });
  children.set(child, finished);
  return { child, finished };
}

async function run(command, args, cwd) {
  const { code, signal, error } = await launch(command, args, cwd).finished;
  if (error) throw error;
  if (code !== 0) throw new Error(`${args.join(' ')} thất bại (${signal || code})`);
}

async function startServer() {
  const probe = createServer();
  probe.listen(0, host);
  await once(probe, 'listening');
  env.API_PORT = String(probe.address().port);
  env.WEB_URL = `http://${host}:${env.API_PORT}`;
  env.API_URL = env.WEB_URL + '/api';
  await new Promise((resolve) => probe.close(resolve));

  const { child } = launch(process.execPath, ['src/index.js']);
  const deadline = Date.now() + 20000;
  while (Date.now() < deadline && children.has(child) && !interrupted) {
    const response = await fetch(env.API_URL + '/config', { signal: AbortSignal.timeout(1000) }).catch(() => null);
    if (response?.ok) {
      const config = await response.json();
      if (config.testMode !== true) throw new Error('Cổng này không phục vụ CSDL kiểm thử');
      return;
    }
    await sleep(100);
  }
  throw new Error('Không khởi động được máy chủ kiểm thử');
}

async function main() {
  const dbHost = env.DB_HOST || host;
  if (![host, 'localhost'].includes(dbHost)) throw new Error('Chỉ chạy kiểm thử với MySQL cục bộ');
  const admin = await mysql.createConnection({
    host: dbHost, port: Number(env.DB_PORT || 3306), user: env.DB_USER || 'root', password: env.DB_PASSWORD || '',
  });
  let created = false;
  try {
    // Không dùng IF NOT EXISTS. Trùng tên thì dừng trước khi nạp hoặc xóa dữ liệu.
    await admin.query('CREATE DATABASE ?? CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci', [database]);
    created = true;
    console.log(`Đang kiểm thử trên CSDL tạm ${database}`);
    await run(process.execPath, ['src/db/reset.js']);
    if (!apiOnly) await run(process.execPath, ['node_modules/vite/bin/vite.js', 'build'], join(root, 'client'));
    await startServer();

    // Chạy lần lượt vì các ca nghiệp vụ có thể thay đổi Giờ demo.
    for (const file of ['nghiep-vu.test.mjs', 'groups.test.mjs', 'stats.test.mjs']) {
      await run(process.execPath, ['--test', join('test', file)]);
    }
    if (!apiOnly) {
      await run('python', ['-X', 'utf8', join('tests', 'customer_ui.py')], root);
    }
    if (interrupted) throw new Error('Đã dừng kiểm thử');
  } finally {
    stopChildren();
    await Promise.all(children.values());
    try {
      if (created) {
        await admin.query('DROP DATABASE ??', [database]);
        console.log(`Đã dọn CSDL tạm ${database}`);
      }
    } finally {
      await admin.end();
    }
  }
}

main().catch((err) => {
  console.error('Kiểm thử thất bại:', err.message);
  process.exitCode = 1;
});
