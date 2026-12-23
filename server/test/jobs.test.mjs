import assert from 'node:assert/strict';
import test from 'node:test';
import { pool } from '../src/db/pool.js';
import { startJobs } from '../src/lib/jobs.js';

// Mô phỏng các nhịp 15 giây và truy vấn rỗng, không cần kết nối MySQL.
function schedule(t, options) {
  let tick;
  t.mock.method(globalThis, 'setInterval', (fn, ms) => {
    assert.equal(ms, 15000);
    tick = fn;
    return { unref() {} };
  });
  const query = t.mock.method(pool, 'query', async () => [[], []]);
  const middleware = startJobs(options);
  const request = () => new Promise((resolve, reject) => {
    middleware({}, {}, (err) => err ? reject(err) : resolve());
  });
  return { query, tick, request };
}

test('Khi không có ai dùng, tạm ngừng truy vấn. Khi có kết nối trực tiếp, kiểm tra đều', async (t) => {
  let connected = false;
  const { query, tick } = schedule(t, { sleepWhenIdle: true, isConnected: () => connected });
  await tick();
  await tick();
  assert.equal(query.mock.callCount(), 0);
  connected = true;
  await tick();
  await tick();
  assert.equal(query.mock.callCount(), 4);
  connected = false;
  await tick();
  assert.equal(query.mock.callCount(), 4);
});

test('Các yêu cầu API cùng chờ một lần xử lý đơn quá hạn sau khi dịch vụ nghỉ', async (t) => {
  const { query, tick, request } = schedule(t, { sleepWhenIdle: true });
  let release;
  query.mock.mockImplementationOnce(() => new Promise((resolve) => { release = resolve; }));
  let reads = 0;
  const read = () => request().then(() => { reads++; });
  const both = Promise.all([read(), read()]);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(reads, 0);
  assert.equal(query.mock.callCount(), 1);
  release([[], []]);
  await both;
  await request();
  assert.equal(reads, 2);
  assert.equal(query.mock.callCount(), 2);
  await tick();
  await request();
  assert.equal(query.mock.callCount(), 4);
});

test('Lần xử lý bị lỗi trả về Express và cho phép yêu cầu sau thử lại', async (t) => {
  const { query, request } = schedule(t, { sleepWhenIdle: true });
  query.mock.mockImplementationOnce(async () => { throw new Error('Mất kết nối'); });
  await assert.rejects(request(), /Mất kết nối/);
  await request();
  assert.equal(query.mock.callCount(), 3);
});
