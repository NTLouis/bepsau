// Kiểm thử các quy tắc nghiệp vụ Bếp Sáu qua API.
// Chạy npm test từ thư mục bepsau để dùng máy chủ và CSDL tạm riêng.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';

const BASE = process.env.API_URL;
let today; let tomorrow;
const T = {}; // token theo vai trò

async function call(path, { method = 'GET', body, token } = {}) {
  const res = await fetch(BASE + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, body: await res.json().catch(() => ({})) };
}
const login = async (l, p = '123456') => (await call('/auth/login', { method: 'POST', body: { login: l, password: p } })).body.token;
const setClock = (at) => call('/admin/clock', { method: 'POST', token: T.admin, body: { at } });
const addMinutes = (m) => call('/admin/clock', { method: 'POST', token: T.admin, body: { addMinutes: m } });
const status = (id, to, token, extra = {}) => call(`/orders/${id}/status`, { method: 'POST', token, body: { to, ...extra } });

const ADDR = { recipientName: 'Nguyễn Văn Khách', recipientPhone: '0912345678', street: 'Tầng 5, 175 Xuân Thủy', wardId: 1 }; // phường Cầu Giấy
const order = (token, over = {}) => call('/orders', { method: 'POST', token, body: { storeId: 1, deliveryDate: today, slotStart: '12:30', ...ADDR, items: [{ dishId: 1, quantity: 1 }], ...over } });

before(async () => {
  assert.match(BASE || '', /^http:\/\/(127\.0\.0\.1|localhost):\d+\/api$/, 'Chạy npm test từ thư mục bepsau để tạo máy chủ kiểm thử');
  const cfg = (await call('/config')).body;
  assert.equal(cfg.testMode, true, 'Chỉ chạy trên máy chủ dùng CSDL kiểm thử');
  T.admin = await login('admin@bepsau.vn', 'admin123');
  assert.ok(T.admin, 'Không đăng nhập được Quản trị viên trên máy chủ kiểm thử');
  today = cfg.clock.now.slice(0, 10);
  await setClock(`${today} 10:15`);
  const d = new Date(`${today}T00:00:00`); d.setDate(d.getDate() + 1);
  tomorrow = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  T.khach = await login('0912345678');
  T.lan = await login('0987654321');
  T.quan = await login('0977000111');
  T.bep1 = await login('bep.caugiay@bepsau.vn');
  T.bep2 = await login('bep.dongda@bepsau.vn');
  T.ship1 = await login('ship.caugiay@bepsau.vn');
});

after(async () => {
  if (T.admin && today) await setClock(`${today} 10:15`);
});

test('TC01 Đăng ký trùng số điện thoại bị từ chối', async () => {
  const r = await call('/auth/register', { method: 'POST', body: { fullName: 'Người Trùng', phone: '0912345678', password: '123456' } });
  assert.equal(r.status, 409);
});

test('TC02 Đăng nhập sai mật khẩu bị từ chối', async () => {
  assert.equal((await call('/auth/login', { method: 'POST', body: { login: '0912345678', password: 'sai' } })).status, 401);
});

test('TC03 Khách hàng không gọi được API quản trị', async () => {
  assert.equal((await call('/admin/stats', { token: T.khach })).status, 403);
});

test('TC04 Đơn dưới 30.000đ bị chặn', async () => {
  const r = await order(T.khach, { items: [{ dishId: 13, quantity: 1 }] }); // Cơm thêm 5.000đ
  assert.equal(r.status, 400);
  assert.match(r.body.error, /tối thiểu/);
});

test('TC05 Khung giờ đặt trễ hơn 45 phút trước giờ bắt đầu bị chặn', async () => {
  const r = await order(T.khach, { slotStart: '10:30' });
  assert.equal(r.status, 400);
  assert.match(r.body.error, /hạn đặt/);
});

test('TC06 Địa chỉ ngoài Khu vực giao bị chặn', async () => {
  const wards = (await call('/wards')).body;
  const haDong = wards.find((w) => w.name === 'Hà Đông');
  const r = await order(T.khach, { wardId: haDong.id });
  assert.equal(r.status, 400);
  assert.match(r.body.error, /khu vực giao/);
});

test('TC07 Món Tạm hết không đặt được; Nhân viên bếp bật/tắt được', async () => {
  assert.equal((await post(T.bep1, '/kitchen/menu/2/sold-out', { soldOut: true })).status, 200);
  const r = await order(T.khach, { items: [{ dishId: 2, quantity: 1 }] });
  assert.equal(r.status, 400);
  assert.match(r.body.error, /tạm hết/);
  await post(T.bep1, '/kitchen/menu/2/sold-out', { soldOut: false });
});

test('TC08 Miễn phí giao xét trên Tạm tính trước khi trừ Mã giảm giá', async () => {
  const q = await call('/orders/quote', { method: 'POST', token: T.khach, body: { storeId: 1, items: [{ dishId: 3, quantity: 3 }], voucherCode: 'CHAOBAN' } }); // 177.000đ
  assert.equal(q.body.subtotal, 177000);
  assert.equal(q.body.discount, 30000); // 20% nhưng trần 30.000đ
  assert.equal(q.body.deliveryFee, 0);
  assert.equal(q.body.total, 147000);
});

let voucherOrderId;
test('TC09 Mỗi khách chỉ dùng một Mã giảm giá một lần', async () => {
  const r = await order(T.khach, { voucherCode: 'TRUA10', items: [{ dishId: 1, quantity: 2 }] });
  assert.equal(r.status, 201);
  voucherOrderId = r.body.id;
  const again = await call('/orders/quote', { method: 'POST', token: T.khach, body: { storeId: 1, items: [{ dishId: 1, quantity: 2 }], voucherCode: 'TRUA10' } });
  assert.match(again.body.voucherError, /đã dùng/);
});

test('TC10 Khách hủy đơn Chờ xác nhận thì được trả lại lượt dùng mã', async () => {
  assert.equal((await status(voucherOrderId, 'cancelled', T.khach)).status, 200);
  const q = await call('/orders/quote', { method: 'POST', token: T.khach, body: { storeId: 1, items: [{ dishId: 1, quantity: 2 }], voucherCode: 'TRUA10' } });
  assert.equal(q.body.voucherError, null);
});

let flowId;
test('TC11 Đi đủ vòng đời: bếp xác nhận → chờ giao → shipper nhận → đã giao', async () => {
  flowId = (await order(T.khach)).body.id;
  assert.equal((await status(flowId, 'delivering', T.ship1)).status, 409, 'Shipper không được nhận đơn chưa Chờ giao');
  assert.equal((await status(flowId, 'preparing', T.bep1)).status, 200);
  assert.equal((await status(flowId, 'cancelled', T.khach)).status, 403, 'Khách không hủy được khi bếp đã nấu');
  assert.equal((await status(flowId, 'ready', T.bep1)).status, 200);
  assert.equal((await status(flowId, 'delivering', T.ship1)).status, 200);
  assert.equal((await status(flowId, 'delivered', T.ship1)).status, 200);
  const d = (await call(`/orders/${flowId}`, { token: T.khach })).body;
  assert.deepEqual(d.events.map((e) => e.to_status), ['pending', 'preparing', 'ready', 'delivering', 'delivered']);
});

test('TC12 Nhân viên bếp cửa hàng khác không xem, không xử lý được đơn', async () => {
  const id = (await order(T.lan, { recipientName: 'Trần Thị Lan', recipientPhone: '0987654321' })).body.id;
  assert.equal((await call(`/orders/${id}`, { token: T.bep2 })).status, 404);
  assert.equal((await status(id, 'preparing', T.bep2)).status, 403);
});

test('TC13 Bếp hủy đơn phải ghi lý do', async () => {
  const id = (await order(T.lan, { recipientName: 'Trần Thị Lan', recipientPhone: '0987654321' })).body.id;
  assert.equal((await status(id, 'cancelled', T.bep1)).status, 400);
  assert.equal((await status(id, 'cancelled', T.bep1, { reason: 'Hết nguyên liệu' })).status, 200);
});

test('TC14 Sức chứa: khung đã kín thì không đặt được', async () => {
  const stores = (await call('/admin/stores', { token: T.admin })).body;
  const s = stores.find((x) => x.id === 1);
  const slots = (await call('/stores/1/slots')).body;
  const used = slots[1].slots.find((x) => x.start === '13:00').used; // ngày mai 13:00
  const body = { name: s.name, address: s.address, phone: s.phone, deliveryFee: s.delivery_fee, slotCapacity: used + 1, wardIds: s.wards.map((w) => w.id) };
  await call('/admin/stores/1', { method: 'PUT', token: T.admin, body });
  assert.equal((await order(T.khach, { deliveryDate: tomorrow, slotStart: '13:00' })).status, 201);
  const full = await order(T.lan, { deliveryDate: tomorrow, slotStart: '13:00', recipientName: 'Trần Thị Lan', recipientPhone: '0987654321' });
  assert.equal(full.status, 409);
  await call('/admin/stores/1', { method: 'PUT', token: T.admin, body: { ...body, slotCapacity: s.slot_capacity } });
});

test('TC15 Không tạm đóng được Cửa hàng còn đơn chưa kết thúc', async () => {
  const r = await call('/admin/stores/1/status', { method: 'POST', token: T.admin, body: { status: 'paused' } });
  assert.equal(r.status, 409);
});

test('TC16 Không xóa được Món đã có đơn, không xóa Nhóm món còn món', async () => {
  assert.equal((await call('/admin/dishes/1', { method: 'DELETE', token: T.admin })).status, 409);
  assert.equal((await call('/admin/categories/1', { method: 'DELETE', token: T.admin })).status, 409);
});

test('TC17 Đơn nhóm: thành viên chọn món không cần tài khoản, khóa thì không sửa được, đặt thành một Đơn hàng', async () => {
  const g = await call('/groups', { method: 'POST', token: T.khach, body: { title: 'Phòng IT', storeId: 1, deliveryDate: today, slotStart: '13:00', ...ADDR } });
  assert.equal(g.status, 201);
  const tk = g.body.token;
  const put = (memberKey, memberName, dishId, quantity) => call(`/groups/${tk}/items`, { method: 'PUT', body: { memberKey, memberName, dishId, quantity } });
  assert.equal((await put('k-an', 'An', 1, 1)).status, 200);
  assert.equal((await put('k-binh', 'Bình', 6, 2)).status, 200);
  assert.equal((await call(`/groups/${tk}/lock`, { method: 'POST', token: T.lan })).status, 403, 'Chỉ Trưởng nhóm được khóa');
  assert.equal((await call(`/groups/${tk}/lock`, { method: 'POST', token: T.khach })).status, 200);
  assert.equal((await put('k-chi', 'Chi', 1, 1)).status, 409);
  const placed = await call(`/groups/${tk}/place`, { method: 'POST', token: T.khach, body: {} });
  assert.equal(placed.status, 201);
  const d = (await call(`/orders/${placed.body.id}`, { token: T.khach })).body;
  assert.deepEqual([...new Set(d.items.map((i) => i.eater_name))].sort(), ['An', 'Bình']);
  assert.equal(d.subtotal, 45000 + 2 * 45000);
});

test('TC18 Đơn quá Hạn xác nhận bị Hệ thống tự hủy', async () => {
  const id = (await order(T.lan, { slotStart: '11:30', recipientName: 'Trần Thị Lan', recipientPhone: '0987654321' })).body.id;
  await addMinutes(46); // 10:15 → 11:01, quá hạn 11:00
  const d = (await call(`/orders/${id}`, { token: T.lan })).body;
  assert.equal(d.status, 'cancelled');
  assert.equal(d.events.at(-1).actor_label, 'Hệ thống');
  await setClock(`${today} 10:15`);
});

test('TC19 Khách không nhận hàng lần thứ 3 trong 30 ngày bị Chặn đặt hàng', async () => {
  const addr = { recipientName: 'Lê Minh Quân', recipientPhone: '0977000111', street: 'Tầng 4, toà HH Văn Quán', wardId: 1 };
  const id = (await order(T.quan, addr)).body.id;
  await status(id, 'preparing', T.bep1);
  await status(id, 'ready', T.bep1);
  await status(id, 'delivering', T.ship1);
  assert.equal((await status(id, 'failed', T.ship1)).status, 400, 'Phải chọn lý do');
  const r = await status(id, 'failed', T.ship1, { failReason: 'customer_refused' });
  assert.equal(r.body.blocked, true);
  const again = await order(T.quan, addr);
  assert.equal(again.status, 403);
  const users = (await call('/admin/users?q=0977000111', { token: T.admin })).body;
  await call(`/admin/users/${users[0].id}/unblock`, { method: 'POST', token: T.admin });
  assert.equal((await order(T.quan, addr)).status, 201);
});

test('TC20 Chỉ đánh giá được đơn Đã giao và trong 3 ngày', async () => {
  const pending = (await order(T.khach)).body.id;
  assert.equal((await call(`/orders/${pending}/reviews`, { method: 'POST', token: T.khach, body: { dishId: 1, rating: 5 } })).status, 400);
  assert.equal((await call(`/orders/${flowId}/reviews`, { method: 'POST', token: T.khach, body: { dishId: 1, rating: 4, comment: 'Ngon' } })).status, 200);
  await addMinutes(60 * 24 * 3 + 60);
  assert.equal((await call(`/orders/${flowId}/reviews`, { method: 'POST', token: T.khach, body: { dishId: 1, rating: 5 } })).status, 403);
  await setClock(`${today} 10:15`);
});

test('TC21 Tài khoản bị khóa không đăng nhập được', async () => {
  const users = (await call('/admin/users?q=0987654321', { token: T.admin })).body;
  await call(`/admin/users/${users[0].id}/lock`, { method: 'POST', token: T.admin, body: { locked: true } });
  assert.equal((await call('/auth/login', { method: 'POST', body: { login: '0987654321', password: '123456' } })).status, 403);
  await call(`/admin/users/${users[0].id}/lock`, { method: 'POST', token: T.admin, body: { locked: false } });
});

function post(token, path, body) { return call(path, { method: 'POST', token, body }); }

test('TC22 Giá thay đổi sau khi báo giá phải được khách xác nhận lại', async () => {
  const items = [{ dishId: 2, quantity: 2 }];
  const quote = await post(T.khach, '/orders/quote', { storeId: 1, items, voucherCode: 'CHAOBAN' });
  assert.equal(quote.body.total, 95000);
  const stale = await order(T.khach, { items, expectedTotal: quote.body.total });
  assert.equal(stale.status, 409);
  assert.match(stale.body.error, /Tổng thanh toán/);
  const placed = await order(T.khach, { items, expectedTotal: quote.body.total, voucherCode: 'CHAOBAN' });
  assert.equal(placed.status, 201);
  const detail = await call('/orders/' + placed.body.id, { token: T.khach });
  assert.equal(detail.body.total, quote.body.total);
  await status(placed.body.id, 'cancelled', T.khach);
});

test('TC23 Không giao đơn trước ngày hẹn, nhận được khi Giờ demo sang ngày hẹn', async () => {
  const { body: o } = await order(T.khach, { deliveryDate: tomorrow });
  assert.equal((await status(o.id, 'preparing', T.bep1)).status, 200);
  assert.equal((await status(o.id, 'ready', T.bep1)).status, 200);
  try {
    assert.equal((await status(o.id, 'delivering', T.ship1)).status, 409);
    await setClock(`${tomorrow} 10:15`);
    assert.equal((await status(o.id, 'delivering', T.ship1)).status, 200);
    await setClock(`${today} 10:15`);
    assert.equal((await status(o.id, 'delivered', T.ship1)).status, 409);
    await setClock(`${tomorrow} 10:15`);
    assert.equal((await status(o.id, 'delivered', T.ship1)).status, 200);
  } finally {
    await setClock(`${today} 10:15`);
  }
});
