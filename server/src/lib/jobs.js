// Việc chạy định kỳ của Hệ thống: tự hủy đơn quá Hạn xác nhận, hết hạn Đơn nhóm
import { q } from '../db/pool.js';
import { sqlDateTime } from './clock.js';
import { CONFIRM_LEAD_MINUTES, ORDER_LEAD_MINUTES } from './rules.js';
import { transition } from './orders.js';
import { emit } from './realtime.js';

let running = null;

export function runJobs() {
  // Các yêu cầu đến đồng thời cùng chờ kết quả thay vì đọc dữ liệu chưa cập nhật.
  if (!running) running = expireOrders().finally(() => { running = null; });
  return running;
}

async function expireOrders() {
  const nowStr = sqlDateTime();
  const overdue = await q(
    `SELECT id FROM orders WHERE status='pending'
      AND TIMESTAMP(delivery_date, slot_start) <= DATE_ADD(?, INTERVAL ${CONFIRM_LEAD_MINUTES} MINUTE)`,
    [nowStr],
  );
  for (const o of overdue) {
    try {
      await transition(o.id, 'cancelled', { role: 'system' }, { reason: 'Cửa hàng không xác nhận kịp trước Hạn xác nhận' });
    } catch (e) {
      console.error('[jobs] tự hủy đơn', o.id, e.message);
    }
  }
  const groups = await q(
    `SELECT id, token FROM group_orders WHERE status IN ('open','locked') AND order_id IS NULL
      AND TIMESTAMP(delivery_date, slot_start) < DATE_ADD(?, INTERVAL ${ORDER_LEAD_MINUTES} MINUTE)`,
    [nowStr],
  );
  let expired = 0;
  for (const g of groups) {
    // Nhóm có thể vừa được đặt hoặc hủy trong lúc tác vụ đang chờ khóa.
    const result = await q(`UPDATE group_orders SET status='expired'
      WHERE id=? AND status IN ('open','locked') AND order_id IS NULL`, [g.id]);
    if (!result.affectedRows) continue;
    expired++;
    emit(`group:${g.token}`, 'group:changed', { token: g.token });
  }
  if (overdue.length || expired) console.log(`[jobs] tự hủy ${overdue.length} đơn, hết hạn ${expired} đơn nhóm`);
}

export function startJobs({ sleepWhenIdle = false, isConnected = () => false } = {}) {
  let checked = false;
  const check = async () => {
    await runJobs();
    checked = true;
  };
  const tick = () => {
    checked = false;
    if (sleepWhenIdle && !isConnected()) return;
    return check().catch((e) => console.error('[jobs]', e));
  };
  setInterval(tick, 15000).unref();
  if (!sleepWhenIdle) tick();

  // Khi không còn socket, chỉ chạy ở yêu cầu API đầu tiên trong mỗi nhịp.
  return (_req, _res, next) => {
    if (!sleepWhenIdle || checked) return next();
    check().then(() => next(), next);
  };
}
