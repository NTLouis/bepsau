// Dùng cho start.bat: kiểm tra CSDL đã có dữ liệu chưa.
// Chỉ nạp dữ liệu mẫu khi CSDL chưa có bảng. Không tự reset nếu thiếu một phần lược đồ.
import 'dotenv/config';
import mysql from 'mysql2/promise';

try {
  const c = await mysql.createConnection({
    host: process.env.DB_HOST || '127.0.0.1',
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
  });
  const [[r]] = await c.query(
    `SELECT COUNT(*) AS n, SUM(table_name IN ('dishes','settings','orders','order_items','group_orders')) AS present
     FROM information_schema.tables WHERE table_schema = ?`,
    [process.env.DB_NAME || 'bepsau'],
  );
  await c.end();
  if (!r.n) process.exit(2);
  if (Number(r.present) !== 5) {
    console.error('   CSDL đã có dữ liệu nhưng thiếu bảng Bếp Sáu. Kiểm tra DB_NAME trước khi chạy lại.');
    process.exit(1);
  }
  process.exit(0);
} catch (e) {
  console.error('   ' + e.message);
  process.exit(1);
}
