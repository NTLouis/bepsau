// Đơn nhóm: Trưởng nhóm mở, Thành viên nhóm vào bằng link + tên, Trưởng nhóm đặt → một Đơn hàng
import { Router } from 'express';
import crypto from 'node:crypto';
import { q, one, tx, pool } from '../db/pool.js';
import { requireAuth } from '../lib/auth.js';
import { ah, bad, conflict, forbidden, notFound, str, phone } from '../lib/http.js';
import { sqlDateTime, combine } from '../lib/clock.js';
import { slotBlockReason, usedCapacity, slotLabel } from '../lib/slots.js';
import { placeOrder, announceNewOrder } from '../lib/orders.js';
import { emit } from '../lib/realtime.js';
import { ORDER_LEAD_MINUTES } from '../lib/rules.js';

const r = Router();
const changed = (token) => emit(`group:${token}`, 'group:changed', { token });

async function loadGroup(token) {
  const g = await one(
    `SELECT g.*, TIME_FORMAT(g.slot_start,'%H:%i') AS slot, s.name AS store_name, s.delivery_fee, s.status AS store_status,
            w.name AS ward_name, u.full_name AS leader_name, o.code AS order_code, o.status AS order_status
       FROM group_orders g JOIN stores s ON s.id=g.store_id JOIN wards w ON w.id=g.ward_id JOIN users u ON u.id=g.leader_id
       LEFT JOIN orders o ON o.id=g.order_id WHERE g.token=?`, [token]);
  if (!g) throw notFound('Không tìm thấy đơn nhóm (link có thể đã sai)');
  return g;
}

// Mọi thao tác ghi lên cùng Đơn nhóm phải chờ nhau. Chỉ phát sự kiện sau commit.
async function changeGroup(req, change, { leaderOnly = true, states = ['open', 'locked'] } = {}) {
  const { token, result } = await tx(async (conn) => {
    const [[g]] = await conn.query('SELECT * FROM group_orders WHERE token=? FOR UPDATE', [req.params.token]);
    if (!g) throw notFound('Không tìm thấy đơn nhóm (link có thể đã sai)');
    if (leaderOnly && g.leader_id !== req.user.id) throw forbidden('Chỉ Trưởng nhóm được làm việc này');
    if (g.order_id != null || !states.includes(g.status)) {
      if (!leaderOnly && g.status === 'locked') throw conflict('Trưởng nhóm đã khóa nhóm, không sửa món được nữa');
      throw conflict('Trạng thái đơn nhóm không cho phép thao tác này');
    }
    return { token: g.token, result: await change(conn, g) };
  });
  changed(token);
  return result;
}

r.post('/', requireAuth('customer'), ah(async (req, res) => {
  if (req.user.order_blocked) throw forbidden('Tài khoản của bạn đang bị chặn đặt hàng');
  const store = await one('SELECT * FROM stores WHERE id=?', [req.body.storeId]);
  if (!store) throw notFound('Không tìm thấy cửa hàng');
  const date = String(req.body.deliveryDate || ''); const slot = String(req.body.slotStart || '').slice(0, 5);
  const reason = slotBlockReason(store, date, slot);
  if (reason) throw bad(reason);
  if ((await usedCapacity(pool, store.id, date, slot)) >= store.slot_capacity) throw conflict('Khung giờ này đã kín chỗ');
  const wardId = Number(req.body.wardId);
  if (!(await one('SELECT 1 FROM store_wards WHERE store_id=? AND ward_id=?', [store.id, wardId]))) throw bad('Địa chỉ không thuộc khu vực giao của cửa hàng');
  const token = crypto.randomBytes(9).toString('base64url');
  await q(`INSERT INTO group_orders (token, title, leader_id, store_id, delivery_date, slot_start, recipient_name, recipient_phone, street, ward_id, created_at)
           VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
    [token, str(req.body.title, 'tên nhóm', { max: 100, optional: true }) || `Cơm trưa ${req.user.full_name}`, req.user.id, store.id, date, `${slot}:00`,
      str(req.body.recipientName, 'tên người nhận', { min: 2 }), phone(req.body.recipientPhone, 'số điện thoại người nhận'),
      str(req.body.street, 'địa chỉ', { min: 5 }), wardId, sqlDateTime()]);
  res.status(201).json({ token });
}));

r.get('/mine', requireAuth('customer'), ah(async (req, res) => {
  res.json(await q(
    `SELECT g.token, g.title, g.status, g.delivery_date, TIME_FORMAT(g.slot_start,'%H:%i') AS slot, s.name AS store_name,
            (SELECT COUNT(DISTINCT member_key) FROM group_items WHERE group_order_id=g.id) AS members,
            (SELECT COALESCE(SUM(quantity),0) FROM group_items WHERE group_order_id=g.id) AS portions, o.code AS order_code, g.order_id
       FROM group_orders g JOIN stores s ON s.id=g.store_id LEFT JOIN orders o ON o.id=g.order_id
      WHERE g.leader_id=? ORDER BY g.id DESC LIMIT 30`, [req.user.id]));
}));

r.get('/:token', ah(async (req, res) => {
  const g = await loadGroup(req.params.token);
  const items = await q(
    `SELECT gi.id, gi.member_key, gi.member_name, gi.dish_id, gi.quantity, d.name, d.price, d.emoji, d.unit
       FROM group_items gi JOIN dishes d ON d.id=gi.dish_id WHERE gi.group_order_id=? ORDER BY gi.member_name, gi.id`, [g.id]);
  const subtotal = items.reduce((s, i) => s + i.price * i.quantity, 0);
  const deadline = new Date(combine(g.delivery_date, g.slot).getTime() - ORDER_LEAD_MINUTES * 60000);
  const isLeader = !!req.user && req.user.id === g.leader_id;
  const myKey = String(req.query.memberKey || '');
  const shown = items.map(({ member_key, ...it }) => ({ ...it, mine: !!myKey && member_key === myKey, ...(isLeader ? { member_key } : {}) }));
  res.json({
    token: g.token, title: g.title, status: g.status, storeId: g.store_id, storeName: g.store_name, deliveryDate: g.delivery_date,
    slot: g.slot, slotLabel: slotLabel(g.slot), leaderName: g.leader_name, wardName: g.ward_name, street: g.street,
    recipientName: g.recipient_name, recipientPhone: g.recipient_phone, wardId: g.ward_id,
    orderId: isLeader ? g.order_id : null, orderCode: g.order_code, orderStatus: g.order_status,
    deadline: sqlDateTime(deadline), items: shown, subtotal, isLeader,
  });
}));

// Đặt số lượng một Món cho một Thành viên nhóm (quantity = 0 để bỏ)
r.put('/:token/items', ah(async (req, res) => {
  const memberKey = str(req.body.memberKey, 'mã thành viên', { max: 40 });
  const memberName = str(req.body.memberName, 'tên của bạn', { max: 60 });
  // memberKey là mã bí mật của trình duyệt Thành viên nhóm; chỉ Trưởng nhóm mới thấy mã của người khác
  const dishId = Number(req.body.dishId); const qty = Number(req.body.quantity);
  if (!Number.isInteger(dishId) || dishId < 1) throw bad('Món không hợp lệ');
  if (!Number.isInteger(qty) || qty < 0 || qty > 20) throw bad('Số lượng không hợp lệ');
  await changeGroup(req, async (conn, g) => {
    if (qty === 0) {
      // Luôn cho bỏ Món đã Tạm hết, Ngừng bán hoặc bị rút khỏi Cửa hàng.
      await conn.query('DELETE FROM group_items WHERE group_order_id=? AND member_key=? AND dish_id=?', [g.id, memberKey, dishId]);
    } else {
      const [[sd]] = await conn.query(`SELECT sd.is_sold_out, d.is_discontinued, d.name
        FROM store_dishes sd JOIN dishes d ON d.id=sd.dish_id
        WHERE sd.store_id=? AND sd.dish_id=?`, [g.store_id, dishId]);
      if (!sd || sd.is_discontinued) throw bad('Món không bán tại cửa hàng này');
      if (sd.is_sold_out) throw bad(`"${sd.name}" đang tạm hết`);
      await conn.query(`INSERT INTO group_items (group_order_id, member_key, member_name, dish_id, quantity) VALUES (?,?,?,?,?)
        ON DUPLICATE KEY UPDATE quantity=VALUES(quantity)`, [g.id, memberKey, memberName, dishId, qty]);
    }
    await conn.query('UPDATE group_items SET member_name=? WHERE group_order_id=? AND member_key=?', [memberName, g.id, memberKey]);
  }, { leaderOnly: false, states: ['open'] });
  res.json({ ok: true });
}));

// Kiểm tra trong cùng giao dịch đã khóa Đơn nhóm để không chốt giỏ trống.
async function requireItems(conn, groupId, message) {
  const [[item]] = await conn.query('SELECT 1 FROM group_items WHERE group_order_id=? LIMIT 1 FOR UPDATE', [groupId]);
  if (!item) throw conflict(message);
}

// Trưởng nhóm bỏ toàn bộ phần của một thành viên
r.delete('/:token/members/:memberKey', requireAuth('customer'), ah(async (req, res) => {
  await changeGroup(req, async (conn, g) => {
    await conn.query('DELETE FROM group_items WHERE group_order_id=? AND member_key=?', [g.id, req.params.memberKey]);
    if (g.status === 'locked') await requireItems(conn, g.id, 'Hãy mở lại nhóm trước khi bỏ phần cuối cùng.');
  });
  res.json({ ok: true });
}));

async function leaderAction(req, from, to) {
  await changeGroup(req, async (conn, g) => {
    if (to === 'locked') await requireItems(conn, g.id, 'Giỏ chung đang trống. Hãy chọn món trước khi khóa nhóm.');
    await conn.query('UPDATE group_orders SET status=? WHERE id=?', [to, g.id]);
  }, { states: from });
}
r.post('/:token/lock', requireAuth('customer'), ah(async (req, res) => { await leaderAction(req, ['open'], 'locked'); res.json({ ok: true }); }));
r.post('/:token/unlock', requireAuth('customer'), ah(async (req, res) => { await leaderAction(req, ['locked'], 'open'); res.json({ ok: true }); }));
r.post('/:token/cancel', requireAuth('customer'), ah(async (req, res) => { await leaderAction(req, ['open', 'locked'], 'cancelled'); res.json({ ok: true }); }));

// Trưởng nhóm đặt: Đơn nhóm trở thành đúng một Đơn hàng
r.post('/:token/place', requireAuth('customer'), ah(async (req, res) => {
  const order = await changeGroup(req, async (conn, g) => {
    // Với REPEATABLE READ, tránh tạo ảnh chụp dữ liệu trước khi placeOrder khóa
    // Cửa hàng. Nếu không, hai nhóm chờ chỗ cuối có thể cùng đếm theo số liệu cũ.
    const [rows] = await conn.query('SELECT member_name, dish_id, quantity FROM group_items WHERE group_order_id=? FOR UPDATE', [g.id]);
    if (!rows.length) throw bad('Chưa có ai chọn món');
    const o = await placeOrder(req.user, {
      storeId: g.store_id, deliveryDate: g.delivery_date, slotStart: String(g.slot_start).slice(0, 5),
      recipientName: g.recipient_name, recipientPhone: g.recipient_phone, street: g.street, wardId: g.ward_id,
      note: [`Đơn nhóm: ${g.title}`, (req.body.note || '').trim()].filter(Boolean).join(' · ').slice(0, 300),
      voucherCode: req.body.voucherCode || '',
      expectedTotal: req.body.expectedTotal,
      items: rows.map((x) => ({ dishId: x.dish_id, quantity: x.quantity, eaterName: x.member_name })),
    }, { conn, groupOrderId: g.id });
    await conn.query("UPDATE group_orders SET status='placed', order_id=? WHERE id=?", [o.id, g.id]);
    return o;
  }, { states: ['locked'] });
  announceNewOrder(order);
  res.status(201).json(order);
}));

export default r;
