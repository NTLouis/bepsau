import { Router } from 'express';
import { q, one } from '../db/pool.js';
import { requireAuth } from '../lib/auth.js';
import { ah } from '../lib/http.js';

const r = Router();
r.use(requireAuth());

r.get('/', ah(async (req, res) => {
  const items = await q('SELECT * FROM notifications WHERE user_id=? ORDER BY id DESC LIMIT 50', [req.user.id]);
  const { c } = await one('SELECT COUNT(*) c FROM notifications WHERE user_id=? AND is_read=0', [req.user.id]);
  res.json({ items, unread: c });
}));
r.post('/read-all', ah(async (req, res) => {
  await q('UPDATE notifications SET is_read=1 WHERE user_id=?', [req.user.id]);
  res.json({ ok: true });
}));
r.post('/:id/read', ah(async (req, res) => {
  await q('UPDATE notifications SET is_read=1 WHERE id=? AND user_id=?', [req.params.id, req.user.id]);
  res.json({ ok: true });
}));
export default r;
