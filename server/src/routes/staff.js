// Màn hình Nhân viên bếp và Shipper (luôn giới hạn trong Cửa hàng của họ)
import { Router } from 'express';
import { q, one } from '../db/pool.js';
import { requireAuth } from '../lib/auth.js';
import { ah, bad, notFound } from '../lib/http.js';
import { sqlDate, sqlDateTime } from '../lib/clock.js';
import { SLOTS, IN_KITCHEN_STATUSES } from '../lib/rules.js';
import { slotLabel } from '../lib/slots.js';
import { confirmDeadline } from '../lib/orders.js';
import { orderReportDateSql } from '../lib/order-date.js';
import { emitAll } from '../lib/realtime.js';

export const kitchen = Router();
export const shipper = Router();
kitchen.use(requireAuth('kitchen'));
shipper.use(requireAuth('shipper'));

async function ordersWithItems(where, params) {
  const orders = await q(
    `SELECT o.id, o.code, o.status, o.delivery_date, TIME_FORMAT(o.slot_start,'%H:%i') AS slot, o.slot_start, o.recipient_name, o.recipient_phone,
            o.street, w.name AS ward_name, o.note, o.total, o.created_at, o.shipper_id, o.group_order_id, o.delivered_at,
            sh.full_name AS shipper_name, o.cancel_reason, o.fail_reason
       FROM orders o JOIN wards w ON w.id=o.ward_id LEFT JOIN users sh ON sh.id=o.shipper_id
      WHERE ${where} ORDER BY o.slot_start, o.created_at`, params);
  if (!orders.length) return [];
  const items = await q('SELECT order_id, dish_name, quantity, eater_name FROM order_items WHERE order_id IN (?) ORDER BY eater_name, id', [orders.map((o) => o.id)]);
  return orders.map((o) => ({
    ...o, slot_label: slotLabel(o.slot), confirm_deadline: sqlDateTime(confirmDeadline(o)),
    items: items.filter((i) => i.order_id === o.id),
  }));
}

// ---------- Nhân viên bếp ----------
kitchen.get('/orders', ah(async (req, res) => {
  const date = /^\d{4}-\d{2}-\d{2}$/.test(req.query.date || '') ? req.query.date : sqlDate();
  res.json(await ordersWithItems('o.store_id=? AND o.delivery_date=?', [req.user.store_id, date]));
}));

// Màn "Hôm nay": Sức chứa từng khung + Danh sách cần nấu
kitchen.get('/today', ah(async (req, res) => {
  const date = /^\d{4}-\d{2}-\d{2}$/.test(req.query.date || '') ? req.query.date : sqlDate();
  const store = await one('SELECT * FROM stores WHERE id=?', [req.user.store_id]);
  const counts = await q(
    `SELECT TIME_FORMAT(slot_start,'%H:%i') AS slot, status, COUNT(*) AS n FROM orders
      WHERE store_id=? AND delivery_date=? GROUP BY slot_start, status`, [store.id, date]);
  const cook = await q(
    `SELECT TIME_FORMAT(o.slot_start,'%H:%i') AS slot, i.dish_name, SUM(i.quantity) AS qty
       FROM orders o JOIN order_items i ON i.order_id=o.id
      WHERE o.store_id=? AND o.delivery_date=? AND o.status IN (?)
      GROUP BY o.slot_start, i.dish_name ORDER BY o.slot_start, qty DESC`, [store.id, date, IN_KITCHEN_STATUSES]);
  const slots = SLOTS.map((s) => {
    const rows = counts.filter((c) => c.slot === s);
    const by = Object.fromEntries(rows.map((r) => [r.status, r.n]));
    const used = rows.filter((r) => r.status !== 'cancelled').reduce((a, r) => a + r.n, 0);
    return { slot: s, label: slotLabel(s), used, capacity: store.slot_capacity, byStatus: by,
      cook: cook.filter((c) => c.slot === s).map((c) => ({ dish: c.dish_name, qty: Number(c.qty) })) };
  });
  res.json({ date, store: { id: store.id, name: store.name, status: store.status, capacity: store.slot_capacity }, slots });
}));

kitchen.get('/menu', ah(async (req, res) => {
  res.json(await q(
    `SELECT d.id, d.name, d.price, d.emoji, d.unit, c.name AS category_name, sd.is_sold_out
       FROM store_dishes sd JOIN dishes d ON d.id=sd.dish_id JOIN categories c ON c.id=d.category_id
      WHERE sd.store_id=? AND d.is_discontinued=0 ORDER BY c.sort_order, d.id`, [req.user.store_id]));
}));

// Bật/tắt Tạm hết cho một Món của cửa hàng mình
kitchen.post('/menu/:dishId/sold-out', ah(async (req, res) => {
  const r = await q('UPDATE store_dishes SET is_sold_out=? WHERE store_id=? AND dish_id=?', [req.body.soldOut ? 1 : 0, req.user.store_id, req.params.dishId]);
  if (!r.affectedRows) throw notFound('Món không thuộc cửa hàng của bạn');
  emitAll('menu:changed', { storeId: req.user.store_id });
  res.json({ ok: true });
}));

// Đánh giá về các Món mà bếp mình đã giao
kitchen.get('/reviews', ah(async (req, res) => {
  res.json(await q(
    `SELECT r.rating, r.comment, r.updated_at, d.name AS dish_name, o.code, u.full_name
       FROM reviews r JOIN orders o ON o.id=r.order_id JOIN dishes d ON d.id=r.dish_id JOIN users u ON u.id=r.user_id
      WHERE o.store_id=? AND r.is_hidden=0 ORDER BY r.updated_at DESC LIMIT 100`, [req.user.store_id]));
}));

// ---------- Shipper ----------
shipper.get('/board', ah(async (req, res) => {
  const today = sqlDate();
  const sid = req.user.store_id;
  const waiting = await ordersWithItems("o.store_id=? AND o.status='ready' AND o.delivery_date<=?", [sid, today]);
  const mine = await ordersWithItems("o.store_id=? AND o.shipper_id=? AND o.status='delivering'", [sid, req.user.id]);
  const done = await ordersWithItems(`o.store_id=? AND o.shipper_id=? AND o.status IN ('delivered','failed')
    AND ${orderReportDateSql}=?`, [sid, req.user.id, today]);
  const cod = done.filter((o) => o.status === 'delivered').reduce((s, o) => s + o.total, 0);
  res.json({ date: today, waiting, mine, done, codTotal: cod, deliveredCount: done.filter((o) => o.status === 'delivered').length });
}));

shipper.get('/history', ah(async (req, res) => {
  const from = req.query.from || sqlDate(); const to = req.query.to || from;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to)) throw bad('Ngày không hợp lệ');
  res.json(await q(
    `SELECT ${orderReportDateSql} AS d, SUM(o.status='delivered') AS delivered, SUM(o.status='failed') AS failed,
            SUM(CASE WHEN o.status='delivered' THEN o.total ELSE 0 END) AS cod
       FROM orders o WHERE o.shipper_id=? AND o.status IN ('delivered','failed')
      GROUP BY d HAVING d BETWEEN ? AND ? ORDER BY d DESC`,
    [req.user.id, from, to]));
}));
