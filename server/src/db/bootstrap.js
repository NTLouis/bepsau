import { readFileSync } from 'node:fs';
import mysql from 'mysql2/promise';
import { DB_CONFIG } from './pool.js';
import { seedDemoData } from './reset.js';

// schema.sql còn có phần xóa bảng dành riêng cho db:reset. Khi triển khai chỉ
// lấy lệnh tạo bảng và thêm khóa ngoại, thực thi từng câu trong cùng kết nối.
function creationSteps() {
  const schema = readFileSync(new URL('../../../database/schema.sql', import.meta.url), 'utf8');
  const steps = schema.replace(/^\s*--.*$/gm, '').split(';').map((s) => s.trim())
    .filter((s) => /^CREATE TABLE \w+\s*\(|^ALTER TABLE \w+ ADD FOREIGN KEY\s*\(/i.test(s));
  const names = steps.map((s) => s.match(/^CREATE TABLE (\w+)/i)?.[1]).filter(Boolean);
  if (!names.includes('settings') || !names.includes('orders')) throw new Error('Thiếu lược đồ Bếp Sáu.');
  return { steps, names };
}

/** Chỉ gọi khi đã bật khởi tạo dữ liệu mẫu trên một CSDL được cấp sẵn. */
export async function ensureDemoDatabase() {
  const { steps, names } = creationSteps();
  const db = await mysql.createConnection({ ...DB_CONFIG, charset: 'utf8mb4', multipleStatements: false });
  try {
    // Khóa theo CSDL, tránh hai tiến trình cùng tạo bảng khi phát hành lần đầu.
    const [[lock]] = await db.query("SELECT GET_LOCK(CONCAT(DATABASE(), ':bepsau-init'), 60) AS acquired");
    if (!lock.acquired) throw new Error('Chưa lấy được khóa khởi tạo Bếp Sáu.');
    const [tables] = await db.query(
      'SELECT TABLE_NAME AS name, TABLE_TYPE AS kind FROM information_schema.tables WHERE table_schema=DATABASE()',
    );
    if (tables.length) {
      if (tables.length !== names.length || tables.some((t) => t.kind !== 'BASE TABLE' || !names.includes(t.name))) {
        throw new Error('CSDL không trống và khác lược đồ Bếp Sáu. Kiểm tra cấu hình MySQL.');
      }
      const [ready] = await db.query("SELECT 1 FROM settings WHERE k='clock_offset_ms'");
      if (!ready.length) throw new Error('CSDL Bếp Sáu chưa nạp xong dữ liệu. Cần kiểm tra trước khi tiếp tục.');
      return false;
    }

    // MySQL tự commit DDL. Dữ liệu mẫu và khóa clock_offset_ms cùng nằm trong
    // một giao dịch để lần khởi động sau phát hiện được lần nạp bị gián đoạn.
    for (const step of steps) await db.query(step);
    await db.beginTransaction();
    try {
      await seedDemoData(db);
      await db.commit();
    } catch (error) {
      await db.rollback();
      throw error;
    }
    return true;
  } finally {
    // Kết thúc phiên MySQL riêng cũng trả khóa GET_LOCK khi có lỗi.
    await db.end();
  }
}
