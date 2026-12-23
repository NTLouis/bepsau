// Chạy tuần tự trên máy chủ thử nghiệm có dữ liệu mẫu. Các ca này đổi Giờ demo và tạo đơn.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';

const base = process.env.API_URL;
let admin, customer, kitchen, shipper, today, originalClock;

async function request(path, token, body, method = body ? 'POST' : 'GET', expected = 200) {
  const result = await fetch(base + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
    body: JSON.stringify(body),
  });
  const data = await result.json();
  assert.equal(result.status, expected, `${method} ${path}: ${data.error || result.status}`);
  return data;
}

const login = async (login, password = '123456') => (await request('/auth/login', null, { login, password })).token;
const setTime = (at) => request('/admin/clock', admin, { at });

before(async () => {
  assert.ok(base, 'Cần đặt API_URL trỏ tới máy chủ thử nghiệm.');
  const cfg = await request('/config');
  assert.equal(cfg.testMode, true, 'Chỉ chạy trên CSDL thử nghiệm');
  today = cfg.clock.now.slice(0, 10);
  admin = await login('admin@bepsau.vn', 'admin123');
  customer = await login('0912345678');
  kitchen = await login('bep.caugiay@bepsau.vn');
  shipper = await login('ship.caugiay@bepsau.vn');
  originalClock = cfg.clock;
  await setTime(`${today} 10:15`);
});

after(async () => {
  if (originalClock) await request('/admin/clock', admin, originalClock.demo ? { at: originalClock.now.slice(0, 16) } : { reset: true });
});

async function dish(id) {
  const d = (await request('/admin/dishes', admin)).find((item) => item.id === id);
  return {
    name: d.name, price: d.price, categoryId: d.category_id, unit: d.unit,
    description: d.description, emoji: d.emoji, color: d.color, image: d.image,
    storeIds: d.stores.map((s) => s.storeId), isMain: !!d.is_main,
  };
}

test('Đổi giá mà giữ ảnh mẫu, không chấp nhận đường dẫn lạ', async (t) => {
  const original = await dish(1);
  assert.match(original.image, /^\/mon\//);
  const update = { ...original, price: original.price + 1000 };
  await request('/admin/dishes/1', admin, update, 'PUT');
  t.after(() => request('/admin/dishes/1', admin, original, 'PUT'));
  assert.deepEqual(await dish(1), update);
  await request('/admin/dishes/1', admin, { ...original, image: undefined }, 'PUT');
  assert.deepEqual(await dish(1), original);
  await request('/admin/dishes/1', admin, { ...update, image: '/mon/anh-khac.jpg' }, 'PUT', 400);
});

test('Quản trị viên có thể thay rồi bỏ ảnh đã tải lên', async (t) => {
  const source = await dish(1);
  const image = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
  const item = { ...source, name: 'Món thử ảnh', image: null, isMain: false };
  const { id } = await request('/admin/dishes', admin, item, 'POST', 201);
  t.after(() => request(`/admin/dishes/${id}`, admin, undefined, 'DELETE'));
  await request(`/admin/dishes/${id}`, admin, { ...item, image }, 'PUT');
  assert.deepEqual(await dish(id), { ...item, image });
  await request(`/admin/dishes/${id}`, admin, item, 'PUT');
  assert.deepEqual(await dish(id), item);
});

const status = (id, token, to, extra) => request(`/orders/${id}/status`, token, { to, ...extra });
const stats = (date) => request(`/admin/stats?from=${date}&to=${date}&storeId=1`, admin);

async function prepare(deliveryDate, buyer = customer) {
  const { id } = await request('/orders', buyer, {
    storeId: 1, deliveryDate, slotStart: '12:30', wardId: 1,
    recipientName: 'Khách thử', recipientPhone: '0912345678', street: '175 Xuân Thủy',
    items: [{ dishId: 1, quantity: 2 }, { dishId: 2, quantity: 1 }, { dishId: 17, quantity: 1 }],
  }, 'POST', 201);
  await status(id, kitchen, 'preparing');
  await status(id, kitchen, 'ready');
  return id;
}

test('Ba suất cơm và một nước ép tính ba suất chính theo phân loại lúc đặt', async (t) => {
  const before = await stats(today);
  const id = await prepare(today);
  await status(id, shipper, 'delivering');
  await status(id, shipper, 'delivered');
  const meal = await dish(1);
  t.after(() => request('/admin/dishes/1', admin, meal, 'PUT'));
  await request('/admin/dishes/1', admin, { ...meal, isMain: false }, 'PUT');
  const result = await stats(today);
  assert.equal(result.totals.portions - before.totals.portions, 3);
  assert.equal(result.daily[0].portions - (before.daily[0]?.portions ?? 0), 3);
  assert.equal(result.totals.revenue - before.totals.revenue, 172000);
  assert.equal((await dish(1)).isMain, false);
});

test('Shipper chỉ nhận được Đơn hàng từ ngày hẹn', async (t) => {
  const next = new Date(today);
  next.setUTCDate(next.getUTCDate() + 1);
  const tomorrow = next.toISOString().slice(0, 10);
  const id = await prepare(tomorrow);
  t.after(() => setTime(`${today} 10:15`));
  const waiting = async () => (await request('/shipper/board', shipper)).waiting.some((o) => o.id === id);
  await request(`/orders/${id}/status`, shipper, { to: 'delivering' }, 'POST', 409);
  assert.equal(await waiting(), false);
  await setTime(`${tomorrow} 10:15`);
  assert.equal(await waiting(), true);
});

test('Giao qua ngày, COD và doanh thu tính theo lúc thu tiền, có đối soát giao thất bại', async (t) => {
  const board = () => request('/shipper/board', shipper);
  const id = await prepare(today);
  const failed = await prepare(today);
  await status(id, shipper, 'delivering');
  await status(failed, shipper, 'delivering');
  const oldDay = await stats(today);
  t.after(() => setTime(`${today} 10:15`));
  const date = (await request('/admin/clock', admin, { addMinutes: 1440 })).now.slice(0, 10);
  const before = await board();
  const initial = await stats(date);
  const overall = () => request(`/admin/stats?from=${date}&to=${date}`, admin);
  const chain = await overall();
  await status(id, shipper, 'delivered');
  await status(failed, shipper, 'failed', { failReason: 'road_incident' });
  const result = await board();
  assert.equal(result.codTotal - before.codTotal, 172000);
  assert.equal(result.deliveredCount - before.deliveredCount, 1);
  assert.equal(result.done.length - before.done.length, 2);
  const [row] = await request(`/shipper/history?from=${date}&to=${date}`, shipper);
  assert.equal(row.d, date);
  assert.equal(row.cod, result.codTotal);
  assert.equal(row.failed, result.done.length - result.deliveredCount);
  const current = await stats(date);
  assert.equal(current.totals.revenue - initial.totals.revenue, 172000);
  assert.equal(current.byStore[0].revenue, current.totals.revenue);
  assert.equal(current.byStore[0].failed - initial.byStore[0].failed, 1);
  assert.equal(current.daily[0].revenue, current.totals.revenue);
  assert.equal(current.daily[0].portions - (initial.daily[0]?.portions ?? 0), 3);
  assert.ok(current.topDishes.some((x) => x.dish_id === 17));
  assert.equal((await overall()).totals.revenue - chain.totals.revenue, 172000);
  assert.equal((await stats(today)).totals.revenue, oldDay.totals.revenue);
  const listed = async (d) => (await request(`/admin/orders?date=${d}&status=delivered`, admin)).some((o) => o.id === id);
  assert.equal(await listed(today), false);
  assert.equal(await listed(date), true);
});

async function refusalFixture(phone) {
  const { token } = await request('/auth/register', null, {
    fullName: 'Khách thử nhận hàng', phone, password: '123456',
  }, 'POST', 201);
  return {
    async start(day) {
      const id = await prepare(day, token);
      await status(id, shipper, 'delivering');
      return id;
    },
    account: async () => (await request(`/admin/users?q=${phone}`, admin))[0],
  };
}

const refuse = (id) => status(id, shipper, 'failed', { failReason: 'customer_refused' });

async function advanceTo(days, time = '10:15') {
  const day = new Date(today);
  day.setUTCDate(day.getUTCDate() + days);
  const date = day.toISOString().slice(0, 10);
  await setTime(`${date} ${time}`);
  return date;
}

test('Đơn giao trễ tính từ lúc khách từ chối, dù ngày hẹn đã cách 31 ngày', async (t) => {
  t.after(() => setTime(`${today} 10:15`));
  const { start, account } = await refusalFixture('0823945160');
  const first = await start(today);
  await advanceTo(2);
  await refuse(first);
  const date = await advanceTo(31);
  assert.equal((await refuse(await start(date))).blocked, false);
  assert.equal((await refuse(await start(date))).blocked, true);
  const row = await account();
  assert.equal(row.refused_30d, 3);
  assert.equal(row.order_blocked, 1);
});

test('Bỏ qua lần từ chối quá 30 ngày, ở tương lai theo Giờ demo hoặc giao lỗi do sự cố', async (t) => {
  t.after(() => setTime(`${today} 10:15`));
  const { start, account } = await refusalFixture('0823945161');
  await refuse(await start(today));
  await advanceTo(0, '10:00');
  assert.equal((await account()).refused_30d, 0);
  await advanceTo(30, '10:00');
  assert.equal((await account()).refused_30d, 1);
  const date = await advanceTo(30, '10:30');
  await status(await start(date), shipper, 'failed', { failReason: 'road_incident' });
  await refuse(await start(date));
  assert.equal((await refuse(await start(date))).blocked, false);
  const row = await account();
  assert.equal(row.refused_30d, 2);
  assert.equal(row.order_blocked, 0);
});

test('Ba đơn cùng khách bị từ chối đồng thời chỉ kích hoạt chặn đặt hàng một lần', async () => {
  const { start, account } = await refusalFixture('0823945162');
  const ids = [await start(today), await start(today), await start(today)];
  const results = await Promise.all(ids.map(refuse));
  assert.equal(results.filter((r) => r.blocked).length, 1);
  const row = await account();
  assert.equal(row.refused_30d, 3);
  assert.equal(row.order_blocked, 1);
});
