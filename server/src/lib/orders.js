// Đặt hàng và các bước xử lý đơn theo docs/nghiep-vu.md
import { tx, q, one } from '../db/pool.js';
import { now, sqlDateTime, sqlDate, combine } from './clock.js';
import { STATUS_LABEL, FAIL_REASONS, ROLE_LABEL, BLOCK_FAILS, BLOCK_WINDOW_DAYS, CONFIRM_LEAD_MINUTES } from './rules.js';
import { slotBlockReason, usedCapacity, slotLabel } from './slots.js';
import { checkVoucher, computeTotals, assertMinSubtotal } from './pricing.js';
import { bad, conflict, forbidden, notFound } from './http.js';
import { notify } from './notify.js';
import { emitOrder, emit } from './realtime.js';

/** Hạn xác nhận: 30 phút trước giờ bắt đầu Khung giờ giao */
export function confirmDeadline(o) {
  const t = combine(o.delivery_date, String(o.slot_start));
  return new Date(t.getTime() - CONFIRM_LEAD_MINUTES * 60000);
}

const timeKey = (s) => (s.length === 5 ? `${s}:00` : s);

/**
 * Kiểm tra giỏ hàng với một Cửa hàng và tính Tạm tính.
 * items: [{ dishId, quantity, eaterName? }]
 */
export async function priceItems(db, storeId, items) {
  if (!Array.isArray(items) || !items.length) throw bad('Giỏ hàng đang trống');
  const ids = [...new Set(items.map((i) => Number(i.dishId)))];
  const [dishes] = await db.query(
    `SELECT d.id, d.name, d.price, d.is_main, d.is_discontinued, sd.is_sold_out, sd.store_id
       FROM dishes d LEFT JOIN store_dishes sd ON sd.dish_id = d.id AND sd.store_id = ?
      WHERE d.id IN (?)`,
    [storeId, ids],
  );
  const map = new Map(dishes.map((d) => [d.id, d]));
  const lines = [];
  for (const it of items) {
    const d = map.get(Number(it.dishId));
    const qty = Number(it.quantity);
    if (!d) throw bad('Có món không tồn tại trong thực đơn');
    if (!Number.isInteger(qty) || qty < 1 || qty > 50) throw bad(`Số lượng "${d.name}" không hợp lệ`);
    if (d.is_discontinued) throw bad(`"${d.name}" đã ngừng bán`);
    if (!d.store_id) throw bad(`"${d.name}" không bán tại cửa hàng này`);
    if (d.is_sold_out) throw bad(`"${d.name}" đang tạm hết, vui lòng bỏ khỏi giỏ`);
    lines.push({ dishId: d.id, name: d.name, unitPrice: d.price, quantity: qty, eaterName: it.eaterName || null, isMain: !!d.is_main });
  }
  const subtotal = lines.reduce((s, l) => s + l.unitPrice * l.quantity, 0);
  return { lines, subtotal };
}

/**
 * Đặt một Đơn hàng (dùng cho cả đơn thường và Đơn nhóm).
 * Trả về đơn vừa tạo. Sức chứa được giữ đúng nhờ khóa dòng Cửa hàng (FOR UPDATE).
 */
export async function placeOrder(customer, input, { conn: outer, groupOrderId = null } = {}) {
  const run = async (conn) => {
    if (customer.order_blocked) throw forbidden('Tài khoản của bạn đang bị chặn đặt hàng do nhiều lần không nhận hàng. Vui lòng liên hệ Bếp Sáu.');
    const storeId = Number(input.storeId);
    const [[store]] = await conn.query('SELECT * FROM stores WHERE id=? FOR UPDATE', [storeId]);
    if (!store) throw notFound('Không tìm thấy cửa hàng');

    const date = String(input.deliveryDate || '');
    const slot = String(input.slotStart || '').slice(0, 5);
    const reason = slotBlockReason(store, date, slot);
    if (reason) throw bad(reason);
    if ((await usedCapacity(conn, storeId, date, slot)) >= store.slot_capacity) throw conflict(`Khung ${slotLabel(slot)} đã kín chỗ, vui lòng chọn khung khác`);

    const wardId = Number(input.wardId);
    const [[served]] = await conn.query('SELECT 1 AS ok FROM store_wards WHERE store_id=? AND ward_id=?', [storeId, wardId]);
    if (!served) throw bad('Địa chỉ giao không thuộc khu vực giao của cửa hàng này');

    const { lines, subtotal } = await priceItems(conn, storeId, input.items);
    assertMinSubtotal(subtotal);

    let voucher = null;
    if (input.voucherCode && String(input.voucherCode).trim()) {
      voucher = await checkVoucher(conn, String(input.voucherCode), customer.id, subtotal, { lock: true });
    }
    const t = computeTotals(subtotal, store, voucher);
    if (input.expectedTotal !== undefined && input.expectedTotal !== t.total) {
      throw conflict('Tổng thanh toán đã thay đổi. Vui lòng kiểm tra lại số tiền trước khi đặt.');
    }
    const created = sqlDateTime();

    const [res] = await conn.query(
      `INSERT INTO orders (code, customer_id, store_id, group_order_id, delivery_date, slot_start, recipient_name, recipient_phone,
                           street, ward_id, note, subtotal, discount, delivery_fee, total, voucher_id, status, created_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?, 'pending', ?)`,
      [`TMP${Date.now()}${Math.random()}`.slice(0, 20), customer.id, storeId, groupOrderId, date, timeKey(slot),
        input.recipientName, input.recipientPhone, input.street, wardId, input.note || '',
        t.subtotal, t.discount, t.deliveryFee, t.total, voucher?.id || null, created],
    );
    const orderId = res.insertId;
    const code = `BS${String(orderId).padStart(6, '0')}`;
    await conn.query('UPDATE orders SET code=? WHERE id=?', [code, orderId]);
    for (const l of lines) {
      await conn.query(
        'INSERT INTO order_items (order_id, dish_id, dish_name, unit_price, quantity, eater_name, is_main) VALUES (?,?,?,?,?,?,?)',
        [orderId, l.dishId, l.name, l.unitPrice, l.quantity, l.eaterName, l.isMain],
      );
    }
    if (voucher) {
      await conn.query('INSERT INTO voucher_usages (voucher_id, user_id, order_id) VALUES (?,?,?)', [voucher.id, customer.id, orderId]);
      await conn.query('UPDATE vouchers SET used_count = used_count + 1 WHERE id=?', [voucher.id]);
    }
    await conn.query(
      'INSERT INTO order_events (order_id, from_status, to_status, actor_id, actor_label, created_at) VALUES (?,?,?,?,?,?)',
      [orderId, null, 'pending', customer.id, `${customer.full_name} (Khách hàng)`, created],
    );
    await notify(conn, customer.id, orderId, `Đã đặt đơn ${code}`,
      `Giao ${slotLabel(slot)} ngày ${date.split('-').reverse().join('/')} · ${t.total.toLocaleString('vi-VN')}đ trả khi nhận hàng`);
    return { id: orderId, code, customer_id: customer.id, store_id: storeId, status: 'pending' };
  };
  const order = outer ? await run(outer) : await tx(run);
  if (!outer) announceNewOrder(order);
  return order;
}

export function announceNewOrder(order) {
  emitOrder(order);
  emit(`store:${order.store_id}:kitchen`, 'order:new', { id: order.id, code: order.code });
}

// Mỗi bước chuyển: ai được làm. 'system' = Hệ thống
const RULES = {
  'pending>preparing': ['kitchen'],
  'preparing>ready': ['kitchen'],
  'ready>delivering': ['shipper'],
  'delivering>delivered': ['shipper'],
  'delivering>failed': ['shipper'],
  'pending>cancelled': ['customer', 'kitchen', 'admin', 'system'],
  'preparing>cancelled': ['kitchen', 'admin'],
  'ready>cancelled': ['admin'],
};

/** Các bước actor được phép làm với đơn này (để giao diện hiện đúng nút) */
export function allowedTransitions(order, actor) {
  return Object.entries(RULES)
    .filter(([k, roles]) => k.startsWith(`${order.status}>`) && roles.includes(actor.role) && inScope(order, actor, k.split('>')[1]))
    .map(([k]) => k.split('>')[1]);
}

function inScope(order, actor, to) {
  switch (actor.role) {
    case 'system':
    case 'admin':
      return true;
    case 'customer':
      return order.customer_id === actor.id;
    case 'kitchen':
      return order.store_id === actor.store_id;
    case 'shipper':
      if (order.store_id !== actor.store_id) return false;
      return to === 'delivering' ? true : order.shipper_id === actor.id;
    default:
      return false;
  }
}

const NOTIFY_TEXT = {
  preparing: (o) => [`Đơn ${o.code} đang được chuẩn bị`, 'Bếp đã nhận đơn và bắt đầu nấu.'],
  ready: (o) => [`Đơn ${o.code} đã đóng hộp xong`, 'Đơn đang chờ Shipper nhận đi giao.'],
  delivering: (o) => [`Đơn ${o.code} đang được giao`, 'Shipper đang trên đường tới. Vui lòng chuẩn bị tiền mặt.'],
  delivered: (o) => [`Đơn ${o.code} đã giao thành công`, 'Chúc bạn ngon miệng! Bạn có 3 ngày để đánh giá món.'],
  cancelled: (o, r) => [`Đơn ${o.code} đã bị hủy`, r || ''],
  failed: (o, r) => [`Đơn ${o.code} giao không thành công`, r || ''],
};

// Dùng chung với danh sách tài khoản. Cả hai tham số là cùng một mốc Giờ demo.
export const recentRefusalSql = `o.status='failed' AND o.fail_reason='customer_refused'
  AND EXISTS (SELECT 1 FROM order_events e WHERE e.order_id=o.id AND e.to_status='failed'
              AND e.created_at BETWEEN DATE_SUB(?, INTERVAL ${BLOCK_WINDOW_DAYS} DAY) AND ?)`;

/**
 * Chuyển Trạng thái đơn. actor: user (có role, id, store_id, full_name) hoặc { role: 'system' }.
 * opts: { reason, failReason }
 */
export async function transition(orderId, to, actor, opts = {}) {
  const result = await tx(async (conn) => {
    const [[o]] = await conn.query('SELECT * FROM orders WHERE id=? FOR UPDATE', [orderId]);
    if (!o) throw notFound('Không tìm thấy đơn hàng');
    const key = `${o.status}>${to}`;
    const roles = RULES[key];
    if (!roles) {
      if (o.status === 'delivering' && to === 'delivering') throw conflict('Đơn này đã có Shipper khác nhận');
      throw conflict(`Không thể chuyển đơn từ "${STATUS_LABEL[o.status]}" sang "${STATUS_LABEL[to] || to}"`);
    }
    if (!roles.includes(actor.role)) {
      throw forbidden(`Đơn đang "${STATUS_LABEL[o.status]}" – ${ROLE_LABEL[actor.role] || 'Hệ thống'} không được chuyển sang "${STATUS_LABEL[to]}"`);
    }
    if (!inScope(o, actor, to)) throw forbidden();
    if (actor.role === 'shipper' && o.delivery_date > sqlDate()) {
      throw conflict('Chưa đến ngày giao của đơn này. Vui lòng kiểm tra ngày hẹn.');
    }
    if (key === 'pending>preparing' && now() >= confirmDeadline(o)) throw conflict('Đơn đã quá Hạn xác nhận, hệ thống sẽ tự hủy');

    let reason = (opts.reason || '').toString().trim() || null;
    let failReason = null;
    if (to === 'cancelled' && actor.role !== 'customer' && !reason) throw bad('Vui lòng nhập lý do hủy đơn');
    if (to === 'cancelled' && actor.role === 'customer') reason = reason || 'Khách hàng tự hủy';
    if (to === 'failed') {
      failReason = opts.failReason;
      if (!FAIL_REASONS[failReason]) throw bad('Vui lòng chọn lý do giao thất bại');
      reason = FAIL_REASONS[failReason] + (reason ? ` – ${reason}` : '');
    }

    if (failReason === 'customer_refused') {
      // Xử lý tuần tự các lần từ chối của cùng một khách, trước khi tạo thông báo và đếm.
      await conn.query('SELECT id FROM users WHERE id=? FOR UPDATE', [o.customer_id]);
    }
    const at = sqlDateTime();
    const sets = ['status=?'];
    const vals = [to];
    if (to === 'delivering') { sets.push('shipper_id=?'); vals.push(actor.id); }
    if (to === 'delivered') { sets.push('delivered_at=?'); vals.push(at); }
    if (to === 'cancelled') { sets.push('cancel_reason=?'); vals.push(reason); }
    if (to === 'failed') { sets.push('fail_reason=?'); vals.push(failReason); }
    await conn.query(`UPDATE orders SET ${sets.join(', ')} WHERE id=?`, [...vals, o.id]);

    const actorLabel = actor.role === 'system' ? 'Hệ thống' : `${actor.full_name} (${ROLE_LABEL[actor.role]})`;
    await conn.query(
      'INSERT INTO order_events (order_id, from_status, to_status, actor_id, actor_label, reason, created_at) VALUES (?,?,?,?,?,?,?)',
      [o.id, o.status, to, actor.role === 'system' ? null : actor.id, actorLabel, reason, at],
    );

    // Đã hủy: trả lại lượt dùng Mã giảm giá (Sức chứa tự được giải phóng vì đơn hủy không còn được đếm)
    if (to === 'cancelled' && o.voucher_id) {
      const [del] = await conn.query('DELETE FROM voucher_usages WHERE order_id=?', [o.id]);
      if (del.affectedRows) await conn.query('UPDATE vouchers SET used_count = GREATEST(used_count - 1, 0) WHERE id=?', [o.voucher_id]);
    }

    const [title, body] = NOTIFY_TEXT[to]({ ...o, status: to }, reason);
    await notify(conn, o.customer_id, o.id, title, body);

    // Giao thất bại vì khách không nhận: đủ 3 lần trong 30 ngày thì Chặn đặt hàng
    let blocked = false;
    if (failReason === 'customer_refused') {
      const [[c]] = await conn.query(
        `SELECT COUNT(*) AS n FROM orders o WHERE o.customer_id=? AND ${recentRefusalSql}`,
        [o.customer_id, at, at],
      );
      if (c.n >= BLOCK_FAILS) {
        const [r] = await conn.query('UPDATE users SET order_blocked=1 WHERE id=? AND order_blocked=0', [o.customer_id]);
        if (r.affectedRows) {
          blocked = true;
          await notify(conn, o.customer_id, null, 'Tài khoản bị chặn đặt hàng',
            `Bạn đã ${c.n} lần không nhận hàng trong ${BLOCK_WINDOW_DAYS} ngày. Liên hệ Bếp Sáu để được mở lại.`);
        }
      }
    }
    return { ...o, status: to, blocked };
  });
  emitOrder(result);
  return result;
}

/** Chi tiết đầy đủ một Đơn hàng */
export async function orderDetail(id) {
  const o = await one(
    `SELECT o.*, TIME_FORMAT(o.slot_start,'%H:%i') AS slot, s.name AS store_name, s.phone AS store_phone, s.address AS store_address,
            w.name AS ward_name, c.full_name AS customer_name, c.phone AS customer_phone,
            sh.full_name AS shipper_name, sh.phone AS shipper_phone, v.code AS voucher_code, g.title AS group_title
       FROM orders o JOIN stores s ON s.id=o.store_id JOIN wards w ON w.id=o.ward_id JOIN users c ON c.id=o.customer_id
       LEFT JOIN users sh ON sh.id=o.shipper_id LEFT JOIN vouchers v ON v.id=o.voucher_id
       LEFT JOIN group_orders g ON g.id=o.group_order_id
      WHERE o.id=?`,
    [id],
  );
  if (!o) return null;
  o.slot_label = slotLabel(o.slot);
  o.items = await q('SELECT * FROM order_items WHERE order_id=? ORDER BY eater_name, id', [id]);
  o.events = await q('SELECT * FROM order_events WHERE order_id=? ORDER BY id', [id]);
  o.reviews = await q('SELECT dish_id, rating, comment, is_hidden, updated_at FROM reviews WHERE order_id=?', [id]);
  return o;
}
