export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
export const bad = (msg) => new HttpError(400, msg);
export const forbidden = (msg = 'Bạn không có quyền thực hiện thao tác này') => new HttpError(403, msg);
export const notFound = (msg = 'Không tìm thấy dữ liệu') => new HttpError(404, msg);
export const conflict = (msg) => new HttpError(409, msg);

/** Bọc handler async để lỗi đi về middleware xử lý lỗi */
export const ah = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

export function int(v, name = 'giá trị') {
  const n = Number(v);
  if (!Number.isInteger(n)) throw bad(`${name} không hợp lệ`);
  return n;
}

export function str(v, name, { min = 1, max = 255, optional = false } = {}) {
  const s = (v ?? '').toString().trim();
  if (!s) {
    if (optional) return '';
    throw bad(`Vui lòng nhập ${name}`);
  }
  if (s.length < min) throw bad(`${name} phải có ít nhất ${min} ký tự`);
  if (s.length > max) throw bad(`${name} tối đa ${max} ký tự`);
  return s;
}

export const PHONE_RE = /^0\d{9}$/;
export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function phone(v, name = 'số điện thoại') {
  const s = str(v, name).replace(/[\s.]/g, '');
  if (!PHONE_RE.test(s)) throw bad(`${name[0].toUpperCase() + name.slice(1)} phải gồm 10 số, bắt đầu bằng 0`);
  return s;
}
