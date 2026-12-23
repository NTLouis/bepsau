// Đơn hàng phía Khách hàng + chuyển trạng thái chung cho mọi vai trò
import { Router } from 'express';
import { q, one, pool } from '../db/pool.js';
import { requireAuth } from '../lib/auth.js';
import { ah, bad, forbidden, notFound, str, phone } from '../lib/http.js';
import { placeOrder, transition, orderDetail, allowedTransitions, priceItems, confirmDeadline } from '../lib/orders.js';
import { checkVoucher, computeTotals } from '../lib/pricing.js';
import { now, sqlDateTime } from '../lib/clock.js';
import { REVIEW_DAYS, MIN_SUBTOTAL } from '../lib/rules.js';

const r = Router();

function readDelivery(body) {
  return {
    storeId: Number(body.storeId),
    deliveryDate: String(body.deliveryDate || ''),
    slotStart: String(body.slotStart || ''),
    recipientName: str(body.recipientName, 'tên người nhận', { min: 2, max: 100 }),
    recipientPhone: phone(body.recipientPhone, 'số điện thoại người nhận'),
    street: str(body.street, 'địa chỉ (số nhà, tòa nhà, đường)', { min: 5 }),
    wardId: Number(body.wardId),
    note: str(body.note, 'ghi chú', { max: 300, optional: true }),
    voucherCode: (body.voucherCode || '').trim(),
    expectedTotal: body.expectedTotal,
    items: body.items,
  };
}

// Tính thử tiền (giỏ hàng + mã) trước khi đặt
r.post('/quote', requireAuth('customer'), ah(async (req, res) => {
  const store = await one('SELECT * FROM stores WHERE id=?', [req.body.storeId]);
  if (!store) throw notFound('Không tìm thấy cửa hàng');
  const { lines, subtotal } = await priceItems(pool, store.id, req.body.items);
  let voucher = null; let voucherError = null;
  if (req.body.voucherCode) {
    try { voucher = await checkVoucher(pool, req.body.voucherCode, req.user.id, subtotal); } catch (e) { voucherError = e.message; }
  }
  res.json({ lines, ...computeTotals(subtotal, store, voucher), voucher: voucher && { code: voucher.code, description: voucher.description },
    voucherError, belowMinimum: subtotal < MIN_SUBTOTAL });
}));

r.post('/', requireAuth('customer'), ah(async (req, res) => {
  const order = await placeOrder(req.user, readDelivery(req.body));
  res.status(201).json(order);
}));

// Danh sách đơn của tôi
r.get('/mine', requireAuth('customer'), ah(async (req, res) => {
  res.json(await q(
    `SELECT o.id, o.code, o.status, o.total, o.delivery_date, TIME_FORMAT(o.slot_start,'%H:%i') AS slot, o.created_at,
            s.name AS store_name, o.group_order_id,
            (SELECT SUM(quantity) FROM order_items WHERE order_id=o.id) AS portions
       FROM orders o JOIN stores s ON s.id=o.store_id WHERE o.customer_id=? ORDER BY o.created_at DESC LIMIT 100`,
    [req.user.id]));
}));

// Mã giảm giá đang dùng được (cho Khách hàng xem)
r.get('/vouchers', requireAuth('customer'), ah(async (req, res) => {
  const n = sqlDateTime();
  res.json(await q(
    `SELECT v.code, v.description, v.type, v.value, v.max_discount, v.min_subtotal, v.ends_at,
            EXISTS(SELECT 1 FROM voucher_usages u WHERE u.voucher_id=v.id AND u.user_id=?) AS used
       FROM vouchers v WHERE v.is_active=1 AND v.starts_at<=? AND v.ends_at>=? AND (v.usage_limit IS NULL OR v.used_count < v.usage_limit)
      ORDER BY v.ends_at`, [req.user.id, n, n]));
}));

function canView(user, o) {
  if (user.role === 'admin') return true;
  if (user.role === 'customer') return o.customer_id === user.id;
  return o.store_id === user.store_id;
}

r.get('/:id', requireAuth(), ah(async (req, res) => {
  const o = await orderDetail(Number(req.params.id));
  if (!o || !canView(req.user, o)) throw notFound('Không tìm thấy đơn hàng');
  o.allowed = allowedTransitions(o, req.user);
  o.confirm_deadline = sqlDateTime(confirmDeadline(o));
  if (o.status === 'delivered' && o.delivered_at) {
    const until = new Date(new Date(o.delivered_at.replace(' ', 'T')).getTime() + REVIEW_DAYS * 86400000);
    o.review_until = sqlDateTime(until);
    o.can_review = req.user.id === o.customer_id && now() <= until;
  }
  res.json(o);
}));

// Chuyển Trạng thái đơn: { to, reason?, failReason? }
r.post('/:id/status', requireAuth(), ah(async (req, res) => {
  const to = String(req.body.to || '');
  const result = await transition(Number(req.params.id), to, req.user, { reason: req.body.reason, failReason: req.body.failReason });
  res.json({ ok: true, status: result.status, blocked: result.blocked });
}));

// Đánh giá một Món trong đơn Đã giao (tạo mới hoặc sửa trong hạn 3 ngày)
r.post('/:id/reviews', requireAuth('customer'), ah(async (req, res) => {
  const o = await one('SELECT * FROM orders WHERE id=?', [req.params.id]);
  if (!o || o.customer_id !== req.user.id) throw notFound('Không tìm thấy đơn hàng');
  if (o.status !== 'delivered') throw bad('Chỉ đánh giá được đơn đã giao');
  const until = new Date(new Date(o.delivered_at.replace(' ', 'T')).getTime() + REVIEW_DAYS * 86400000);
  if (now() > until) throw forbidden(`Đã quá hạn ${REVIEW_DAYS} ngày để đánh giá đơn này`);
  const dishId = Number(req.body.dishId);
  if (!(await one('SELECT 1 FROM order_items WHERE order_id=? AND dish_id=?', [o.id, dishId]))) throw bad('Món này không có trong đơn');
  const rating = Number(req.body.rating);
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) throw bad('Vui lòng chọn từ 1 đến 5 sao');
  const comment = str(req.body.comment, 'nhận xét', { max: 500, optional: true });
  const at = sqlDateTime();
  await q(`INSERT INTO reviews (order_id, dish_id, user_id, rating, comment, created_at, updated_at) VALUES (?,?,?,?,?,?,?)
           ON DUPLICATE KEY UPDATE rating=VALUES(rating), comment=VALUES(comment), updated_at=VALUES(updated_at)`,
    [o.id, dishId, req.user.id, rating, comment, at, at]);
  res.json({ ok: true });
}));

export default r;
