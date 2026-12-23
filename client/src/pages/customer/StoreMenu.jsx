import { useEffect, useMemo, useRef, useState } from 'react';
import { useParams, useNavigate, useSearchParams, Link } from 'react-router-dom';
import { api } from '../../lib/api.js';
import { useApp, useFetch, useLive } from '../../lib/app.jsx';
import { money, remaining, dateVN } from '../../lib/format.js';
import { Loading, ErrorBox, Qty, DishThumb, Empty, Modal } from '../../components/ui.jsx';
import DishModal from '../../components/DishModal.jsx';
import Icon from '../../components/Icon.jsx';

const pad = (n) => String(n).padStart(2, '0');
const shift = (hhmm, m) => { const [h, mm] = hhmm.split(':').map(Number); const t = h * 60 + mm + m; return `${pad(Math.floor(t / 60))}:${pad(t % 60)}`; };
const shortName = (name) => name.replace(/^Bếp Sáu\s+/, '');
/** Bỏ dấu để gõ "pho" vẫn ra "Phở" */
const fold = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase().trim();

/** Đọc Sức chứa thật để không gợi ý khung đã kín. */
function DeliveryTimes({ store }) {
  const { config, nowStr } = useApp();
  const [open, setOpen] = useState(false);
  const { data, reload, error } = useFetch(() => api(`/stores/${store.id}/slots`), [store.id, nowStr?.slice(0, 16)]);
  useLive('clock:changed', reload, []);
  useLive('order:changed', (o) => { if (o.storeId === store.id) reload(); }, [store.id]);
  useLive('menu:changed', (e) => { if (e.storeChanged && e.storeId === store.id) reload(); }, [store.id]);
  const limit = config?.orderLeadMinutes || 45;
  const nextDay = data?.find((day) => day.slots.some((slot) => slot.available));
  const next = nextDay?.slots.find((slot) => slot.available);
  const left = next && nowStr && nextDay === data[0] ? remaining(`${nextDay.date} ${shift(next.start, -limit)}:00`, nowStr) : null;

  return <>
    <button type="button" className="delivery-next" onClick={() => setOpen(true)} aria-haspopup="dialog">
      <Icon name="clock" />
      {next ? <span>Giao sớm nhất <b>{next.label}{nextDay !== data[0] && ' ngày mai'}</b>
        {left && <span className="cutoff">Còn {left} để đặt</span>}</span>
        : <span>{error ? 'Kiểm tra giờ giao' : !data ? 'Đang xem giờ giao…' : 'Chưa có khung giờ trống'}</span>}
      <Icon name="chevron" />
    </button>
    {open && <Modal title="Khung giờ giao" onClose={() => setOpen(false)}>
      <b>{store.name}</b><p className="small muted delivery-address">{store.address}. Giao tới {store.ward_names}.</p>
      {error && <button type="button" className="btn" onClick={reload}>Tải lại giờ giao</button>}
      <div className="delivery-schedule">
        {data?.map((day) => <div className="available-day" key={day.date}>
          <h3>{day.label} <span>{dateVN(day.date)}</span></h3>
          {day.slots.map((slot) => <div className="line small" key={slot.start}>
            <span>{slot.label}</span>
            <span className={slot.available ? 'available-count' : 'muted'} title={slot.reason || undefined}>
              {slot.available ? `Còn ${slot.capacity - slot.used} chỗ` : slot.reason?.split(' (')[0]}
            </span>
          </div>)}
        </div>)}
      </div>
      <p className="info-box">Chọn giờ khi xác nhận đơn. Đặt trước ít nhất {limit} phút.</p>
    </Modal>}
  </>;
}

/** Tính các dòng giỏ của đúng bếp này (giỏ của bếp khác không trộn vào) */
function useCartLines(store, dishes) {
  const { cart, config } = useApp();
  const other = cart.storeId && cart.storeId !== store.id && Object.keys(cart.items).length > 0;
  const lines = other ? [] : Object.entries(cart.items).map(([id, qty]) => ({
    dish: dishes.find((d) => d.id === Number(id)) ?? {
      id: Number(id), name: cart.names?.[id] || 'Món đã ngừng bán', price: 0, is_sold_out: 1, removed: true,
    },
    qty,
  }));
  const count = lines.reduce((s, l) => s + l.qty, 0);
  const subtotal = lines.reduce((s, l) => l.dish.is_sold_out ? s : s + l.dish.price * l.qty, 0);
  const min = config?.minSubtotal || 30000; const free = config?.freeShipSubtotal || 150000;
  const fee = !subtotal || subtotal >= free ? 0 : store.delivery_fee;
  const soldOut = lines.filter((l) => l.dish.is_sold_out);
  return { other, lines, count, subtotal, min, free, fee, soldOut, blocked: store.status !== 'open' || subtotal < min || soldOut.length > 0 };
}

/** Giỏ hàng khối: đầu khối màu mực, các món, thanh miễn phí giao, nút Đặt hàng khối cam */
export function CartSummary({ store, dishes }) {
  const { cartApi } = useApp();
  const { other, lines, count, subtotal, min, free, fee, soldOut, blocked } = useCartLines(store, dishes);
  const pct = Math.min(100, Math.round((subtotal / free) * 100));
  return (
    <section className="cartbox" aria-labelledby="cart-h">
      <div className="cart-head">
        <h2 id="cart-h"><Icon name="bag" /> Giỏ của bạn</h2>
        <span>{count ? `${count} món, từ ${store.name}` : store.name}</span>
      </div>
      {!lines.length ? (
        <div className="cart-empty">
          {other ? <><b>Giỏ đang có món của bếp khác</b>Mỗi đơn chỉ đặt từ một bếp.<div style={{ marginTop: 12 }}><button className="btn sm" onClick={() => cartApi.clear()}>Xóa giỏ để chọn ở bếp này</button></div></>
            : <><img src="/cap-long.svg" width="134" height="100" alt="" /><b>Giỏ hàng đang trống</b>Nhấn dấu + để thêm món bạn thích.</>}
        </div>
      ) : (
        <>
          <ul className="cart-lines">
            {lines.map((l) => (
              <li key={l.dish.id}>
                {l.dish.removed ? <div className="pic"><Icon name="info" /></div> : <DishThumb dish={l.dish} className="pic" />}
                <div className="grow">
                  <div className="row between top" style={{ gap: 6 }}>
                    <h3>{l.dish.name}</h3>
                    <button className="x" onClick={() => cartApi.setQty(store.id, l.dish.id, 0)} aria-label={`Bỏ ${l.dish.name}`}><Icon name="x" /></button>
                  </div>
                  {l.dish.is_sold_out ? <div className="small" style={{ color: 'var(--red)' }}>
                    {l.qty} × {l.dish.removed ? 'Ngừng bán' : 'Tạm hết'}
                  </div> : <div className="bot">
                    <span className="p num">{money(l.dish.price * l.qty)}</span>
                    <Qty value={l.qty} size="sm" onChange={(v) => cartApi.setQty(store.id, l.dish.id, v)} />
                  </div>}
                </div>
              </li>
            ))}
          </ul>
          <div className="cart-sum">
            <div className="sum-row"><span>Tạm tính</span><span>{money(subtotal)}</span></div>
            <div className="sum-row"><span>Phí giao hàng</span><span>{!subtotal ? '—' : fee ? money(fee) : 'Miễn phí'}</span></div>
            <div className="freeship">
              <div className="meter" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label="Tiến tới miễn phí giao"><i style={{ width: `${pct}%` }} /></div>
              <span>{subtotal < free ? <>Thêm <b>{money(free - subtotal)}</b> để được miễn phí giao</> : <b>Đơn này được miễn phí giao</b>}</span>
            </div>
            {subtotal < min && <div className="hint-box err"><Icon name="info" />Đơn tối thiểu {money(min)}. Thêm món để đặt được.</div>}
            {soldOut.length > 0 && <div className="hint-box err" role="alert"><Icon name="info" />Hãy bỏ món tạm hết hoặc ngừng bán trước khi đặt.</div>}
            {store.status !== 'open' && <div className="hint-box err" role="alert">Bếp đang tạm đóng, chưa thể nhận đơn.</div>}
            <div className="sum-total"><span>Tổng cộng</span><b>{money(subtotal + fee)}</b></div>
            {blocked
              ? <button className="btn pri block xl" disabled>Đặt hàng</button>
              : <Link className="btn pri block xl" to="/thanh-toan">Đặt hàng</Link>}
            <button className="btn ghost sm block" style={{ marginTop: 8 }} onClick={() => { if (window.confirm(`Bỏ hết ${count} món khỏi giỏ?`)) cartApi.clear(); }}>Xóa giỏ</button>
          </div>
        </>
      )}
      {store.status === 'open' && <Link className="group-link" to={`/nhom/moi?store=${store.id}`}><Icon name="users" />Mở đơn nhóm <Icon name="arrow" /></Link>}
    </section>
  );
}

/** Thanh giỏ dính đáy trên điện thoại: số món, tổng tiền, nút Xem giỏ */
function CartBar({ store, dishes }) {
  const { count, subtotal, fee } = useCartLines(store, dishes);
  if (!count) return null;
  return (
    <>
    <div className="cart-bar-pad" aria-hidden="true" />
    <div className="cart-bar">
      <span className="cb-ico"><Icon name="bag" /><b className="num">{count}</b></span>
      <span className="grow"><small>{count} món</small><b className="num">{money(subtotal + fee)}</b></span>
      <Link className="btn pri" to="/gio-hang">Xem giỏ</Link>
    </div>
    </>
  );
}

function DishCard({ d, q, onAdd, onView, groupName, paused }) {
  return (
    <div className={`card ${d.is_sold_out ? 'sold' : ''}`}>
      <DishThumb dish={d} onClick={onView}>
        {!d.is_sold_out && Number(d.rating) > 0 && <span className="rate"><Icon name="star" /><b>{Number(d.rating).toFixed(1)}</b><span>({d.rating_count})</span></span>}
        {groupName && <span className="grp">{groupName}</span>}
        {!!d.is_sold_out && <span className="out">Tạm hết</span>}
      </DishThumb>
      <div className="bd">
        <h3><button type="button" onClick={onView}>{d.name}</button></h3>
        <div className="ds">{d.description}</div>
        <div className="ft">
          <div>
            <div className="price">{money(d.price)}<small>/{d.unit.toLowerCase()}</small></div>
          </div>
          {q > 0 && !d.is_sold_out ? <Qty value={q} onChange={(v) => onAdd(v)} />
            : <button className="add-btn" disabled={!!d.is_sold_out || paused} onClick={() => onAdd(1)} aria-label={`Thêm ${d.name}`}><Icon name="plus" /></button>}
        </div>
      </div>
    </div>
  );
}

/** Thực đơn một bếp + giỏ cặp lồng */
function MenuBoard({ storeId }) {
  const { cart, cartApi, toast } = useApp();
  const { data, error, reload } = useFetch(() => api(`/stores/${storeId}/menu`), [storeId]);
  const cats = useFetch(() => api('/categories'), []);
  // Nhóm món và từ khóa nằm trên URL (?nhom=3&tim=pho) để tải lại hay gửi link vẫn giữ nguyên
  const [params, setParams] = useSearchParams();
  const cat = Number(params.get('nhom')) || 'all';
  const kw = params.get('tim') || '';
  const setParam = (k, v) => setParams((p) => { const n = new URLSearchParams(p); if (v === '' || v === 'all' || v == null) n.delete(k); else n.set(k, v); return n; }, { replace: true });
  const setCat = (v) => setParam('nhom', v);
  const setKw = (v) => setParam('tim', v);
  const [view, setView] = useState(null);
  useLive('menu:changed', (m) => {
    if (m.storeId == null || String(m.storeId) === String(storeId)) reload();
    if (m.storeId == null) cats.reload();
  }, [storeId]);

  const dishes = data?.dishes || [];
  const shown = useMemo(() => dishes.filter((d) => (cat === 'all' || d.category_id === cat) && fold(d.name).includes(fold(kw))), [dishes, cat, kw]);
  if (error) return <><ErrorBox error={error} /><button className="btn" onClick={reload}>Thử lại</button></>;
  if (cats.error) return <button className="btn" onClick={cats.reload}>Tải lại nhóm món</button>;
  if (!data || !cats.data) return <Loading />;
  const { store } = data;
  const paused = store.status !== 'open';
  const qtyOf = (id) => (cart.storeId === store.id ? cart.items[id] || 0 : 0);
  const add = (d, q) => {
    if (cart.storeId && cart.storeId !== store.id && Object.keys(cart.items).length) {
      if (!window.confirm('Giỏ hàng đang có món của bếp khác. Mỗi đơn chỉ đặt từ một bếp. Xóa giỏ cũ để chọn món ở đây?')) return;
    }
    cartApi.setQty(store.id, d.id, q, d.name);
    if (q === 1 && qtyOf(d.id) === 0) toast(`Đã thêm ${d.name}`);
  };
  const catName = (id) => cats.data.find((c) => c.id === id)?.name;
  const card = (d, grp) => <DishCard key={d.id} d={d} q={qtyOf(d.id)} paused={paused} onAdd={(v) => add(d, v)} onView={() => setView(d.id)} groupName={grp ? catName(d.category_id) : null} />;
  const usedCats = cats.data.filter((c) => dishes.some((d) => d.category_id === c.id));
  const sectioned = cat === 'all' && !kw.trim();

  return (
    <div className="layout-side">
      <div>
        {paused && <div className="warn-box">Bếp đang tạm đóng nên chưa nhận đơn. Bạn vẫn xem được thực đơn.</div>}
        <div className="menu-tools">
          <div className="menu-top">
            <h2>Thực đơn</h2>
            <label className="search"><Icon name="search" /><input className="input" type="search" name="tim" placeholder="Tìm món…" aria-label="Tìm món" autoComplete="off" spellCheck={false} enterKeyHint="search" value={kw} onChange={(e) => setKw(e.target.value)} /></label>
          </div>
          <label className="category-list">
            <select className="input" aria-label="Lọc nhóm món" value={cat} onChange={(e) => setCat(e.target.value)}>
              <option value="all">Tất cả nhóm món</option>
              {usedCats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
          <div className="chips">
            <button className={`chip ${cat === 'all' ? 'on' : ''}`} aria-pressed={cat === 'all'} onClick={() => setCat('all')}>Tất cả</button>
            {usedCats.map((c) => <button key={c.id} className={`chip ${cat === c.id ? 'on' : ''}`} aria-pressed={cat === c.id} onClick={() => setCat(c.id)}>{c.name}</button>)}
          </div>
        </div>
        {!shown.length && <Empty>{kw.trim() ? <>Không có món nào khớp “{kw}”. <button className="btn sm" onClick={() => setKw('')}>Xóa từ khóa</button></> : 'Nhóm này chưa có món.'}</Empty>}
        {sectioned ? usedCats.map((c) => {
          const list = dishes.filter((d) => d.category_id === c.id);
          return (
            <section className="menu-sec" key={c.id}>
              <h2>{c.name}<span>{list.length} món</span></h2>
              <div className="grid">{list.map((d) => card(d, false))}</div>
            </section>
          );
        }) : shown.length > 0 && (
          <section className="menu-sec">
            <h2>{kw.trim() ? `Kết quả cho “${kw.trim()}”` : catName(cat)}<span>{shown.length} món</span></h2>
            <div className="grid">{shown.map((d) => card(d, kw.trim() && cat === 'all'))}</div>
          </section>
        )}
      </div>
      <div className="sticky cart-col"><CartSummary store={store} dishes={dishes} /></div>
      <CartBar store={store} dishes={dishes} />
      {view && <DishModal dishId={view} onClose={() => setView(null)} />}
    </div>
  );
}

/** Trang chủ "/" và trang bếp "/cua-hang/:id" dùng chung: dải chọn bếp + giờ giao, rồi thực đơn */
export default function StoreMenu() {
  const { id } = useParams();
  const nav = useNavigate();
  const { user, cart, ward, setWard } = useApp();
  const all = useFetch(() => api('/stores'), []);
  const local = useFetch(() => ward ? api('/stores', { query: { wardId: ward } }) : null, [ward]);
  const { data: stores, error: storeError, loading } = ward ? local : all;
  useLive('menu:changed', (e) => {
    if (!e.storeChanged) return;
    all.reload();
    if (ward) local.reload();
  }, [ward]);
  const [params, setParams] = useSearchParams();
  const chosen = params.get('bep');
  const suggestWard = useRef(true);

  useEffect(() => {
    // Chỉ gợi ý địa chỉ lần đầu, không tự bật lại bộ lọc khách đã xóa.
    if (id || chosen || ward) suggestWard.current = false;
    if (!suggestWard.current || user?.role !== 'customer') return;
    let live = true;
    api('/auth/addresses').then((a) => {
      const d = a.find((x) => x.is_default) || a[0];
      if (live && d) setWard(d.ward_id);
    }).catch(() => {});
    return () => { live = false; };
  }, [user, id, chosen, ward, setWard]);

  if (storeError) return <main><div className="err-box">Không tải được danh sách bếp. <button className="btn sm" onClick={() => window.location.reload()}>Thử lại</button></div></main>;
  if (loading || !stores) return <main><Loading /></main>;
  const inList = (sid) => stores.some((s) => String(s.id) === String(sid));
  const current = [id, chosen, cart.storeId, localStorage.getItem('bs_store')].find((x) => x && inList(x)) || stores[0]?.id;
  const store = stores.find((s) => String(s.id) === String(current));
  const tabs = all.data?.length ? all.data : stores;
  const choose = (sid) => {
    localStorage.setItem('bs_store', sid);
    if (id) nav(`/cua-hang/${sid}`); else setParams({ bep: String(sid) });
  };

  return (
    <main>
      <section className="lunch-banner" aria-label="Bếp giao cơm">
        <img src="/bep-pho.svg" className="street" alt="" />
        <div className="lunch-content">
          <h1>Trưa nay ăn gì?</h1>
          {store && <DeliveryTimes store={store} key={store.id} />}
          <div className="kitchen-choice">
            {store && <label className="store-select">
              <Icon name="store" />
              <select value={current} aria-label="Chọn bếp" onChange={(e) => choose(e.target.value)}>
                {tabs.map((s) => <option value={s.id} key={s.id} disabled={!inList(s.id)}>
                  Bếp {shortName(s.name)}{!inList(s.id) ? ' (ngoài khu vực)' : ''}
                </option>)}
              </select>
              <Icon name="chevron" />
            </label>}
            {store && <span className="delivery-fee"><Icon name="bike" />{store.delivery_fee ? `Phí giao ${money(store.delivery_fee)}` : 'Miễn phí giao'}</span>}
          </div>
          {!stores.length && <p>Chưa có bếp giao đến đây. Hãy chọn phường khác.</p>}
        </div>
      </section>
      {current && <MenuBoard key={current} storeId={current} />}
    </main>
  );
}
