import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api, post } from '../../lib/api.js';
import { useApp, useFetch, useLive } from '../../lib/app.jsx';
import { money, remaining, dateTimeVN, dateVN } from '../../lib/format.js';
import { Loading, Empty, StatusPill, Meter, Stars } from '../../components/ui.jsx';
import OrderActions from '../../components/OrderActions.jsx';

export function beep() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    [0, 0.18].forEach((t) => {
      const o = ctx.createOscillator(); const g = ctx.createGain();
      o.frequency.value = 880; o.connect(g); g.connect(ctx.destination);
      g.gain.setValueAtTime(0.25, ctx.currentTime + t); g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + t + 0.15);
      o.start(ctx.currentTime + t); o.stop(ctx.currentTime + t + 0.16);
    });
  } catch { /* trình duyệt chặn âm thanh */ }
}

const allowedFor = (o) => ({
  pending: ['preparing', 'cancelled'], preparing: ['ready', 'cancelled'],
}[o.status] || []);

export function Ticket({ o, onDone, fresh, nowStr }) {
  const left = o.status === 'pending' && nowStr ? remaining(o.confirm_deadline, nowStr) : null;
  const mins = o.status === 'pending' && nowStr ? (new Date(o.confirm_deadline.replace(' ', 'T')) - new Date(nowStr.replace(' ', 'T'))) / 60000 : 99;
  const eaters = [...new Set(o.items.map((i) => i.eater_name))];
  return (
    <div className={`ticket ${mins < 10 ? 'urgent' : ''} ${fresh ? 'new' : ''}`}>
      <div className="hd"><Link to={`/don-hang/${o.id}`}><b>{o.code}</b></Link>{o.group_order_id ? <span className="pill brand">Đơn nhóm</span> : null}<StatusPill status={o.status} /></div>
      <div className="row between"><span className="slot-big">{o.slot_label}</span><b>{money(o.total)}</b></div>
      {o.status === 'pending' && <div className={`small ${mins < 10 ? '' : 'muted'}`} style={mins < 10 ? { color: 'var(--err)', fontWeight: 700 } : undefined}>
        Hạn xác nhận {o.confirm_deadline.slice(11, 16)}, {left ? `còn ${left}` : 'đã quá hạn'}</div>}
      {eaters.map((e) => (
        <div key={e || '-'}>
          {e && <div className="small"><b>{e}</b></div>}
          <ul>{o.items.filter((i) => i.eater_name === e).map((i, k) => <li key={k}>{i.quantity} × {i.dish_name}</li>)}</ul>
        </div>
      ))}
      {o.note && <div className="small warn-box" style={{ margin: 0 }}>{o.note}</div>}
      <div className="small muted">{o.recipient_name}, {o.recipient_phone}. {o.street}, {o.ward_name}</div>
      {o.shipper_name && <div className="small">{o.shipper_name}</div>}
      {o.cancel_reason && <div className="small" style={{ color: 'var(--err)' }}>Lý do hủy: {o.cancel_reason}</div>}
      <OrderActions order={o} allowed={allowedFor(o)} onDone={onDone} size="sm" />
    </div>
  );
}

const TABS = [
  ['pending', 'Chờ xác nhận', (o) => o.status === 'pending'],
  ['preparing', 'Đang chuẩn bị', (o) => o.status === 'preparing'],
  ['ready', 'Chờ giao', (o) => o.status === 'ready'],
  ['out', 'Đã rời bếp', (o) => ['delivering', 'delivered', 'failed'].includes(o.status)],
  ['cancelled', 'Đã hủy', (o) => o.status === 'cancelled'],
];

export function KitchenBoard() {
  const { user, nowStr } = useApp();
  const [tab, setTab] = useState('pending');
  const [day, setDay] = useState(0);
  const [fresh, setFresh] = useState(new Set());
  const date = nowStr ? (() => { const d = new Date(nowStr.slice(0, 10)); d.setDate(d.getDate() + day); return d.toISOString().slice(0, 10); })() : null;
  const { data, reload } = useFetch(() => (date ? api('/kitchen/orders', { query: { date } }) : Promise.resolve(null)), [date]);
  useLive('order:changed', () => reload(), [date]);
  useLive('order:new', (o) => { beep(); setFresh((s) => new Set(s).add(o.id)); reload(); }, [date]);
  useLive('clock:changed', () => reload(), [date]);
  if (!data) return <main><Loading /></main>;
  const list = data.filter(TABS.find((t) => t[0] === tab)[2]);
  return (
    <main>
      <div className="row between wrap">
        <div><h1>Đơn của {user.storeName}</h1><div className="muted small">Đơn mới hiện ngay kèm chuông báo. Đơn sắp quá Hạn xác nhận được tô đỏ.</div></div>
        <div className="chips" style={{ margin: 0 }}>
          <button className={`chip ${day === 0 ? 'on' : ''}`} onClick={() => setDay(0)}>Hôm nay</button>
          <button className={`chip ${day === 1 ? 'on' : ''}`} onClick={() => setDay(1)}>Ngày mai</button>
        </div>
      </div>
      <div className="tabs" style={{ marginTop: 10 }}>
        {TABS.map(([k, label, f]) => <button key={k} className={`tab ${tab === k ? 'on' : ''}`} onClick={() => setTab(k)}>{label}<span className="cnt">{data.filter(f).length}</span></button>)}
      </div>
      {!list.length ? <Empty>Không có đơn nào ở mục này ({dateVN(date)}).</Empty> : (
        <div className="tickets">{list.map((o) => <Ticket key={o.id} o={o} onDone={reload} fresh={fresh.has(o.id)} nowStr={nowStr} />)}</div>
      )}
    </main>
  );
}

// Danh sách cần nấu + Sức chứa từng khung
export function KitchenToday() {
  const { nowStr } = useApp();
  const date = nowStr?.slice(0, 10);
  const { data, reload } = useFetch(() => (date ? api('/kitchen/today', { query: { date } }) : Promise.resolve(null)), [date]);
  useLive('order:changed', () => reload(), [date]);
  if (!data) return <main><Loading /></main>;
  const total = {};
  data.slots.forEach((s) => s.cook.forEach((c) => { total[c.dish] = (total[c.dish] || 0) + c.qty; }));
  return (
    <main>
      <h1>Cần nấu hôm nay, {data.store.name}</h1>
      <p className="muted">Gộp từ các đơn chưa rời bếp (Chờ xác nhận, Đang chuẩn bị, Chờ giao) ngày {dateVN(data.date)}.</p>
      <div className="grid3">
        {data.slots.map((s) => (
          <div className="panel" key={s.slot}>
            <div className="row between"><span className="slot-big" style={{ fontSize: 28 }}>{s.label}</span><span className="small">{s.used}/{s.capacity} đơn</span></div>
            <Meter used={s.used} capacity={s.capacity} />
            <div className="row wrap small" style={{ margin: '8px 0' }}>
              {Object.entries(s.byStatus).map(([k, n]) => <span key={k}><StatusPill status={k} /> {n}</span>)}
            </div>
            {!s.cook.length ? <div className="muted small">Không có món cần nấu.</div> : (
              <table className="tbl cook-table"><tbody>{s.cook.map((c) => <tr key={c.dish}><td>{c.qty}</td><td>{c.dish}</td></tr>)}</tbody></table>
            )}
          </div>
        ))}
      </div>
      <div className="panel" style={{ marginTop: 14 }}>
        <h2>Tổng cả ngày</h2>
        {!Object.keys(total).length ? <div className="muted">Chưa có món nào.</div> : (
          <table className="tbl cook-table"><tbody>{Object.entries(total).sort((a, b) => b[1] - a[1]).map(([d, q]) => <tr key={d}><td>{q}</td><td>{d}</td></tr>)}</tbody></table>
        )}
      </div>
    </main>
  );
}

export function KitchenMenu() {
  const { toast, user } = useApp();
  const { data, reload } = useFetch(() => api('/kitchen/menu'), []);
  if (!data) return <main><Loading /></main>;
  const toggle = async (d) => {
    await post(`/kitchen/menu/${d.id}/sold-out`, { soldOut: !d.is_sold_out });
    toast(d.is_sold_out ? `Đã mở bán lại ${d.name}` : `Đã báo tạm hết ${d.name}`);
    reload();
  };
  return (
    <main style={{ maxWidth: 820 }}>
      <h1>Tạm hết món, {user.storeName}</h1>
      <p className="muted">Bật “Tạm hết” khi bếp không nấu được món. Khách sẽ không đặt được món đó ở bếp này cho tới khi bạn tắt. Giá và thực đơn do Quản trị viên quản lý.</p>
      <div className="panel table-wrap"><table className="tbl compact-table kitchen-stock">
        <thead><tr><th>Món</th><th>Nhóm</th><th>Giá</th><th>Trạng thái</th><th /></tr></thead>
        <tbody>{data.map((d) => (
          <tr key={d.id}><td>{d.emoji} <b>{d.name}</b></td><td>{d.category_name}</td><td>{money(d.price)}</td>
            <td>{d.is_sold_out ? <span className="pill err">Tạm hết</span> : <span className="pill ok">Đang bán</span>}</td>
            <td className="right"><button className={`btn sm ${d.is_sold_out ? 'ok' : 'danger'}`} onClick={() => toggle(d)}>{d.is_sold_out ? 'Mở bán lại' : 'Báo tạm hết'}</button></td></tr>
        ))}</tbody>
      </table></div>
    </main>
  );
}

export function KitchenReviews() {
  const { data } = useFetch(() => api('/kitchen/reviews'), []);
  if (!data) return <main><Loading /></main>;
  return (
    <main style={{ maxWidth: 860 }}>
      <h1>Khách nói gì về món của bếp</h1>
      <div className="panel list">
        {!data.length && <Empty>Chưa có đánh giá.</Empty>}
        {data.map((r, i) => (
          <div className="li" key={i}>
            <div className="row between"><b>{r.dish_name}</b><span className="muted small">{r.full_name}, đơn {r.code}, {dateTimeVN(r.updated_at)}</span></div>
            <Stars value={r.rating} />{r.comment && <div>{r.comment}</div>}
          </div>
        ))}
      </div>
    </main>
  );
}
