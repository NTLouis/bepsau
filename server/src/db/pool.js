import mysql from 'mysql2/promise';
import 'dotenv/config';

export const DB_CONFIG = {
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
  connectionLimit: 10,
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
