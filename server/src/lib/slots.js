// Khung giờ giao và Sức chứa
import { now, sqlDate, combine, addDays } from './clock.js';
import { SLOTS, SLOT_MINUTES, ORDER_LEAD_MINUTES } from './rules.js';

export function slotEnd(start) {
  const [h, m] = start.split(':').map(Number);
  const t = h * 60 + m + SLOT_MINUTES;
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
}

export const slotLabel = (start) => `${start.slice(0, 5)}–${slotEnd(start.slice(0, 5))}`;

/** Ngày được phép đặt: hôm nay và ngày mai (theo đồng hồ hệ thống) */
export function bookableDates() {
  const n = now();
  return [sqlDate(n), sqlDate(addDays(n, 1))];
}

/** Lý do một khung không chọn được (null = chọn được), chưa xét Sức chứa */
export function slotBlockReason(store, dateStr, start) {
  if (!SLOTS.includes(start.slice(0, 5))) return 'Khung giờ không hợp lệ';
  if (!bookableDates().includes(dateStr)) return 'Chỉ đặt được cho hôm nay hoặc ngày mai';
  if (store.status === 'paused') return 'Cửa hàng đang tạm đóng';
  if (store.status === 'closed') return 'Cửa hàng đã ngừng hoạt động';
  const minutesLeft = (combine(dateStr, start) - now()) / 60000;
  if (minutesLeft < ORDER_LEAD_MINUTES) return `Đã qua hạn đặt (phải đặt trước ${ORDER_LEAD_MINUTES} phút)`;
  return null;
}

/** Số Đơn hàng đang chiếm Sức chứa của một khung (mọi trạng thái trừ Đã hủy) */
export async function usedCapacity(db, storeId, dateStr, start) {
  const [rows] = await db.query(
    "SELECT COUNT(*) AS c FROM orders WHERE store_id=? AND delivery_date=? AND slot_start=? AND status<>'cancelled'",
    [storeId, dateStr, start.length === 5 ? `${start}:00` : start],
  );
  return rows[0].c;
}

/** Danh sách khung của một Cửa hàng cho hôm nay và ngày mai */
export async function listSlots(db, store) {
  const dates = bookableDates();
  const [rows] = await db.query(
    `SELECT delivery_date AS d, TIME_FORMAT(slot_start,'%H:%i') AS s, COUNT(*) AS c
       FROM orders WHERE store_id=? AND delivery_date IN (?,?) AND status<>'cancelled'
      GROUP BY delivery_date, slot_start`,
    [store.id, dates[0], dates[1]],
  );
  const used = new Map(rows.map((r) => [`${r.d}|${r.s}`, r.c]));
  return dates.map((date, i) => ({
    date,
    label: i === 0 ? 'Hôm nay' : 'Ngày mai',
    slots: SLOTS.map((start) => {
      const u = used.get(`${date}|${start}`) || 0;
      let reason = slotBlockReason(store, date, start);
      if (!reason && u >= store.slot_capacity) reason = 'Đã kín chỗ';
      return { start, end: slotEnd(start), label: slotLabel(start), used: u, capacity: store.slot_capacity, available: !reason, reason };
    }),
  }));
}
