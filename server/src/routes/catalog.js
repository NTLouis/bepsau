// Dữ liệu công khai: phường, cửa hàng, thực đơn, khung giờ, đánh giá món
import { Router } from 'express';
import { q, one, pool, DB_CONFIG, onRailway } from '../db/pool.js';
import { ah, notFound } from '../lib/http.js';
import { listSlots } from '../lib/slots.js';
import { clockInfo } from '../lib/clock.js';
import { MIN_SUBTOTAL, FREE_SHIP_SUBTOTAL, FAIL_REASONS, STATUS_LABEL, SLOTS, ORDER_LEAD_MINUTES } from '../lib/rules.js';

const r = Router();

r.get('/config', (_req, res) => res.json({
  sharedDemo: onRailway,
  testMode: /^bepsau_test_[a-z0-9_]+$/.test(DB_CONFIG.database),
  clock: clockInfo(), minSubtotal: MIN_SUBTOTAL, freeShipSubtotal: FREE_SHIP_SUBTOTAL,
  failReasons: FAIL_REASONS, statusLabel: STATUS_LABEL, slots: SLOTS, orderLeadMinutes: ORDER_LEAD_MINUTES,
}));

r.get('/wards', ah(async (_req, res) => res.json(await q('SELECT * FROM wards ORDER BY name'))));

// Cửa hàng; ?wardId= chỉ lấy Cửa hàng có giao tới phường đó
r.get('/stores', ah(async (req, res) => {
  const wardId = req.query.wardId ? Number(req.query.wardId) : null;
  const stores = await q(
    `SELECT s.*, GROUP_CONCAT(w.name ORDER BY w.name SEPARATOR ', ') AS ward_names
       FROM stores s LEFT JOIN store_wards sw ON sw.store_id=s.id LEFT JOIN wards w ON w.id=sw.ward_id
      WHERE s.status <> 'closed' ${wardId ? 'AND s.id IN (SELECT store_id FROM store_wards WHERE ward_id=?)' : ''}
      GROUP BY s.id ORDER BY s.id`,
    wardId ? [wardId] : [],
  );
  res.json(stores);
}));

r.get('/categories', ah(async (_req, res) => res.json(await q('SELECT * FROM categories ORDER BY sort_order, id'))));

const ratingJoin = `LEFT JOIN (SELECT dish_id, ROUND(AVG(rating),1) AS rating, COUNT(*) AS rating_count
                                 FROM reviews WHERE is_hidden=0 GROUP BY dish_id) rv ON rv.dish_id=d.id`;

// Thực đơn của một Cửa hàng
r.get('/stores/:id/menu', ah(async (req, res) => {
  const store = await one('SELECT * FROM stores WHERE id=?', [req.params.id]);
  if (!store || store.status === 'closed') throw notFound('Không tìm thấy cửa hàng');
  const dishes = await q(
    `SELECT d.id, d.category_id, d.name, d.price, d.unit, d.description, d.emoji, d.color, d.image,
            sd.is_sold_out, COALESCE(rv.rating, 0) AS rating, COALESCE(rv.rating_count, 0) AS rating_count
       FROM store_dishes sd JOIN dishes d ON d.id=sd.dish_id ${ratingJoin}
      WHERE sd.store_id=? AND d.is_discontinued=0 ORDER BY d.category_id, d.id`,
    [store.id],
  );
  const wards = await q('SELECT w.* FROM store_wards sw JOIN wards w ON w.id=sw.ward_id WHERE sw.store_id=? ORDER BY w.name', [store.id]);
  res.json({ store, dishes, wards });
}));

r.get('/stores/:id/slots', ah(async (req, res) => {
  const store = await one('SELECT * FROM stores WHERE id=?', [req.params.id]);
  if (!store) throw notFound('Không tìm thấy cửa hàng');
  res.json(await listSlots(pool, store));
}));

r.get('/dishes/:id', ah(async (req, res) => {
  const dish = await one(
    `SELECT d.*, c.name AS category_name, COALESCE(rv.rating,0) AS rating, COALESCE(rv.rating_count,0) AS rating_count
       FROM dishes d JOIN categories c ON c.id=d.category_id ${ratingJoin} WHERE d.id=?`, [req.params.id]);
  if (!dish) throw notFound('Không tìm thấy món');
  const reviews = await q(
    `SELECT r.rating, r.comment, r.updated_at, u.full_name FROM reviews r JOIN users u ON u.id=r.user_id
      WHERE r.dish_id=? AND r.is_hidden=0 ORDER BY r.updated_at DESC LIMIT 20`, [dish.id]);
  const dist = await q('SELECT rating, COUNT(*) AS n FROM reviews WHERE dish_id=? AND is_hidden=0 GROUP BY rating', [dish.id]);
  res.json({ dish, reviews, distribution: dist });
}));

export default r;
