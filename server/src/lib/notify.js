import { sqlDateTime } from './clock.js';
import { emit } from './realtime.js';

/** Tạo Thông báo trong web cho một Khách hàng (dùng conn của transaction nếu có) */
export async function notify(db, userId, orderId, title, body = '') {
  await db.query(
    'INSERT INTO notifications (user_id, order_id, title, body, created_at) VALUES (?,?,?,?,?)',
    [userId, orderId, title, body, sqlDateTime()],
  );
  emit(`user:${userId}`, 'notification:new', { title, body, orderId });
}
