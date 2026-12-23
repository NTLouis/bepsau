// Kiểm thử đồng thời trên một máy chủ và CSDL kiểm thử riêng, đã nạp dữ liệu mẫu.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';
import mysql from 'mysql2/promise';
import { DB_CONFIG } from '../src/db/pool.js';

const base = process.env.API_URL;
let db, leader, tomorrow;

async function call(path, token, body, method = body ? 'POST' : 'GET') {
  const response = await fetch(base + path, {
    method, headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
    body: JSON.stringify(body), signal: AbortSignal.timeout(12000),
  });
  return { status: response.status, body: await response.json() };
}

async function login(account, password = '123456') {
  const result = await call('/auth/login', null, { login: account, password });
  assert.equal(result.status, 200, result.body.error);
  return result.body.token;
}

before(async () => {
  assert.match(DB_CONFIG.database, /^bepsau_test_[a-z0-9_]+$/, 'Chỉ chạy trên DB_NAME dành cho kiểm thử');
  assert.ok(['127.0.0.1', 'localhost'].includes(DB_CONFIG.host), 'Chỉ khóa dữ liệu kiểm thử cục bộ');
  assert.match(base || '', /^http:\/\/(127\.0\.0\.1|localhost):\d+\/api$/, 'Cần API_URL của máy chủ kiểm thử');
  assert.notEqual(new URL(base).port, '4000', 'Không dùng máy chủ demo để chạy kiểm thử đồng thời');
  assert.equal((await call('/config')).body.testMode, true, 'API_URL phải trỏ tới máy chủ kiểm thử');
  db = await mysql.createConnection(DB_CONFIG);
  leader = await login('0912345678');
  tomorrow = (await call('/stores/2/slots')).body[1].date;
});
after(async () => { await db?.end(); });

const item = (token, quantity, dishId = 1) => call(`/groups/${token}/items`, null,
  { memberKey: 'k-an', memberName: 'An', dishId, quantity }, 'PUT');
const action = (token, name, body = {}) => call(`/groups/${token}/${name}`, leader, body);

async function createGroup(slotStart, dishId = 1) {
  const group = await call('/groups', leader, {
    storeId: 2, deliveryDate: tomorrow, slotStart, recipientName: 'An Nguyễn',
    recipientPhone: '0912345678', wardId: 5, street: '45 Thái Hà',
  });
  assert.equal(group.status, 201, group.body.error);
  const { token } = group.body;
  assert.equal((await item(token, 1, dishId)).status, 200);
  return token;
}

// Giữ khóa Cửa hàng cho đến khi các yêu cầu đã thật sự chờ nhau trong MySQL.
// Kết quả được kiểm tra qua HTTP, không phụ thuộc tốc độ khởi động của từng yêu cầu.
async function compete(first, second) {
  await db.beginTransaction();
  const pending = [];
  try {
    await db.query('SELECT id FROM stores WHERE id=2 FOR UPDATE');
    for (const start of [first, second]) {
      pending.push(start());
      const until = Date.now() + 4000;
      while (true) {
        const [[{ n }]] = await db.query(`SELECT COUNT(*) AS n FROM information_schema.PROCESSLIST
          WHERE DB=DATABASE() AND ID<>CONNECTION_ID() AND
            (INFO LIKE '%FOR UPDATE%' OR INFO LIKE 'UPDATE group_orders%')`);
        if (n >= pending.length) break;
        assert.ok(Date.now() < until, 'Không tái hiện được tình huống chờ khóa');
        await sleep(20);
      }
    }
  } finally {
    await db.rollback();
    await Promise.allSettled(pending);
  }
  return Promise.all(pending);
}

test('Không khóa Đơn nhóm khi thành viên vừa bỏ món cuối', async () => {
  const token = await createGroup('12:30');
  assert.equal((await item(token, 0)).status, 200);
  assert.equal((await action(token, 'lock')).status, 409);
  const current = (await call(`/groups/${token}`, leader)).body;
  assert.equal(current.status, 'open');
  assert.deepEqual(current.items, []);
  assert.equal((await item(token, 1)).status, 200);
  assert.equal((await action(token, 'lock')).status, 200);
});

test('Trưởng nhóm phải mở lại Đơn nhóm trước khi bỏ phần cuối cùng', async () => {
  const token = await createGroup('12:30');
  const remove = (key) => call(`/groups/${token}/members/${key}`, leader, undefined, 'DELETE');
  const guest = { memberKey: 'k-binh', memberName: 'Bình', dishId: 1, quantity: 2 };
  assert.equal((await call(`/groups/${token}/items`, null, guest, 'PUT')).status, 200);
  assert.equal((await action(token, 'lock')).status, 200);
  assert.equal((await remove('k-an')).status, 200);
  assert.equal((await remove('k-binh')).status, 409);
  const current = (await call(`/groups/${token}`, leader)).body;
  assert.equal(current.status, 'locked');
  assert.deepEqual(current.items.map((i) => [i.member_name, i.quantity]), [['Bình', 2]]);
  assert.equal((await action(token, 'unlock')).status, 200);
  assert.equal((await remove('k-binh')).status, 200);
  assert.deepEqual((await call(`/groups/${token}`, leader)).body.items, []);
});

test('Tab cũ không đặt được Đơn nhóm khi Trưởng nhóm vừa mở lại cho mọi người sửa', async () => {
  const token = await createGroup('12:30');
  assert.equal((await action(token, 'lock')).status, 200);
  assert.equal((await action(token, 'unlock')).status, 200);
  assert.equal((await action(token, 'place')).status, 409);
  const current = (await call(`/groups/${token}`, leader)).body;
  assert.equal(current.status, 'open');
  assert.equal(current.orderId, null);
  assert.equal((await item(token, 2)).status, 200);
});

test('Hai Đơn nhóm tranh chỗ cuối của một Khung giờ giao chỉ tạo được một Đơn hàng', async () => {
  const slot = '13:00';
  const groups = await Promise.all([createGroup(slot), createGroup(slot)]);
  for (const token of groups) assert.equal((await action(token, 'lock')).status, 200);
  const readSlot = async () => (await call('/stores/2/slots')).body[1].slots.find((s) => s.start === slot);
  const { used, capacity } = await readSlot();
  try {
    await db.query('UPDATE stores SET slot_capacity=? WHERE id=2', [used + 1]);
    const results = await compete(...groups.map((token) => () => action(token, 'place')));
    assert.deepEqual(results.map((r) => r.status).sort(), [201, 409]);
    assert.equal((await readSlot()).used, used + 1);
  } finally {
    await db.query('UPDATE stores SET slot_capacity=? WHERE id=2', [capacity]);
  }
});

test('Mở khóa trong lúc đặt không được mở lại Đơn nhóm đã đặt', async () => {
  const token = await createGroup('12:30');
  assert.equal((await action(token, 'lock')).status, 200);
  const [placed, unlocked] = await compete(() => action(token, 'place'), () => action(token, 'unlock'));
  assert.equal(placed.status, 201);
  assert.equal(unlocked.status, 409);
  const current = (await call(`/groups/${token}`, leader)).body;
  assert.equal(current.status, 'placed');
  assert.equal(current.orderId, placed.body.id);
  assert.equal((await action(token, 'place')).status, 409);
});

test('Thành viên xóa được Món đã Ngừng bán nhưng không thêm lại được', async () => {
  const admin = await login('admin@bepsau.vn', 'admin123');
  const token = await createGroup('12:00', 8);
  const setDiscontinued = (discontinued) => call('/admin/dishes/8/discontinue', admin, { discontinued });
  try {
    assert.equal((await setDiscontinued(true)).status, 200);
    assert.equal((await item(token, 0, 8)).status, 200);
    assert.equal((await item(token, 1, 8)).status, 400);
    assert.deepEqual((await call(`/groups/${token}`, leader)).body.items, []);
  } finally {
    await setDiscontinued(false);
  }
});

test('Giữ Đơn nhóm đã khóa khi Tổng thanh toán khác giá Trưởng nhóm vừa xem', async () => {
  const token = await createGroup('11:30');
  assert.equal((await action(token, 'lock')).status, 200);
  const quote = await call('/orders/quote', leader, { storeId: 2, items: [{ dishId: 1, quantity: 1 }] });
  assert.equal(quote.status, 200);
  const expectedTotal = quote.body.total;
  assert.equal((await action(token, 'place', { expectedTotal: expectedTotal - 1000 })).status, 409);
  const current = (await call(`/groups/${token}`, leader)).body;
  assert.equal(current.status, 'locked');
  assert.equal(current.orderId, null);
  assert.equal((await action(token, 'place', { expectedTotal })).status, 201);
});

test('Dữ liệu cũ có order_id nhưng trạng thái mở không cho phép đặt lại hay sửa Món', async () => {
  const token = await createGroup('11:00');
  assert.equal((await action(token, 'lock')).status, 200);
  const placed = await action(token, 'place');
  assert.equal(placed.status, 201);
  // Mô phỏng dữ liệu đã lưu từ phiên bản gặp lỗi mở khóa đồng thời.
  await db.query("UPDATE group_orders SET status='open' WHERE token=?", [token]);
  try {
    assert.equal((await item(token, 2)).status, 409);
    assert.equal((await action(token, 'place')).status, 409);
    assert.equal((await call(`/groups/${token}`, leader)).body.orderId, placed.body.id);
  } finally {
    await db.query("UPDATE group_orders SET status='placed' WHERE token=?", [token]);
  }
});
