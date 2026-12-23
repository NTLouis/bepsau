// Đồng hồ chung của hệ thống – xem docs/adr/0003-gio-demo.md.
// Mọi quy tắc theo thời gian PHẢI gọi clock.now(), không dùng new Date() trực tiếp.
import { q } from '../db/pool.js';

let offsetMs = 0;

export async function loadClock() {
  const rows = await q("SELECT v FROM settings WHERE k='clock_offset_ms'");
  offsetMs = rows.length ? Number(rows[0].v) || 0 : 0;
}

export function now() {
  return new Date(Date.now() + offsetMs);
}

export function isDemo() {
  return offsetMs !== 0;
}

export async function setOffset(ms) {
  offsetMs = Math.round(ms);
  await q("INSERT INTO settings (k, v) VALUES ('clock_offset_ms', ?) ON DUPLICATE KEY UPDATE v = VALUES(v)", [String(offsetMs)]);
}

export function getOffset() {
  return offsetMs;
}

const pad = (n) => String(n).padStart(2, '0');

/** 'YYYY-MM-DD HH:mm:ss' theo giờ local */
export function sqlDateTime(d = now()) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

export function sqlDate(d = now()) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Ghép ngày 'YYYY-MM-DD' và giờ 'HH:mm[:ss]' thành Date local */
export function combine(dateStr, timeStr) {
  const [y, m, d] = dateStr.slice(0, 10).split('-').map(Number);
  const [hh, mm] = timeStr.split(':').map(Number);
  return new Date(y, m - 1, d, hh, mm, 0, 0);
}

export function addDays(d, n) {
  const r = new Date(d);
  r.setDate(r.getDate() + n);
  return r;
}

export function clockInfo() {
  return { now: sqlDateTime(), demo: isDemo(), offsetMs };
}
