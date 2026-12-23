import mysql from 'mysql2/promise';
import 'dotenv/config';

// Trên Railway, chỉ kết nối dịch vụ MySQL được tham chiếu trong dự án.
export const onRailway = Boolean(process.env.RAILWAY_PROJECT_ID);
function railwayDatabase(value) {
  let url;
  try { url = new URL(value); }
  catch { throw new Error('Cần cấu hình MYSQL_URL của dịch vụ MySQL.'); }
  if (url.protocol !== 'mysql:' || !url.hostname || !url.username || url.pathname.length < 2) {
    throw new Error('MYSQL_URL phải có dạng mysql://user:password@host:port/database');
  }
  return {
    host: url.hostname.replace(/^\[|\]$/g, ''), port: Number(url.port || 3306),
    user: decodeURIComponent(url.username), password: decodeURIComponent(url.password),
    database: decodeURIComponent(url.pathname.slice(1)),
    // MySQL 8: chỉ lấy khóa của dịch vụ MySQL nội bộ qua mạng riêng WireGuard của Railway.
    allowPublicKeyRetrieval: url.hostname.toLowerCase() === 'mysql.railway.internal',
  };
}

export const DB_CONFIG = onRailway ? railwayDatabase(process.env.MYSQL_URL) : {
  host: process.env.DB_HOST || '127.0.0.1',
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'bepsau',
};

// dateStrings: giữ nguyên chuỗi ngày giờ local, không đổi múi giờ
export const pool = mysql.createPool({
  ...DB_CONFIG,
  charset: 'utf8mb4',
  dateStrings: true,
  connectionLimit: onRailway ? 5 : 10,
  ...(onRailway ? { maxIdle: 2, idleTimeout: 30000 } : {}),
  decimalNumbers: true,
});

export async function q(sql, params = []) {
  const [rows] = await pool.query(sql, params);
  return rows;
}

export async function one(sql, params = []) {
  const rows = await q(sql, params);
  return rows[0] || null;
}

/** Chạy fn trong một transaction; fn nhận connection. */
export async function tx(fn) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const result = await fn(conn);
    await conn.commit();
    return result;
  } catch (e) {
    await conn.rollback();
    throw e;
  } finally {
    conn.release();
  }
}
