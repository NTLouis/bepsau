// Tạm tính, Mã giảm giá, Phí giao, Tổng thanh toán
import { now } from './clock.js';
import { MIN_SUBTOTAL, FREE_SHIP_SUBTOTAL } from './rules.js';
import { bad } from './http.js';

export function voucherDiscount(v, subtotal) {
  let d = v.type === 'percent' ? Math.floor((subtotal * v.value) / 100) : v.value;
  if (v.type === 'percent' && v.max_discount) d = Math.min(d, v.max_discount);
  return Math.max(0, Math.min(d, subtotal)); // không bao giờ vượt Tạm tính
}

/** Kiểm tra Mã giảm giá cho một Khách hàng; ném lỗi nếu không dùng được */
export async function checkVoucher(db, code, userId, subtotal, { lock = false } = {}) {
  const [rows] = await db.query(`SELECT * FROM vouchers WHERE code=? ${lock ? 'FOR UPDATE' : ''}`, [code.trim().toUpperCase()]);
  const v = rows[0];
  if (!v || !v.is_active) throw bad('Mã giảm giá không tồn tại hoặc đã bị tắt');
  const n = now();
  if (new Date(v.starts_at.replace(' ', 'T')) > n) throw bad('Mã giảm giá chưa đến ngày dùng');
  if (new Date(v.ends_at.replace(' ', 'T')) < n) throw bad('Mã giảm giá đã hết hạn');
  if (v.usage_limit != null && v.used_count >= v.usage_limit) throw bad('Mã giảm giá đã hết lượt dùng');
  if (subtotal < v.min_subtotal) throw bad(`Mã này áp dụng cho đơn từ ${v.min_subtotal.toLocaleString('vi-VN')}đ`);
  const [used] = await db.query('SELECT 1 FROM voucher_usages WHERE voucher_id=? AND user_id=?', [v.id, userId]);
  if (used.length) throw bad('Bạn đã dùng mã này rồi');
  return v;
}

export function computeTotals(subtotal, store, voucher) {
  const discount = voucher ? voucherDiscount(voucher, subtotal) : 0;
  const deliveryFee = subtotal >= FREE_SHIP_SUBTOTAL ? 0 : store.delivery_fee; // xét trước khi giảm giá
  return { subtotal, discount, deliveryFee, total: subtotal - discount + deliveryFee };
}

export function assertMinSubtotal(subtotal) {
  if (subtotal < MIN_SUBTOTAL) throw bad(`Đơn tối thiểu ${MIN_SUBTOTAL.toLocaleString('vi-VN')}đ (Tạm tính hiện ${subtotal.toLocaleString('vi-VN')}đ)`);
}
