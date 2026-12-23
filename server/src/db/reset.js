// Tạo lại cơ sở dữ liệu Bếp Sáu và nạp dữ liệu mẫu.
// Chạy: npm run db:reset   (XÓA TOÀN BỘ dữ liệu cũ của database bepsau)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mysql from 'mysql2/promise';
import bcrypt from 'bcryptjs';
import { DB_CONFIG } from './pool.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SCHEMA = path.resolve(__dirname, '../../../database/schema.sql');

const pad = (n) => String(n).padStart(2, '0');
const dt = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
const dOnly = (d) => dt(d).slice(0, 10);
const addMin = (d, m) => new Date(d.getTime() + m * 60000);
const atTime = (day, hhmm) => { const [h, m] = hhmm.split(':').map(Number); const r = new Date(day); r.setHours(h, m, 0, 0); return r; };

// Bộ sinh số ngẫu nhiên cố định để mỗi lần reset ra cùng dữ liệu
let seed = 20261223;
const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
const between = (a, b) => a + Math.floor(rnd() * (b - a + 1));

const WARDS = ['Cầu Giấy', 'Nghĩa Đô', 'Yên Hòa', 'Láng', 'Đống Đa', 'Ô Chợ Dừa', 'Kim Liên', 'Văn Miếu – Quốc Tử Giám',
  'Hà Đông', 'Dương Nội', 'Kiến Hưng', 'Phú Lương', 'Yên Nghĩa', 'Thanh Xuân'];

const STORES = [
  { name: 'Bếp Sáu Cầu Giấy', address: '122 Trần Thái Tông, phường Cầu Giấy, Hà Nội', phone: '02436660601', fee: 15000, cap: 40,
    wards: ['Cầu Giấy', 'Nghĩa Đô', 'Yên Hòa', 'Láng'], key: 'caugiay', weight: 1.0 },
  { name: 'Bếp Sáu Đống Đa', address: '45 Thái Hà, phường Đống Đa, Hà Nội', phone: '02436660602', fee: 15000, cap: 35,
    wards: ['Đống Đa', 'Láng', 'Ô Chợ Dừa', 'Kim Liên', 'Văn Miếu – Quốc Tử Giám', 'Thanh Xuân'], key: 'dongda', weight: 0.7 },
  { name: 'Bếp Sáu Hà Đông', address: '96A Trần Phú, phường Hà Đông, Hà Nội', phone: '02436660603', fee: 12000, cap: 30,
    wards: ['Hà Đông', 'Dương Nội', 'Kiến Hưng', 'Phú Lương', 'Yên Nghĩa'], key: 'hadong', weight: 0.55 },
];

const CATEGORIES = [['Cơm trưa', '🍱'], ['Bún – Phở – Mì', '🍜'], ['Healthy & Salad', '🥗'], ['Món thêm', '🍳'], ['Đồ uống', '🧋'], ['Tráng miệng', '🍮']];

// [tên, giá, đơn vị, nhóm (1-6), emoji, màu, mô tả, cửa hàng bán (chỉ số) | null = cả 3]
const PHOTO = ['com-ga-nuong', 'com-suon-bi-cha', 'com-bo-luc-lac', 'com-ca-kho-to', 'com-chay', 'bun-cha', 'pho-bo', 'mi-xa-xiu', 'salad-ga',
  'poke-ca-hoi', 'gao-lut-uc-ga', 'trung-op-la', 'com-them', 'canh-rong-bien', 'tra-dao', 'tra-tac', 'nuoc-cam', 'che-khuc-bach', 'sua-chua-nep-cam'];
const DISHES = [
  ['Cơm gà nướng mật ong', 45000, 'Suất', 1, '🍗', '#FDE68A', 'Đùi gà nướng mật ong, cơm trắng, dưa góp, canh rau theo ngày.'],
  ['Cơm sườn bì chả', 50000, 'Suất', 1, '🍖', '#FECACA', 'Sườn cốt lết nướng than, bì, chả trứng hấp, nước mắm chua ngọt.'],
  ['Cơm bò lúc lắc', 59000, 'Suất', 1, '🥩', '#FCA5A5', 'Bò Úc xào lúc lắc với ớt chuông, hành tây, cơm rang bơ tỏi.'],
  ['Cơm cá kho tộ', 48000, 'Suất', 1, '🐟', '#FED7AA', 'Cá basa kho tộ tiêu xanh, rau luộc chấm kho quẹt, canh chua.', [0, 1]],
  ['Cơm chay thập cẩm', 40000, 'Suất', 1, '🥦', '#BBF7D0', 'Đậu phụ sốt cà, nấm xào, rau củ luộc, cơm gạo lứt.'],
  ['Bún chả Hà Nội', 45000, 'Bát', 2, '🍢', '#FDE68A', 'Chả viên và chả miếng nướng than hoa, bún rối, rau sống, nước chấm pha.'],
  ['Phở bò tái lăn', 50000, 'Bát', 2, '🍜', '#FEF3C7', 'Bò tái lăn gừng tỏi, nước dùng ninh xương 8 tiếng, bánh phở tươi.'],
  ['Mì trộn xá xíu', 42000, 'Bát', 2, '🍝', '#FED7AA', 'Mì trứng trộn sốt đặc biệt, xá xíu, trứng lòng đào, cải chíp.', [1, 2]],
  ['Salad gà áp chảo', 55000, 'Hộp', 3, '🥗', '#BBF7D0', 'Ức gà áp chảo, xà lách, cà chua bi, ngô ngọt, sốt mè rang. ~450 kcal.'],
  ['Poke bowl cá hồi', 79000, 'Hộp', 3, '🍣', '#FBCFE8', 'Cá hồi Na Uy, cơm gạo lứt, bơ, dưa leo, rong biển, sốt shoyu.', [0]],
  ['Cơm gạo lứt ức gà', 52000, 'Hộp', 3, '🍚', '#D9F99D', 'Ức gà luộc xé, gạo lứt, súp lơ, trứng luộc – suất eat clean.'],
  ['Trứng ốp la', 8000, 'Quả', 4, '🍳', '#FEF9C3', 'Trứng gà ta ốp la lòng đào.'],
  ['Cơm thêm', 5000, 'Phần', 4, '🍚', '#F3F4F6', 'Thêm một phần cơm trắng.'],
  ['Canh rong biển', 12000, 'Bát', 4, '🥣', '#CCFBF1', 'Canh rong biển nấu thịt bằm.'],
  ['Trà đào cam sả', 29000, 'Ly', 5, '🍑', '#FED7AA', 'Trà đen ủ lạnh, đào miếng, cam vàng, sả tươi. Size 500ml.'],
  ['Trà tắc mật ong', 22000, 'Ly', 5, '🍋', '#FEF08A', 'Trà xanh, tắc tươi, mật ong rừng. Size 500ml.'],
  ['Nước ép cam', 32000, 'Chai', 5, '🍊', '#FDBA74', 'Cam sành ép nguyên chất, không đường. Chai 330ml.'],
  ['Chè khúc bạch', 25000, 'Cốc', 6, '🍮', '#FDF2F8', 'Khúc bạch phô mai, nhãn, hạnh nhân lát.'],
  ['Sữa chua nếp cẩm', 20000, 'Hũ', 6, '🍧', '#E9D5FF', 'Sữa chua nhà làm, nếp cẩm dẻo.'],
];

const HO = ['Nguyễn', 'Trần', 'Lê', 'Phạm', 'Hoàng', 'Vũ', 'Đặng', 'Bùi', 'Đỗ', 'Ngô'];
const DEM = ['Thị', 'Văn', 'Minh', 'Thu', 'Đức', 'Ngọc', 'Quang', 'Thanh', 'Hải', 'Phương'];
const TEN = ['An', 'Bình', 'Chi', 'Dũng', 'Giang', 'Hà', 'Hùng', 'Linh', 'Mai', 'Nam', 'Oanh', 'Phúc', 'Quyên', 'Sơn', 'Trang', 'Tuấn', 'Vy', 'Yến'];
// Tòa văn phòng theo khu vực từng bếp (Cầu Giấy, Đống Đa, Hà Đông)
const BUILDINGS = [
  ['Tầng 5, 175 Xuân Thủy', 'Tầng 8, 82 Duy Tân', 'Tầng 2, 119 Trần Duy Hưng', 'Tầng 11, 34 Láng Hạ', 'Tầng 6, 21 Nguyễn Văn Huyên'],
  ['Tầng 3, 36 Hoàng Cầu', 'Tầng 15, toà Mipec Tây Sơn', 'Tầng 6, 1 Láng Hạ', 'Tầng 4, 18 Thái Hà', 'Tầng 9, 23 Lê Văn Lương'],
  ['Tầng 4, toà HH Văn Quán', 'Tầng 7, 10 Quang Trung', 'Tầng 12, toà Hồ Gươm Plaza', 'Tầng 3, 2 Lê Trọng Tấn', 'Tầng 5, toà Mường Thanh Hà Đông'],
];
const COMMENTS = { 5: ['Rất ngon, giao đúng giờ!', 'Cơm nóng, đóng hộp sạch sẽ.', 'Văn phòng mình ai cũng khen.', 'Sẽ đặt tiếp.', ''],
  4: ['Ngon, hơi ít rau.', 'Ổn, giá hợp lý.', 'Giao nhanh, món vừa miệng.', ''], 3: ['Bình thường, hơi mặn.', 'Hôm nay giao hơi muộn.'],
  2: ['Cơm hơi nguội khi tới.'], 1: ['Thiếu món thêm đã đặt.'] };
const FAIL_LABEL = { customer_refused: 'Khách không nghe máy / không nhận hàng', address_not_found: 'Không tìm thấy địa chỉ', road_incident: 'Sự cố trên đường giao' };
const SLOTS = ['10:30', '11:00', '11:30', '12:00', '12:30', '13:00'];
const SLOT_WEIGHT = [1, 2, 4, 5, 3, 1];

function weightedSlot() {
  const total = SLOT_WEIGHT.reduce((a, b) => a + b, 0);
  let r = rnd() * total;
  for (let i = 0; i < SLOTS.length; i++) { r -= SLOT_WEIGHT[i]; if (r < 0) return SLOTS[i]; }
  return SLOTS[3];
}

async function main() {
  if (process.env.RAILWAY_PROJECT_ID) throw new Error('Không chạy db:reset trên Railway.');
  const { database, ...server } = DB_CONFIG;
  const admin = await mysql.createConnection({ ...server, charset: 'utf8mb4' });
  try {
    await admin.query('CREATE DATABASE IF NOT EXISTS ?? CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci', [database]);
  } finally {
    await admin.end();
  }

  const db = await mysql.createConnection({ ...DB_CONFIG, multipleStatements: true, charset: 'utf8mb4', dateStrings: true });
  try {
    console.log('• Tạo bảng từ database/schema.sql');
    await db.query(fs.readFileSync(SCHEMA, 'utf8'));
    await seedDemoData(db);
  } finally {
    await db.end();
  }
}

// Chỉ ghi dữ liệu mẫu vào các bảng đã tạo. Hàm gọi chịu trách nhiệm quản lý kết nối.
export async function seedDemoData(db) {
  seed = 20261223;
  // Giờ demo mặc định sau reset: 10:15 hôm nay (Quản trị viên tắt được trong trang Giờ demo)
  const real = new Date();
  const demoNow = atTime(real, '10:15');
  const offset = demoNow.getTime() - real.getTime();
  await db.query("INSERT INTO settings (k, v) VALUES ('clock_offset_ms', ?)", [String(offset)]);
  const today = atTime(demoNow, '00:00');
  const created = dt(addMin(today, -60 * 24 * 45));

  console.log('• Phường, cửa hàng, khu vực giao');
  const wardId = {};
  for (const w of WARDS) { const [r] = await db.query('INSERT INTO wards (name) VALUES (?)', [w]); wardId[w] = r.insertId; }
  const storeIds = [];
  for (const s of STORES) {
    const [r] = await db.query('INSERT INTO stores (name, address, phone, delivery_fee, slot_capacity, status, created_at) VALUES (?,?,?,?,?,?,?)',
      [s.name, s.address, s.phone, s.fee, s.cap, 'open', created]);
    storeIds.push(r.insertId);
    for (const w of s.wards) await db.query('INSERT INTO store_wards VALUES (?,?)', [r.insertId, wardId[w]]);
  }

  console.log('• Nhóm món, món, món của cửa hàng');
  for (let i = 0; i < CATEGORIES.length; i++) await db.query('INSERT INTO categories (name, icon, sort_order) VALUES (?,?,?)', [...CATEGORIES[i], i + 1]);
  const dishRows = [];
  for (const [k, d] of DISHES.entries()) {
    const [name, price, unit, cat, emoji, color, desc, stores] = d;
    const image = `/mon/${String(k + 1).padStart(2, '0')}-${PHOTO[k]}.jpg`; // ảnh thật, nguồn ở client/public/mon/NGUON-ANH.md
    const [r] = await db.query('INSERT INTO dishes (category_id, name, price, unit, description, emoji, color, image, is_main, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)',
      [cat, name, price, unit, desc, emoji, color, image, cat <= 3, created]);
    const sIdx = stores || [0, 1, 2];
    for (const i of sIdx) await db.query('INSERT INTO store_dishes (store_id, dish_id) VALUES (?,?)', [storeIds[i], r.insertId]);
    dishRows.push({ id: r.insertId, name, price, cat, stores: sIdx.map((i) => storeIds[i]) });
  }
  // Một món Tạm hết ở Cầu Giấy để thấy ngay trên thực đơn
  await db.query('UPDATE store_dishes SET is_sold_out=1 WHERE store_id=? AND dish_id=?', [storeIds[0], dishRows[3].id]);

  console.log('• Tài khoản');
  const h123 = await bcrypt.hash('123456', 10);
  const hAdmin = await bcrypt.hash('admin123', 10);
  const addUser = async (role, name, phone, email, hash, storeId = null) => {
    const [r] = await db.query('INSERT INTO users (role, full_name, phone, email, password_hash, store_id, created_at) VALUES (?,?,?,?,?,?,?)',
      [role, name, phone, email, hash, storeId, created]);
    return r.insertId;
  };
  await addUser('admin', 'Quản trị Bếp Sáu', '0900000006', 'admin@bepsau.vn', hAdmin);
  const kitchenIds = []; const shipperIds = [];
  const KNAMES = ['Phạm Thu Hằng', 'Lê Văn Bảo', 'Ngô Thị Mận']; const SNAMES = ['Trần Văn Tài', 'Đỗ Minh Khôi', 'Bùi Quốc Việt'];
  for (let i = 0; i < STORES.length; i++) {
    kitchenIds.push(await addUser('kitchen', KNAMES[i], `090100000${i + 1}`, `bep.${STORES[i].key}@bepsau.vn`, h123, storeIds[i]));
    shipperIds.push(await addUser('shipper', SNAMES[i], `090200000${i + 1}`, `ship.${STORES[i].key}@bepsau.vn`, h123, storeIds[i]));
  }
  const khach = await addUser('customer', 'Nguyễn Văn Khách', '0912345678', 'khach@demo.vn', h123);
  const lan = await addUser('customer', 'Trần Thị Lan', '0987654321', 'lan@demo.vn', h123);
  const quan = await addUser('customer', 'Lê Minh Quân', '0977000111', 'quan@demo.vn', h123);
  const addAddr = (uid, label, name, phone, street, ward, def) =>
    db.query('INSERT INTO addresses (user_id, label, recipient_name, recipient_phone, street, ward_id, is_default) VALUES (?,?,?,?,?,?,?)',
      [uid, label, name, phone, street, wardId[ward], def ? 1 : 0]);
  await addAddr(khach, 'Công ty', 'Nguyễn Văn Khách', '0912345678', 'Tầng 5, 175 Xuân Thủy', 'Cầu Giấy', true);
  await addAddr(khach, 'Nhà riêng', 'Nguyễn Văn Khách', '0912345678', '12 ngõ 49 Huỳnh Thúc Kháng', 'Láng', false);
  await addAddr(lan, 'Công ty', 'Trần Thị Lan', '0987654321', 'Tầng 6, 1 Láng Hạ', 'Đống Đa', true);
  await addAddr(quan, 'Công ty', 'Lê Minh Quân', '0977000111', 'Tầng 4, toà HH Văn Quán', 'Hà Đông', true);

  const crowd = [];
  for (let i = 0; i < 40; i++) {
    const name = `${pick(HO)} ${pick(DEM)} ${pick(TEN)}`;
    crowd.push({ id: await addUser('customer', name, `09${String(30000000 + i * 7919).slice(0, 8)}`, null, h123), name, phone: `09${String(30000000 + i * 7919).slice(0, 8)}` });
  }

  console.log('• Mã giảm giá');
  const vStart = dt(addMin(today, -60 * 24 * 40));
  const vEnd = dt(addMin(today, 60 * 24 * 60));
  const addV = (code, desc, type, value, max, min, s, e, limit) =>
    db.query('INSERT INTO vouchers (code, description, type, value, max_discount, min_subtotal, starts_at, ends_at, usage_limit, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)',
      [code, desc, type, value, max, min, s, e, limit, created]);
  const [vChao] = await addV('CHAOBAN', 'Giảm 20% tối đa 30.000đ cho đơn từ 50.000đ', 'percent', 20, 30000, 50000, vStart, vEnd, 500);
  const [vNhom] = await addV('VANPHONG15', 'Giảm 15.000đ cho đơn văn phòng từ 120.000đ', 'fixed', 15000, null, 120000, vStart, vEnd, null);
  await addV('TRUA10', 'Giảm 10% tối đa 20.000đ, không yêu cầu tối thiểu', 'percent', 10, 20000, 0, vStart, vEnd, 200);
  await addV('KHAITRUONG', 'Mã khai trương (đã hết hạn)', 'fixed', 25000, null, 50000, dt(addMin(today, -60 * 24 * 90)), dt(addMin(today, -60 * 24 * 50)), 300);

  // ---------- Lịch sử đơn 30 ngày ----------
  console.log('• Sinh lịch sử đơn hàng 30 ngày (có thể mất vài giây)');
  let orderSeq = 0;
  const orders = []; const items = []; const events = []; const reviews = []; const usages = [];
  const usedVoucher = new Set();
  let vChaoCount = 0, vNhomCount = 0;
  const storeWards = STORES.map((s) => s.wards);

  function makeOrder({ customer, storeIdx, day, slot, status, failReason = null, cancelReason = null, lines, group = false, voucher = null }) {
    orderSeq++;
    const id = orderSeq;
    const storeId = storeIds[storeIdx];
    const slotAt = atTime(day, slot);
    const placedAt = addMin(slotAt, -between(50, 180));
    const subtotal = lines.reduce((s, l) => s + l.price * l.qty, 0);
    let discount = 0;
    if (voucher === 'CHAOBAN') discount = Math.min(Math.floor(subtotal * 0.2), 30000);
    if (voucher === 'VANPHONG15') discount = 15000;
    const fee = subtotal >= 150000 ? 0 : STORES[storeIdx].fee;
    const ward = customer.ward || pick(storeWards[storeIdx]);
    const deliveredAt = status === 'delivered' ? addMin(slotAt, between(5, 28)) : null;
    orders.push([id, `BS${String(id).padStart(6, '0')}`, customer.id, storeId, dOnly(day), `${slot}:00`, customer.name, customer.phone,
      customer.street || pick(BUILDINGS[storeIdx]), wardId[ward], group ? 'Đơn nhóm văn phòng' : '', subtotal, discount, fee, subtotal - discount + fee,
      voucher === 'CHAOBAN' ? vChao.insertId : voucher === 'VANPHONG15' ? vNhom.insertId : null,
      status, ['delivering', 'delivered', 'failed'].includes(status) ? shipperIds[storeIdx] : null,
      cancelReason, failReason, dt(placedAt), deliveredAt ? dt(deliveredAt) : null]);
    for (const l of lines) items.push([id, l.id, l.name, l.price, l.qty, l.eater || null, l.cat <= 3]);
    const custLabel = `${customer.name} (Khách hàng)`;
    const kLabel = `${KNAMES[storeIdx]} (Nhân viên bếp)`; const sLabel = `${SNAMES[storeIdx]} (Shipper)`;
    events.push([id, null, 'pending', customer.id, custLabel, null, dt(placedAt)]);
    const flow = { delivered: ['preparing', 'ready', 'delivering', 'delivered'], failed: ['preparing', 'ready', 'delivering', 'failed'],
      preparing: ['preparing'], ready: ['preparing', 'ready'], delivering: ['preparing', 'ready', 'delivering'], pending: [], cancelled: [] }[status];
    let prev = 'pending';
    const times = { preparing: addMin(slotAt, -between(35, 60)), ready: addMin(slotAt, -between(8, 20)), delivering: addMin(slotAt, -between(2, 7)),
      delivered: deliveredAt || slotAt, failed: addMin(slotAt, between(10, 25)) };
    for (const st of flow) {
      const actor = ['preparing', 'ready'].includes(st) ? kitchenIds[storeIdx] : shipperIds[storeIdx];
      const label = ['preparing', 'ready'].includes(st) ? kLabel : sLabel;
      events.push([id, prev, st, actor, label, st === 'failed' ? FAIL_LABEL[failReason] : null, dt(times[st])]);
      prev = st;
    }
    if (status === 'cancelled') {
      const bySystem = cancelReason.startsWith('Cửa hàng không xác nhận');
      const byCustomer = cancelReason === 'Khách hàng tự hủy';
      events.push([id, 'pending', 'cancelled', bySystem ? null : byCustomer ? customer.id : kitchenIds[storeIdx],
        bySystem ? 'Hệ thống' : byCustomer ? custLabel : kLabel, cancelReason, dt(addMin(slotAt, bySystem ? -30 : -between(40, 70)))]);
    }
    if (voucher && status !== 'cancelled') usages.push([voucher === 'CHAOBAN' ? vChao.insertId : vNhom.insertId, customer.id, id]);
    return { id, deliveredAt, lines, customer, status };
  }

  function randomLines(storeIdx, people, groupNames = null) {
    const avail = dishRows.filter((d) => d.stores.includes(storeIds[storeIdx]));
    const mains = avail.filter((d) => d.cat <= 3); const extras = avail.filter((d) => d.cat >= 4);
    const lines = [];
    for (let p = 0; p < people; p++) {
      const eater = groupNames ? groupNames[p] : null;
      const m = pick(mains);
      lines.push({ ...m, qty: 1, eater });
      if (rnd() < 0.45) lines.push({ ...pick(extras), qty: 1, eater });
    }
    // gộp các dòng trùng món + người ăn
    const merged = new Map();
    for (const l of lines) { const k = `${l.id}|${l.eater}`; merged.has(k) ? (merged.get(k).qty += 1) : merged.set(k, { ...l }); }
    return [...merged.values()];
  }

  const quanFails = [];
  for (let back = 30; back >= 1; back--) {
    const day = addMin(today, -60 * 24 * back);
    const dow = day.getDay();
    const growth = 0.75 + (30 - back) * 0.018; // tăng dần qua 30 ngày
    for (let si = 0; si < STORES.length; si++) {
      const base = dow === 0 ? 6 : dow === 6 ? 14 : 34;
      const n = Math.round(base * STORES[si].weight * growth * (0.85 + rnd() * 0.3));
      for (let k = 0; k < n; k++) {
        const c = pick(crowd);
        const isGroup = rnd() < 0.3;
        const people = isGroup ? between(3, 8) : between(1, 2);
        const names = isGroup ? Array.from({ length: people }, () => pick(TEN)) : null;
        const lines = randomLines(si, people, names);
        const r = rnd();
        let status = 'delivered', failReason = null, cancelReason = null;
        if (r < 0.04) { status = 'cancelled'; cancelReason = 'Khách hàng tự hủy'; }
        else if (r < 0.06) { status = 'cancelled'; cancelReason = 'Hết nguyên liệu, bếp xin lỗi quý khách'; }
        else if (r < 0.075) { status = 'cancelled'; cancelReason = 'Cửa hàng không xác nhận kịp trước Hạn xác nhận'; }
        else if (r < 0.095) { status = 'failed'; failReason = pick(['customer_refused', 'address_not_found', 'road_incident']); }
        let voucher = null;
        const sub = lines.reduce((s, l) => s + l.price * l.qty, 0);
        const vk = `${c.id}`;
        if (sub >= 50000 && rnd() < 0.12 && !usedVoucher.has(`C${vk}`)) { voucher = 'CHAOBAN'; usedVoucher.add(`C${vk}`); vChaoCount += status !== 'cancelled'; }
        else if (sub >= 120000 && rnd() < 0.25 && !usedVoucher.has(`V${vk}`)) { voucher = 'VANPHONG15'; usedVoucher.add(`V${vk}`); vNhomCount += status !== 'cancelled'; }
        const o = makeOrder({ customer: c, storeIdx: si, day, slot: weightedSlot(), status, failReason, cancelReason, lines, group: isGroup, voucher });
        if (status === 'delivered' && rnd() < 0.35) {
          const l = pick(lines);
          const rating = pick([5, 5, 5, 4, 4, 4, 5, 3, 4, 5, 2, 5, 1]);
          const at = dt(addMin(o.deliveredAt, between(30, 600)));
          reviews.push([o.id, l.id, c.id, rating, pick(COMMENTS[rating]), 0, at, at]);
        }
      }
    }
    // Lê Minh Quân: 2 lần không nhận hàng trong 30 ngày (thêm 1 lần nữa sẽ bị Chặn đặt hàng)
    if (back === 20 || back === 9) {
      const qc = { id: quan, name: 'Lê Minh Quân', phone: '0977000111', street: 'Tầng 4, toà HH Văn Quán', ward: 'Hà Đông' };
      quanFails.push(makeOrder({ customer: qc, storeIdx: 2, day, slot: '12:00', status: 'failed', failReason: 'customer_refused', lines: randomLines(2, 1) }));
    }
  }

  // Đơn cũ của khách demo: một đơn Đã giao hôm qua (để thử Đánh giá) và một đơn đã đánh giá
  const kc = { id: khach, name: 'Nguyễn Văn Khách', phone: '0912345678', street: 'Tầng 5, 175 Xuân Thủy', ward: 'Cầu Giấy' };
  makeOrder({ customer: kc, storeIdx: 0, day: addMin(today, -60 * 24 * 5), slot: '12:00', status: 'delivered',
    lines: [{ ...dishRows[0], qty: 1 }, { ...dishRows[14], qty: 1 }] });
  const rv = orders[orders.length - 1];
  reviews.push([rv[0], dishRows[0].id, khach, 5, 'Gà nướng thơm, giao đúng giờ.', 0, rv[21], rv[21]]);
  makeOrder({ customer: kc, storeIdx: 0, day: addMin(today, -60 * 24 * 1), slot: '11:30', status: 'delivered',
    lines: [{ ...dishRows[1], qty: 2 }, { ...dishRows[8], qty: 1 }, { ...dishRows[15], qty: 3 }] });
  const lc = { id: lan, name: 'Trần Thị Lan', phone: '0987654321', street: 'Tầng 6, 1 Láng Hạ', ward: 'Đống Đa' };
  makeOrder({ customer: lc, storeIdx: 1, day: addMin(today, -60 * 24 * 2), slot: '12:00', status: 'delivered',
    lines: randomLines(1, 5, ['Lan', 'Hà', 'Tuấn', 'Vy', 'Sơn']), group: true });

  // ---------- Đơn hôm nay (Giờ demo 10:15) ----------
  const T = (si, slot, status, c, lines) => makeOrder({ customer: c, storeIdx: si, day: today, slot, status, lines });
  const live = [];
  live.push(T(0, '11:00', 'ready', pick(crowd), randomLines(0, 2)));
  live.push(T(0, '11:00', 'pending', pick(crowd), randomLines(0, 1)));      // sẽ bị tự hủy lúc 10:30 nếu bếp không xác nhận
  live.push(T(0, '11:30', 'preparing', pick(crowd), randomLines(0, 4, ['Hùng', 'Mai', 'Nam', 'Chi'])));
  live.push(T(0, '11:30', 'preparing', pick(crowd), randomLines(0, 1)));
  live.push(T(0, '12:00', 'pending', pick(crowd), randomLines(0, 3, ['Trang', 'Phúc', 'Yến'])));
  live.push(T(0, '12:00', 'pending', pick(crowd), randomLines(0, 2)));
  live.push(T(1, '11:30', 'pending', pick(crowd), randomLines(1, 2)));
  live.push(T(1, '12:00', 'preparing', pick(crowd), randomLines(1, 3)));
  live.push(T(2, '12:00', 'pending', pick(crowd), randomLines(2, 1)));
  // các đơn hôm nay được đặt trước 10:15
  for (const o of live) {
    const row = orders.find((r) => r[0] === o.id);
    row[20] = dt(addMin(today, 60 * 8 + between(0, 120)));
    events.filter((e) => e[0] === o.id && e[2] === 'pending').forEach((e) => { e[6] = row[20]; });
    events.filter((e) => e[0] === o.id && e[2] !== 'pending').forEach((e) => { e[6] = dt(addMin(today, 60 * 10 + between(1, 14))); });
  }

  const batch = async (sql, rows, size = 500) => { for (let i = 0; i < rows.length; i += size) await db.query(sql, [rows.slice(i, i + size)]); };
  await batch(`INSERT INTO orders (id, code, customer_id, store_id, delivery_date, slot_start, recipient_name, recipient_phone, street, ward_id, note,
    subtotal, discount, delivery_fee, total, voucher_id, status, shipper_id, cancel_reason, fail_reason, created_at, delivered_at) VALUES ?`, orders);
  await batch('INSERT INTO order_items (order_id, dish_id, dish_name, unit_price, quantity, eater_name, is_main) VALUES ?', items);
  await batch('INSERT INTO order_events (order_id, from_status, to_status, actor_id, actor_label, reason, created_at) VALUES ?', events, 1000);
  await batch('INSERT INTO reviews (order_id, dish_id, user_id, rating, comment, is_hidden, created_at, updated_at) VALUES ?', reviews);
  if (usages.length) await batch('INSERT INTO voucher_usages (voucher_id, user_id, order_id) VALUES ?', usages);
  await db.query('UPDATE vouchers SET used_count=? WHERE id=?', [vChaoCount, vChao.insertId]);
  await db.query('UPDATE vouchers SET used_count=? WHERE id=?', [vNhomCount, vNhom.insertId]);
  await db.query('INSERT INTO notifications (user_id, order_id, title, body, is_read, created_at) VALUES (?,?,?,?,?,?)',
    [khach, null, 'Chào mừng đến Bếp Sáu!', 'Dùng mã CHAOBAN để được giảm 20% cho đơn từ 50.000đ.', 0, dt(addMin(today, 60 * 8))]);

  console.log(`✔ Xong: ${orders.length} đơn hàng, ${items.length} dòng món, ${reviews.length} đánh giá.`);
  console.log(`  Giờ demo đang đặt là 10:15 hôm nay (${dOnly(today)}).`);
}

// Chỉ lệnh db:reset gọi trực tiếp tệp này mới có quyền tạo lại các bảng.
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => {
    console.error('✘ Lỗi khi tạo dữ liệu:', e.message);
    if (e.code === 'ECONNREFUSED') console.error('  → MySQL chưa chạy. Hãy bật MySQL trong XAMPP Control Panel rồi chạy lại.');
    process.exitCode = 1;
  });
}
