import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { q, one } from '../db/pool.js';
import { sqlDateTime } from '../lib/clock.js';
import { signToken, requireAuth, loadUser } from '../lib/auth.js';
import { ah, bad, conflict, notFound, str, phone, EMAIL_RE, HttpError } from '../lib/http.js';

const r = Router();

const publicUser = (u) => ({
  id: u.id, role: u.role, fullName: u.full_name, phone: u.phone, email: u.email,
  storeId: u.store_id, storeName: u.store_name || null, orderBlocked: !!u.order_blocked,
});

// Đăng ký: chỉ Khách hàng tự đăng ký
r.post('/register', ah(async (req, res) => {
  const fullName = str(req.body.fullName, 'họ tên', { min: 2, max: 100 });
  const ph = phone(req.body.phone);
  const email = (req.body.email || '').trim().toLowerCase() || null;
  if (email && !EMAIL_RE.test(email)) throw bad('Email không đúng định dạng');
  const password = String(req.body.password || '');
  if (password.length < 6) throw bad('Mật khẩu phải có ít nhất 6 ký tự');
  if (await one('SELECT id FROM users WHERE phone=?', [ph])) throw conflict('Số điện thoại đã được đăng ký');
  if (email && (await one('SELECT id FROM users WHERE email=?', [email]))) throw conflict('Email đã được đăng ký');
  const hash = await bcrypt.hash(password, 10);
  const result = await q('INSERT INTO users (role, full_name, phone, email, password_hash, created_at) VALUES (?,?,?,?,?,?)',
    ['customer', fullName, ph, email, hash, sqlDateTime()]);
  const u = await loadUser(result.insertId);
  res.status(201).json({ token: signToken(u), user: publicUser(u) });
}));

// Đăng nhập bằng SĐT hoặc email
r.post('/login', ah(async (req, res) => {
  const login = str(req.body.login, 'số điện thoại hoặc email').toLowerCase();
  const row = await one('SELECT id, password_hash, is_locked FROM users WHERE phone=? OR email=?', [login.replace(/[\s.]/g, ''), login]);
  if (!row || !(await bcrypt.compare(String(req.body.password || ''), row.password_hash))) {
    throw new HttpError(401, 'Sai số điện thoại/email hoặc mật khẩu');
  }
  if (row.is_locked) throw new HttpError(403, 'Tài khoản đã bị khóa. Vui lòng liên hệ Quản trị viên.');
  const u = await loadUser(row.id);
  res.json({ token: signToken(u), user: publicUser(u) });
}));

r.get('/me', requireAuth(), ah(async (req, res) => res.json({ user: publicUser(req.user) })));

r.put('/me', requireAuth(), ah(async (req, res) => {
  const fullName = str(req.body.fullName, 'họ tên', { min: 2, max: 100 });
  const email = (req.body.email || '').trim().toLowerCase() || null;
  if (email && !EMAIL_RE.test(email)) throw bad('Email không đúng định dạng');
  if (email && (await one('SELECT id FROM users WHERE email=? AND id<>?', [email, req.user.id]))) throw conflict('Email đã được dùng');
  await q('UPDATE users SET full_name=?, email=? WHERE id=?', [fullName, email, req.user.id]);
  res.json({ user: publicUser(await loadUser(req.user.id)) });
}));

r.post('/change-password', requireAuth(), ah(async (req, res) => {
  const row = await one('SELECT password_hash FROM users WHERE id=?', [req.user.id]);
  if (!(await bcrypt.compare(String(req.body.oldPassword || ''), row.password_hash))) throw bad('Mật khẩu hiện tại không đúng');
  const pw = String(req.body.newPassword || '');
  if (pw.length < 6) throw bad('Mật khẩu mới phải có ít nhất 6 ký tự');
  await q('UPDATE users SET password_hash=? WHERE id=?', [await bcrypt.hash(pw, 10), req.user.id]);
  res.json({ ok: true });
}));

// ----- Địa chỉ giao của Khách hàng -----
r.get('/addresses', requireAuth('customer'), ah(async (req, res) => {
  res.json(await q(`SELECT a.*, w.name AS ward_name FROM addresses a JOIN wards w ON w.id=a.ward_id
                    WHERE a.user_id=? ORDER BY a.is_default DESC, a.id`, [req.user.id]));
}));

async function readAddress(body) {
  const wardId = Number(body.wardId);
  if (!(await one('SELECT id FROM wards WHERE id=?', [wardId]))) throw bad('Vui lòng chọn phường');
  return {
    label: str(body.label, 'tên gợi nhớ', { max: 40, optional: true }) || 'Địa chỉ',
    recipientName: str(body.recipientName, 'tên người nhận', { min: 2, max: 100 }),
    recipientPhone: phone(body.recipientPhone, 'số điện thoại người nhận'),
    street: str(body.street, 'số nhà, tòa nhà, đường', { min: 5 }),
    wardId,
    isDefault: !!body.isDefault,
  };
}

r.post('/addresses', requireAuth('customer'), ah(async (req, res) => {
  const a = await readAddress(req.body);
  const count = (await one('SELECT COUNT(*) c FROM addresses WHERE user_id=?', [req.user.id])).c;
  const def = a.isDefault || count === 0;
  if (def) await q('UPDATE addresses SET is_default=0 WHERE user_id=?', [req.user.id]);
  const result = await q('INSERT INTO addresses (user_id, label, recipient_name, recipient_phone, street, ward_id, is_default) VALUES (?,?,?,?,?,?,?)',
    [req.user.id, a.label, a.recipientName, a.recipientPhone, a.street, a.wardId, def ? 1 : 0]);
  res.status(201).json({ id: result.insertId });
}));

r.put('/addresses/:id', requireAuth('customer'), ah(async (req, res) => {
  const cur = await one('SELECT * FROM addresses WHERE id=? AND user_id=?', [req.params.id, req.user.id]);
  if (!cur) throw notFound();
  const a = await readAddress(req.body);
  if (a.isDefault) await q('UPDATE addresses SET is_default=0 WHERE user_id=?', [req.user.id]);
  await q('UPDATE addresses SET label=?, recipient_name=?, recipient_phone=?, street=?, ward_id=?, is_default=? WHERE id=?',
    [a.label, a.recipientName, a.recipientPhone, a.street, a.wardId, a.isDefault || cur.is_default ? 1 : 0, cur.id]);
  res.json({ ok: true });
}));

r.delete('/addresses/:id', requireAuth('customer'), ah(async (req, res) => {
  const cur = await one('SELECT * FROM addresses WHERE id=? AND user_id=?', [req.params.id, req.user.id]);
  if (!cur) throw notFound();
  await q('DELETE FROM addresses WHERE id=?', [cur.id]);
  if (cur.is_default) await q('UPDATE addresses SET is_default=1 WHERE user_id=? ORDER BY id LIMIT 1', [req.user.id]);
  res.json({ ok: true });
}));

export { publicUser };
export default r;
