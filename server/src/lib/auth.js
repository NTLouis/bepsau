import jwt from 'jsonwebtoken';
import { randomBytes } from 'node:crypto';
import { one, onRailway } from '../db/pool.js';
import { HttpError, forbidden } from './http.js';

const SECRET = process.env.JWT_SECRET || (onRailway ? randomBytes(32).toString('hex') : 'bepsau-dev-secret');

export function signToken(user) {
  return jwt.sign({ id: user.id, role: user.role }, SECRET, { expiresIn: '7d' });
}

export function verifyToken(token) {
  try {
    return jwt.verify(token, SECRET);
  } catch {
    return null;
  }
}

export async function loadUser(id) {
  return one(
    `SELECT u.id, u.role, u.full_name, u.phone, u.email, u.store_id, u.is_locked, u.order_blocked,
            s.name AS store_name
       FROM users u LEFT JOIN stores s ON s.id = u.store_id WHERE u.id = ?`,
    [id],
  );
}

/** Đọc token nếu có; gắn req.user (hoặc null) */
export async function optionalAuth(req, _res, next) {
  try {
    const h = req.headers.authorization || '';
    const payload = h.startsWith('Bearer ') ? verifyToken(h.slice(7)) : null;
    req.user = payload ? await loadUser(payload.id) : null;
    if (req.user && req.user.is_locked) req.user = null;
    next();
  } catch (e) {
    next(e);
  }
}

/** Bắt buộc đăng nhập, tùy chọn giới hạn vai trò */
export function requireAuth(...roles) {
  return (req, _res, next) => {
    if (!req.user) return next(new HttpError(401, 'Vui lòng đăng nhập'));
    if (roles.length && !roles.includes(req.user.role)) return next(forbidden());
    next();
  };
}
