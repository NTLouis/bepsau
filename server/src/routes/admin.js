// Quản trị viên: cửa hàng, thực đơn, tài khoản, mã giảm giá, đánh giá, đơn hàng, thống kê, Giờ demo
import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { q, one } from '../db/pool.js';
import { requireAuth } from '../lib/auth.js';
import { ah, bad, conflict, notFound, str, phone, int, EMAIL_RE } from '../lib/http.js';
import { sqlDateTime, sqlDate, addDays, setOffset, getOffset, clockInfo, combine } from '../lib/clock.js';
import { OPEN_STATUSES, SLOTS } from '../lib/rules.js';
import { slotLabel } from '../lib/slots.js';
import { runJobs } from '../lib/jobs.js';
import { emit, emitAll } from '../lib/realtime.js';
import { orderReportDateSql } from '../lib/order-date.js';
import { recentRefusalSql } from '../lib/orders.js';

const r = Router();
r.use(requireAuth('admin'));

const BREAK_EVEN_PORTIONS = 105; // điểm hòa vốn ~105 suất/ngày (báo cáo nhóm, Bảng 2.9)

// ================= Cửa hàng =================
r.get('/stores', ah(async (_req, res) => {
  const stores = await q(
    `SELECT s.*, (SELECT COUNT(*) FROM orders o WHERE o.store_id=s.id AND o.status IN (?)) AS open_orders,
            (SELECT COUNT(*) FROM store_dishes sd WHERE sd.store_id=s.id) AS dish_count
       FROM stores s ORDER BY s.id`, [OPEN_STATUSES]);
  const sw = await q('SELECT sw.store_id, w.id, w.name FROM store_wards sw JOIN wards w ON w.id=sw.ward_id ORDER BY w.name');
  res.json(stores.map((s) => ({ ...s, wards: sw.filter((x) => x.store_id === s.id).map(({ id, name }) => ({ id, name })) })));
}));

async function readStore(body, id = null) {
  const name = str(body.name, 'tên cửa hàng', { max: 120 });
  if (await one('SELECT id FROM stores WHERE name=? AND id<>?', [name, id || 0])) throw conflict('Tên cửa hàng đã tồn tại');
  const fee = int(body.deliveryFee, 'phí giao');
  const cap = int(body.slotCapacity, 'sức chứa');
  if (fee < 0) throw bad('Phí giao không được âm');
  if (cap < 1 || cap > 500) throw bad('Sức chứa mỗi khung phải từ 1 đến 500 đơn');
  const wardIds = (Array.isArray(body.wardIds) ? body.wardIds : []).map(Number).filter(Boolean);
  if (!wardIds.length) throw bad('Chọn ít nhất một phường trong khu vực giao');
  return { name, address: str(body.address, 'địa chỉ', { min: 5 }), phone: str(body.phone, 'số điện thoại', { max: 20 }), fee, cap, wardIds };
}

async function saveWards(storeId, wardIds) {
  await q('DELETE FROM store_wards WHERE store_id=?', [storeId]);
  for (const w of wardIds) await q('INSERT INTO store_wards (store_id, ward_id) VALUES (?,?)', [storeId, w]);
}

r.post('/stores', ah(async (req, res) => {
  const s = await readStore(req.body);
  const result = await q('INSERT INTO stores (name, address, phone, delivery_fee, slot_capacity, status, created_at) VALUES (?,?,?,?,?,?,?)',
    [s.name, s.address, s.phone, s.fee, s.cap, 'open', sqlDateTime()]);
  await saveWards(result.insertId, s.wardIds);
  if (req.body.copyMenu) {
    await q('INSERT INTO store_dishes (store_id, dish_id) SELECT ?, id FROM dishes WHERE is_discontinued=0', [result.insertId]);
  }
  emitAll('menu:changed', { storeId: result.insertId, storeChanged: true });
  res.status(201).json({ id: result.insertId });
}));

r.put('/stores/:id', ah(async (req, res) => {
  const id = Number(req.params.id);
  if (!(await one('SELECT id FROM stores WHERE id=?', [id]))) throw notFound();
  const s = await readStore(req.body, id);
  await q('UPDATE stores SET name=?, address=?, phone=?, delivery_fee=?, slot_capacity=? WHERE id=?', [s.name, s.address, s.phone, s.fee, s.cap, id]);
  await saveWards(id, s.wardIds);
  emitAll('menu:changed', { storeId: id, storeChanged: true });
  res.json({ ok: true });
}));

// Đổi trạng thái: open (Đang mở) | paused (Tạm đóng) | closed (Ngừng hoạt động)
r.post('/stores/:id/status', ah(async (req, res) => {
  const id = Number(req.params.id);
  const status = String(req.body.status);
  if (!['open', 'paused', 'closed'].includes(status)) throw bad('Trạng thái không hợp lệ');
  const store = await one('SELECT * FROM stores WHERE id=?', [id]);
  if (!store) throw notFound();
  if (status !== 'open') {
    const { c } = await one('SELECT COUNT(*) c FROM orders WHERE store_id=? AND status IN (?)', [id, OPEN_STATUSES]);
    if (c > 0) throw conflict(`Cửa hàng còn ${c} đơn chưa kết thúc. Hãy xử lý xong các đơn này trước.`);
  }
  await q('UPDATE stores SET status=? WHERE id=?', [status, id]);
  emitAll('menu:changed', { storeId: id, storeChanged: true });
  res.json({ ok: true });
}));

r.get('/wards', ah(async (_req, res) => res.json(await q('SELECT * FROM wards ORDER BY name'))));
r.post('/wards', ah(async (req, res) => {
  const name = str(req.body.name, 'tên phường', { max: 100 });
  if (await one('SELECT id FROM wards WHERE name=?', [name])) throw conflict('Phường đã có trong danh sách');
  const result = await q('INSERT INTO wards (name) VALUES (?)', [name]);
  res.status(201).json({ id: result.insertId });
}));

// ================= Nhóm món =================
r.get('/categories', ah(async (_req, res) => {
  res.json(await q('SELECT c.*, (SELECT COUNT(*) FROM dishes d WHERE d.category_id=c.id) AS dish_count FROM categories c ORDER BY sort_order, id'));
}));
async function readCategory(body, id = 0) {
  const name = str(body.name, 'tên nhóm món', { max: 80 });
  if (await one('SELECT id FROM categories WHERE name=? AND id<>?', [name, id])) throw conflict('Tên nhóm món đã tồn tại');
  return { name, icon: str(body.icon, 'biểu tượng', { max: 10, optional: true }) || '🍽️', sort: Number(body.sortOrder) || 0 };
}
r.post('/categories', ah(async (req, res) => {
  const c = await readCategory(req.body);
  const result = await q('INSERT INTO categories (name, icon, sort_order) VALUES (?,?,?)', [c.name, c.icon, c.sort]);
  res.status(201).json({ id: result.insertId });
}));
r.put('/categories/:id', ah(async (req, res) => {
  const c = await readCategory(req.body, Number(req.params.id));
  await q('UPDATE categories SET name=?, icon=?, sort_order=? WHERE id=?', [c.name, c.icon, c.sort, req.params.id]);
  res.json({ ok: true });
}));
r.delete('/categories/:id', ah(async (req, res) => {
  const { c } = await one('SELECT COUNT(*) c FROM dishes WHERE category_id=?', [req.params.id]);
  if (c > 0) throw conflict(`Nhóm món còn ${c} món, không thể xóa`);
  await q('DELETE FROM categories WHERE id=?', [req.params.id]);
  res.json({ ok: true });
}));

// ================= Món =================
r.get('/dishes', ah(async (_req, res) => {
  const dishes = await q(
    `SELECT d.*, c.name AS category_name,
            (SELECT COUNT(*) FROM order_items i WHERE i.dish_id=d.id) AS times_ordered,
            (SELECT ROUND(AVG(rating),1) FROM reviews rv WHERE rv.dish_id=d.id AND rv.is_hidden=0) AS rating
       FROM dishes d JOIN categories c ON c.id=d.category_id ORDER BY c.sort_order, d.id`);
  const sd = await q('SELECT store_id, dish_id, is_sold_out FROM store_dishes');
  res.json(dishes.map((d) => ({ ...d, stores: sd.filter((x) => x.dish_id === d.id).map((x) => ({ storeId: x.store_id, soldOut: !!x.is_sold_out })) })));
}));

async function readDish(body, current = null) {
  const id = current?.id ?? 0;
  const name = str(body.name, 'tên món', { max: 120 });
  if (await one('SELECT id FROM dishes WHERE name=? AND id<>?', [name, id])) throw conflict('Tên món đã tồn tại');
  const price = int(body.price, 'giá');
  if (price < 1000 || price > 1000000) throw bad('Giá món phải từ 1.000đ đến 1.000.000đ');
  const categoryId = Number(body.categoryId);
  if (!(await one('SELECT id FROM categories WHERE id=?', [categoryId]))) throw bad('Vui lòng chọn nhóm món');
  if (body.isMain !== undefined && typeof body.isMain !== 'boolean') throw bad('Phân loại món chính không hợp lệ');
  const isMain = body.isMain ?? current?.is_main ?? [1, 2, 3].includes(categoryId);
  // Ảnh mẫu nằm trong /mon/. Chỉ giữ đường dẫn đã có của chính món này.
  const image = body.image === undefined ? current?.image ?? null : body.image || null;
  if (image && image !== current?.image &&
      (typeof image !== 'string' || !image.startsWith('data:image/') || image.length > 1_500_000)) {
    throw bad('Ảnh không hợp lệ hoặc quá lớn (tối đa ~1MB)');
  }
  const storeIds = (Array.isArray(body.storeIds) ? body.storeIds : []).map(Number).filter(Boolean);
  return {
    name, price, categoryId, isMain, image, storeIds,
    unit: str(body.unit, 'đơn vị tính', { max: 20, optional: true }) || 'Suất',
    description: str(body.description, 'mô tả', { max: 500, optional: true }),
    emoji: str(body.emoji, 'biểu tượng', { max: 10, optional: true }) || '🍱',
    color: /^#[0-9a-fA-F]{6}$/.test(body.color || '') ? body.color : '#FED7AA',
  };
}

async function saveDishStores(dishId, storeIds) {
  const cur = await q('SELECT store_id FROM store_dishes WHERE dish_id=?', [dishId]);
  const curIds = cur.map((c) => c.store_id);
  for (const s of curIds) if (!storeIds.includes(s)) await q('DELETE FROM store_dishes WHERE store_id=? AND dish_id=?', [s, dishId]);
  for (const s of storeIds) if (!curIds.includes(s)) await q('INSERT INTO store_dishes (store_id, dish_id) VALUES (?,?)', [s, dishId]);
}

r.post('/dishes', ah(async (req, res) => {
  const d = await readDish(req.body);
  const result = await q('INSERT INTO dishes (category_id, name, price, unit, description, emoji, color, image, is_main, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)',
    [d.categoryId, d.name, d.price, d.unit, d.description, d.emoji, d.color, d.image, d.isMain, sqlDateTime()]);
  await saveDishStores(result.insertId, d.storeIds);
  emitAll('menu:changed', {});
  res.status(201).json({ id: result.insertId });
}));

// Đổi giá chỉ ảnh hưởng đơn đặt sau đó (đơn cũ đã chốt giá)
r.put('/dishes/:id', ah(async (req, res) => {
  const id = Number(req.params.id);
  const current = await one('SELECT id, image, is_main FROM dishes WHERE id=?', [id]);
  if (!current) throw notFound();
  const d = await readDish(req.body, current);
  await q('UPDATE dishes SET category_id=?, name=?, price=?, unit=?, description=?, emoji=?, color=?, image=?, is_main=? WHERE id=?',
    [d.categoryId, d.name, d.price, d.unit, d.description, d.emoji, d.color, d.image, d.isMain, id]);
  await saveDishStores(id, d.storeIds);
  emitAll('menu:changed', {});
  res.json({ ok: true });
}));

// Ngừng bán / mở bán lại
r.post('/dishes/:id/discontinue', ah(async (req, res) => {
  await q('UPDATE dishes SET is_discontinued=? WHERE id=?', [req.body.discontinued ? 1 : 0, req.params.id]);
  emitAll('menu:changed', {});
  res.json({ ok: true });
}));

// Chỉ xóa hẳn được Món chưa từng được đặt
r.delete('/dishes/:id', ah(async (req, res) => {
  const { c } = await one('SELECT COUNT(*) c FROM order_items WHERE dish_id=?', [req.params.id]);
  const { g } = await one('SELECT COUNT(*) g FROM group_items WHERE dish_id=?', [req.params.id]);
  if (c > 0 || g > 0) throw conflict('Món đã có trong đơn hàng nên không xóa được. Hãy dùng "Ngừng bán".');
  await q('DELETE FROM dishes WHERE id=?', [req.params.id]);
  emitAll('menu:changed', {});
  res.json({ ok: true });
}));

// ================= Tài khoản =================
r.get('/users', ah(async (req, res) => {
  const role = ['customer', 'kitchen', 'shipper', 'admin'].includes(req.query.role) ? req.query.role : null;
  const kw = `%${(req.query.q || '').trim()}%`;
  const at = sqlDateTime();
  res.json(await q(
    `SELECT u.id, u.role, u.full_name, u.phone, u.email, u.store_id, s.name AS store_name, u.is_locked, u.order_blocked, u.created_at,
            (SELECT COUNT(*) FROM orders o WHERE o.customer_id=u.id) AS order_count,
            (SELECT COUNT(*) FROM orders o WHERE o.customer_id=u.id AND ${recentRefusalSql}) AS refused_30d
       FROM users u LEFT JOIN stores s ON s.id=u.store_id
      WHERE (? IS NULL OR u.role=?) AND (u.full_name LIKE ? OR u.phone LIKE ? OR COALESCE(u.email,'') LIKE ?)
      ORDER BY FIELD(u.role,'admin','kitchen','shipper','customer'), u.id LIMIT 300`,
    [at, at, role, role, kw, kw, kw]));
}));

// Tạo tài khoản Nhân viên bếp / Shipper (gán đúng một Cửa hàng)
r.post('/users', ah(async (req, res) => {
  const role = String(req.body.role);
  if (!['kitchen', 'shipper'].includes(role)) throw bad('Chỉ tạo được tài khoản Nhân viên bếp hoặc Shipper');
  const storeId = Number(req.body.storeId);
  if (!(await one('SELECT id FROM stores WHERE id=?', [storeId]))) throw bad('Vui lòng chọn cửa hàng');
  const fullName = str(req.body.fullName, 'họ tên', { min: 2, max: 100 });
  const ph = phone(req.body.phone);
  const email = (req.body.email || '').trim().toLowerCase() || null;
  if (email && !EMAIL_RE.test(email)) throw bad('Email không đúng định dạng');
  if (await one('SELECT id FROM users WHERE phone=?', [ph])) throw conflict('Số điện thoại đã được dùng');
  if (email && (await one('SELECT id FROM users WHERE email=?', [email]))) throw conflict('Email đã được dùng');
  const pw = String(req.body.password || '');
  if (pw.length < 6) throw bad('Mật khẩu phải có ít nhất 6 ký tự');
  const result = await q('INSERT INTO users (role, full_name, phone, email, password_hash, store_id, created_at) VALUES (?,?,?,?,?,?,?)',
    [role, fullName, ph, email, await bcrypt.hash(pw, 10), storeId, sqlDateTime()]);
  res.status(201).json({ id: result.insertId });
}));

r.put('/users/:id/store', ah(async (req, res) => {
  const u = await one('SELECT * FROM users WHERE id=?', [req.params.id]);
  if (!u || !['kitchen', 'shipper'].includes(u.role)) throw bad('Chỉ đổi cửa hàng cho Nhân viên bếp hoặc Shipper');
  if (u.role === 'shipper') {
    const { c } = await one("SELECT COUNT(*) c FROM orders WHERE shipper_id=? AND status='delivering'", [u.id]);
    if (c) throw conflict('Shipper đang giao dở đơn, chưa đổi cửa hàng được');
  }
  await q('UPDATE users SET store_id=? WHERE id=?', [Number(req.body.storeId), u.id]);
  res.json({ ok: true });
}));

r.post('/users/:id/lock', ah(async (req, res) => {
  if (Number(req.params.id) === req.user.id) throw bad('Không thể tự khóa tài khoản của mình');
  await q('UPDATE users SET is_locked=? WHERE id=?', [req.body.locked ? 1 : 0, req.params.id]);
  res.json({ ok: true });
}));

r.post('/users/:id/unblock', ah(async (req, res) => {
  await q('UPDATE users SET order_blocked=0 WHERE id=?', [req.params.id]);
  emit(`user:${req.params.id}`, 'notification:new', {});
  await q('INSERT INTO notifications (user_id, title, body, created_at) VALUES (?,?,?,?)',
    [req.params.id, 'Tài khoản đã được mở đặt hàng', 'Bạn có thể đặt món trở lại. Vui lòng nhận hàng đúng hẹn nhé!', sqlDateTime()]);
  res.json({ ok: true });
}));

r.post('/users/:id/reset-password', ah(async (req, res) => {
  const pw = String(req.body.password || '');
  if (pw.length < 6) throw bad('Mật khẩu mới phải có ít nhất 6 ký tự');
  await q('UPDATE users SET password_hash=? WHERE id=?', [await bcrypt.hash(pw, 10), req.params.id]);
  res.json({ ok: true });
}));

// ================= Mã giảm giá =================
r.get('/vouchers', ah(async (_req, res) => res.json(await q('SELECT * FROM vouchers ORDER BY id DESC'))));

async function readVoucher(body, id = 0) {
  const code = str(body.code, 'mã', { min: 3, max: 30 }).toUpperCase().replace(/\s+/g, '');
  if (!/^[A-Z0-9_-]+$/.test(code)) throw bad('Mã chỉ gồm chữ không dấu, số, gạch ngang');
  if (await one('SELECT id FROM vouchers WHERE code=? AND id<>?', [code, id])) throw conflict('Mã đã tồn tại');
  const type = body.type === 'percent' ? 'percent' : 'fixed';
  const value = int(body.value, 'mức giảm');
  if (type === 'percent' && (value < 1 || value > 100)) throw bad('Phần trăm giảm phải từ 1 đến 100');
  if (type === 'fixed' && value < 1000) throw bad('Số tiền giảm tối thiểu 1.000đ');
  const max = body.maxDiscount === '' || body.maxDiscount == null ? null : int(body.maxDiscount, 'mức giảm tối đa');
  const limit = body.usageLimit === '' || body.usageLimit == null ? null : int(body.usageLimit, 'số lượt');
  const startsAt = String(body.startsAt || '').replace('T', ' ');
  const endsAt = String(body.endsAt || '').replace('T', ' ');
  if (!startsAt || !endsAt || endsAt <= startsAt) throw bad('Ngày kết thúc phải sau ngày bắt đầu');
  return { code, type, value, max: type === 'percent' ? max : null, limit, startsAt: startsAt.length === 16 ? `${startsAt}:00` : startsAt,
    endsAt: endsAt.length === 16 ? `${endsAt}:00` : endsAt, min: int(body.minSubtotal || 0, 'đơn tối thiểu'),
    description: str(body.description, 'mô tả', { max: 200, optional: true }) };
}
r.post('/vouchers', ah(async (req, res) => {
  const v = await readVoucher(req.body);
  const result = await q(`INSERT INTO vouchers (code, description, type, value, max_discount, min_subtotal, starts_at, ends_at, usage_limit, created_at)
                          VALUES (?,?,?,?,?,?,?,?,?,?)`, [v.code, v.description, v.type, v.value, v.max, v.min, v.startsAt, v.endsAt, v.limit, sqlDateTime()]);
  res.status(201).json({ id: result.insertId });
}));
r.put('/vouchers/:id', ah(async (req, res) => {
  const v = await readVoucher(req.body, Number(req.params.id));
  await q(`UPDATE vouchers SET code=?, description=?, type=?, value=?, max_discount=?, min_subtotal=?, starts_at=?, ends_at=?, usage_limit=? WHERE id=?`,
    [v.code, v.description, v.type, v.value, v.max, v.min, v.startsAt, v.endsAt, v.limit, req.params.id]);
  res.json({ ok: true });
}));
r.post('/vouchers/:id/active', ah(async (req, res) => {
  await q('UPDATE vouchers SET is_active=? WHERE id=?', [req.body.active ? 1 : 0, req.params.id]);
  res.json({ ok: true });
}));

// ================= Đánh giá =================
r.get('/reviews', ah(async (_req, res) => {
  res.json(await q(
    `SELECT r.id, r.rating, r.comment, r.is_hidden, r.updated_at, d.name AS dish_name, u.full_name, o.code, s.name AS store_name
       FROM reviews r JOIN dishes d ON d.id=r.dish_id JOIN users u ON u.id=r.user_id JOIN orders o ON o.id=r.order_id JOIN stores s ON s.id=o.store_id
      ORDER BY r.updated_at DESC LIMIT 200`));
}));
r.post('/reviews/:id/hidden', ah(async (req, res) => {
  await q('UPDATE reviews SET is_hidden=? WHERE id=?', [req.body.hidden ? 1 : 0, req.params.id]);
  res.json({ ok: true });
}));

// ================= Đơn hàng (toàn chuỗi) =================
r.get('/orders', ah(async (req, res) => {
  const date = /^\d{4}-\d{2}-\d{2}$/.test(req.query.date || '') ? req.query.date : sqlDate();
  const storeId = req.query.storeId ? Number(req.query.storeId) : null;
  const status = req.query.status || null;
  const kw = (req.query.q || '').trim();
  res.json(await q(
    `SELECT o.id, o.code, o.status, o.total, o.delivery_date, TIME_FORMAT(o.slot_start,'%H:%i') AS slot, o.recipient_name, o.recipient_phone,
            s.name AS store_name, o.created_at, o.delivered_at, o.group_order_id, sh.full_name AS shipper_name
       FROM orders o JOIN stores s ON s.id=o.store_id LEFT JOIN users sh ON sh.id=o.shipper_id
      WHERE ${kw ? '(o.code LIKE ? OR o.recipient_phone LIKE ?)' : `${orderReportDateSql}=?`}
        AND (? IS NULL OR o.store_id=?) AND (? IS NULL OR o.status=?)
      ORDER BY o.slot_start, o.created_at LIMIT 500`,
    [...(kw ? [`%${kw}%`, `%${kw}%`] : [date]), storeId, storeId, status, status]));
}));

// ================= Thống kê =================
r.get('/stats', ah(async (req, res) => {
  const to = /^\d{4}-\d{2}-\d{2}$/.test(req.query.to || '') ? req.query.to : sqlDate();
  const from = /^\d{4}-\d{2}-\d{2}$/.test(req.query.from || '') ? req.query.from : sqlDate(addDays(combine(to, '00:00'), -29));
  const storeId = req.query.storeId ? Number(req.query.storeId) : null;
  const sf = storeId ? 'AND o.store_id=?' : '';
  const params = [from, to, ...(storeId ? [storeId] : [])];
  const delivered = `o.status='delivered' AND o.delivered_at >= ? AND o.delivered_at < DATE_ADD(?, INTERVAL 1 DAY) ${sf}`;

  // Gộp số suất chính từng đơn trước khi cộng tiền để đơn có nhiều món chỉ được tính tiền một lần.
  const daily = await q(
    `SELECT DATE(o.delivered_at) AS d, COUNT(*) AS orders, SUM(o.total) AS revenue, SUM(o.discount) AS discount,
            COALESCE(SUM(items.portions), 0) AS portions
       FROM orders o LEFT JOIN (
         SELECT i.order_id, SUM(i.quantity * i.is_main) AS portions FROM order_items i GROUP BY i.order_id
       ) items ON items.order_id=o.id
      WHERE ${delivered}
      GROUP BY d ORDER BY d`, params);
  const totals = { orders: 0, revenue: 0, discount: 0, portions: 0 };
  for (const row of daily) {
    for (const key of Object.keys(totals)) totals[key] += Number(row[key]);
  }
  const topDishes = await q(
    `SELECT i.dish_id, i.dish_name AS name, SUM(i.quantity) AS qty, SUM(i.quantity*i.unit_price) AS amount,
            (SELECT ROUND(AVG(rating),1) FROM reviews rv WHERE rv.dish_id=i.dish_id AND rv.is_hidden=0) AS rating
       FROM order_items i JOIN orders o ON o.id=i.order_id
      WHERE ${delivered}
      GROUP BY i.dish_id, i.dish_name ORDER BY qty DESC LIMIT 10`, params);
  const bySlot = await q(
    `SELECT TIME_FORMAT(o.slot_start,'%H:%i') AS slot, COUNT(*) AS orders FROM orders o
      WHERE ${orderReportDateSql} BETWEEN ? AND ? ${sf} AND o.status<>'cancelled' GROUP BY o.slot_start ORDER BY o.slot_start`, params);
  const byStore = await q(
    `SELECT s.id, s.name, COUNT(o.id) AS orders, SUM(o.status='delivered') AS delivered, SUM(o.status='cancelled') AS cancelled,
            SUM(o.status='failed') AS failed, COALESCE(SUM(CASE WHEN o.status='delivered' THEN o.total END),0) AS revenue
       FROM stores s LEFT JOIN orders o ON o.store_id=s.id AND ${orderReportDateSql} BETWEEN ? AND ?
      ${storeId ? 'WHERE s.id=?' : ''} GROUP BY s.id, s.name ORDER BY s.id`, params);
  const days = Math.max(1, Math.round((combine(to, '00:00') - combine(from, '00:00')) / 86400000) + 1);
  const { n: storeCount } = await one("SELECT COUNT(*) n FROM stores WHERE status<>'closed'");
  const breakEven = BREAK_EVEN_PORTIONS * (storeId ? 1 : storeCount);
  res.json({
    from, to, storeId, breakEven, breakEvenPerStore: BREAK_EVEN_PORTIONS, storeCount,
    totals: { ...totals, avg_order: totals.orders ? Math.round(totals.revenue / totals.orders) : 0,
      portionsPerDay: Number((totals.portions / days).toFixed(2)), meetsTarget: breakEven > 0 && totals.portions >= days * breakEven },
    daily,
    topDishes: topDishes.map((t) => ({ ...t, qty: Number(t.qty), amount: Number(t.amount) })),
    bySlot: SLOTS.map((s) => ({ slot: slotLabel(s), orders: bySlot.find((b) => b.slot === s)?.orders || 0 })),
    byStore: byStore.map((s) => ({ ...s, delivered: Number(s.delivered || 0), cancelled: Number(s.cancelled || 0), failed: Number(s.failed || 0), revenue: Number(s.revenue) })),
  });
}));

// ================= Giờ demo =================
r.get('/clock', (_req, res) => res.json({ ...clockInfo(), realNow: sqlDateTime(new Date()) }));

// { at: 'YYYY-MM-DD HH:mm' } đặt giờ | { addMinutes: n } tua nhanh | { reset: true } về giờ thật
r.post('/clock', ah(async (req, res) => {
  if (req.body.reset) await setOffset(0);
  else if (req.body.addMinutes != null) {
    const m = Number(req.body.addMinutes);
    if (!Number.isFinite(m) || m <= 0 || m > 60 * 24 * 7) throw bad('Chỉ tua nhanh được từ 1 phút đến 7 ngày');
    await setOffset(getOffset() + m * 60000);
  } else {
    const at = String(req.body.at || '').replace('T', ' ');
    const m = at.match(/^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2})$/);
    if (!m) throw bad('Giờ demo không hợp lệ');
    await setOffset(combine(m[1], m[2]).getTime() - Date.now());
  }
  await runJobs();
  emitAll('clock:changed', clockInfo());
  res.json(clockInfo());
}));

export default r;
