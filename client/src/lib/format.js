const NUM = new Intl.NumberFormat('vi-VN');
const DATE = new Intl.DateTimeFormat('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' });
const TIME = new Intl.DateTimeFormat('vi-VN', { hour: '2-digit', minute: '2-digit', hour12: false });
/** Chuỗi "YYYY-MM-DD HH:MM:SS" của máy chủ là giờ Việt Nam; đọc như giờ địa phương */
const parse = (s) => { const [d, t = '00:00:00'] = String(s).replace('T', ' ').split(' '); const [y, m, dd] = d.split('-').map(Number); const [h, mi, se = 0] = t.split(':').map((x) => parseInt(x, 10) || 0); return new Date(y, m - 1, dd, h, mi, se); };

export const money = (n) => `${NUM.format(Number(n || 0))}đ`;
export const dateVN = (s) => (s ? DATE.format(parse(s)) : '');
export const timeVN = (s) => (s ? TIME.format(parse(s)) : '');
export const dateTimeVN = (s) => (s ? `${timeVN(s)} ${dateVN(s)}` : '');

export const STATUS = {
  pending: { label: 'Chờ xác nhận', tone: 'warn' },
  preparing: { label: 'Đang chuẩn bị', tone: 'info' },
  ready: { label: 'Chờ giao', tone: 'violet' },
  delivering: { label: 'Đang giao', tone: 'info' },
  delivered: { label: 'Đã giao', tone: 'ok' },
  cancelled: { label: 'Đã hủy', tone: 'muted' },
  failed: { label: 'Giao thất bại', tone: 'err' },
};

export const ROLE = { customer: 'Khách hàng', kitchen: 'Nhân viên bếp', shipper: 'Shipper', admin: 'Quản trị viên' };

export const STORE_STATUS = { open: 'Đang mở', paused: 'Tạm đóng', closed: 'Ngừng hoạt động' };

export const GROUP_STATUS = { open: 'Đang chọn món', locked: 'Đã khóa', placed: 'Đã đặt', expired: 'Hết hạn', cancelled: 'Đã hủy' };

/** Thời gian còn lại dạng "12 phút" / "1 giờ 5 phút"; âm → null */
export function remaining(targetStr, nowStr) {
  const ms = new Date(targetStr.replace(' ', 'T')) - new Date(nowStr.replace(' ', 'T'));
  if (ms <= 0) return null;
  const m = Math.ceil(ms / 60000);
  return m >= 60 ? `${Math.floor(m / 60)} giờ ${m % 60} phút` : `${m} phút`;
}

export function memberKey(userId) {
  const key = `bs_member_key:${userId || 'guest'}`;
  let k = sessionStorage.getItem(key);
  if (!k) {
    k = Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join('');
    sessionStorage.setItem(key, k);
  }
  return k;
}
