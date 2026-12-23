// Nâng cấp bản cũ khi khởi động, không reset và không ghi lại dữ liệu đã phân loại.
import { pool } from './pool.js';

export async function upgradeSchema() {
  const db = await pool.getConnection();
  const release = "SELECT RELEASE_LOCK(CONCAT(DATABASE(), ':bepsau-v2'))";
  try {
    const [[lock]] = await db.query("SELECT GET_LOCK(CONCAT(DATABASE(), ':bepsau-v2'), 15) AS acquired");
    if (!lock.acquired) throw new Error('Một tiến trình khác đang nâng cấp dữ liệu. Hãy thử lại sau.');
    const [columns] = await db.query(
      `SELECT TABLE_NAME AS tbl, IS_NULLABLE AS nullable FROM information_schema.COLUMNS
       WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME IN ('dishes','order_items') AND COLUMN_NAME='is_main'`,
    );
    for (const table of ['dishes', 'order_items']) {
      const column = columns.find((c) => c.tbl === table);
      if (column?.nullable === 'NO') continue;
      // NULL giúp chạy tiếp an toàn nếu bị ngắt giữa chừng.
      if (!column) await db.query('ALTER TABLE ?? ADD COLUMN is_main TINYINT(1) NULL', [table]);
      if (table === 'dishes') {
        await db.query('UPDATE dishes SET is_main=(category_id IN (1,2,3)) WHERE is_main IS NULL');
      } else {
        await db.query('UPDATE order_items i JOIN dishes d ON d.id=i.dish_id SET i.is_main=d.is_main WHERE i.is_main IS NULL');
      }
      await db.query('ALTER TABLE ?? MODIFY COLUMN is_main TINYINT(1) NOT NULL DEFAULT 0', [table]);
    }
    const [unique] = await db.query(`SHOW INDEX FROM orders WHERE Key_name='uq_order_group'`);
    if (!unique.length) {
      const [duplicates] = await db.query(`SELECT group_order_id FROM orders WHERE group_order_id IS NOT NULL
        GROUP BY group_order_id HAVING COUNT(*) > 1 LIMIT 1`);
      if (!duplicates.length) await db.query('ALTER TABLE orders ADD UNIQUE INDEX uq_order_group (group_order_id)');
      else console.warn('Có Đơn nhóm cũ liên kết nhiều Đơn hàng. Giữ nguyên lịch sử, cần đối chiếu trước khi thêm chỉ mục duy nhất.');
    }
    // Sửa trạng thái nếu trước đây thao tác mở khóa ghi đè kết quả đặt.
    await db.query("UPDATE group_orders SET status='placed' WHERE order_id IS NOT NULL AND status<>'placed'");
  } finally {
    try { await db.query(release); } finally { db.release(); }
  }
}
