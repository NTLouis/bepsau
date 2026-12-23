// Cập nhật tức thời qua Socket.IO.
// Phòng: user:<id>, store:<id>:kitchen, store:<id>:shipper, admin, group:<token>
import { Server } from 'socket.io';
import { verifyToken, loadUser } from './auth.js';

let io = null;

export function initRealtime(httpServer) {
  io = new Server(httpServer, { cors: { origin: true } });
  io.on('connection', async (socket) => {
    socket.on('group:join', (token) => typeof token === 'string' && socket.join(`group:${token}`));
    socket.on('group:leave', (token) => typeof token === 'string' && socket.leave(`group:${token}`));
    const payload = verifyToken(socket.handshake.auth?.token || '');
    if (payload) {
      const u = await loadUser(payload.id);
      if (u && !u.is_locked) {
        socket.join(`user:${u.id}`);
        if (u.role === 'admin') socket.join('admin');
        if (u.role === 'kitchen' && u.store_id) socket.join(`store:${u.store_id}:kitchen`);
        if (u.role === 'shipper' && u.store_id) socket.join(`store:${u.store_id}:shipper`);
      }
    }
  });
  return io;
}

export function emit(rooms, event, data = {}) {
  if (!io) return;
  const list = Array.isArray(rooms) ? rooms : [rooms];
  list.filter(Boolean).forEach((r) => io.to(r).emit(event, data));
}

/** Báo cho mọi bên liên quan rằng một Đơn hàng vừa thay đổi */
export function emitOrder(order, extra = {}) {
  emit(
    [`user:${order.customer_id}`, `store:${order.store_id}:kitchen`, `store:${order.store_id}:shipper`, 'admin'],
    'order:changed',
    { id: order.id, code: order.code, status: order.status, storeId: order.store_id, ...extra },
  );
}

export function emitAll(event, data = {}) {
  if (io) io.emit(event, data);
}
