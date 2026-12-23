import { useEffect, useMemo, useState } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import { api, post, put, del } from '../../lib/api.js';
import { useApp, useFetch, useLive } from '../../lib/app.jsx';
import useOrderQuote from '../../lib/useOrderQuote.js';
import { getSocket } from '../../lib/socket.js';
import { money, dateVN, remaining, GROUP_STATUS, memberKey } from '../../lib/format.js';
import { Loading, ErrorBox, Qty, DishThumb, Field } from '../../components/ui.jsx';
import { VoucherBox, Totals } from './Checkout.jsx';

export default function GroupPage() {
  const { token } = useParams();
  const { user } = useApp();
  return <Group key={`${token}:${user?.id || 'guest'}`} token={token} />;
}

function Group({ token }) {
  const { user, nowStr, toast, socketVer } = useApp();
  const nav = useNavigate();
  const [key] = useState(() => memberKey(user?.id));
  const nameKey = `bs_member_name:${user?.id || 'guest'}`;
  const [name, setName] = useState(() => sessionStorage.getItem(nameKey) || '');
  const [nameDraft, setNameDraft] = useState(name || user?.fullName || '');
  const [cat, setCat] = useState('all');
  const [placeError, setPlaceError] = useState(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const { data: catList } = useFetch(() => api('/categories'), []);
  const { data: g, reload: load, error: groupError } = useFetch(
    () => api(`/groups/${token}`, { query: { memberKey: key } }), [token, key],
  );
  const { data: menu, reload: loadMenu, error: menuError } = useFetch(
    () => g && api(`/stores/${g.storeId}/menu`), [g?.storeId],
  );
  const err = groupError || menuError;

  useEffect(() => {
    if (!socketVer) return undefined;
    const s = getSocket();
    const join = () => {
      s.emit('group:join', token);
      load();
      loadMenu();
    };
    if (s.connected) join();
    s.on('connect', join);
    return () => {
      s.off('connect', join);
      if (s.connected) s.emit('group:leave', token);
    };
  }, [token, socketVer, load, loadMenu]);
  useLive('group:changed', (x) => { if (x.token === token) load(); }, [token]);
  useLive('menu:changed', (m) => {
    if (g && (m.storeId == null || m.storeId === g.storeId)) { loadMenu(); load(); }
  }, [g?.storeId]);

  const items = useMemo(() => (g?.items || []).map((i) => ({ dishId: i.dish_id, quantity: i.quantity })), [g]);
  const pricing = useOrderQuote(g?.storeId, items, g?.isLeader && g.status === 'locked');
  const { quote, confirmation } = pricing;

  const mine = useMemo(() => Object.fromEntries((g?.items || []).filter((i) => i.mine).map((i) => [i.dish_id, i.quantity])), [g]);
  const members = useMemo(() => {
    const m = new Map();
    (g?.items || []).forEach((i) => { const k = i.member_key || i.member_name + (i.mine ? '*' : ''); if (!m.has(k)) m.set(k, { name: i.member_name, mine: i.mine, key: i.member_key, items: [] }); m.get(k).items.push(i); });
    return [...m.values()].sort((a, b) => b.mine - a.mine);
  }, [g]);

  if (err) return <main><ErrorBox error={err} /><button className="btn" onClick={() => { load(); loadMenu(); }}>Thử lại</button> <Link to="/">Về trang chủ</Link></main>;
  if (!g || !menu) return <main><Loading /></main>;
  const editable = g.status === 'open';
  const left = nowStr ? remaining(g.deadline, nowStr) : null;
  const link = `${window.location.origin}/nhom/${token}`;

  const handleChangeError = (e) => {
    toast(e.message, 'err');
    if (e.status === 409) load();
  };
  const setQty = async (dishId, q) => {
    try { await put(`/groups/${token}/items`, { memberKey: key, memberName: name, dishId, quantity: Math.max(0, q) }); load(); }
    catch (e) { handleChangeError(e); }
  };
  const leader = async (action) => {
    setPlaceError(null);
    try { await post(`/groups/${token}/${action}`); load(); }
    catch (e) { handleChangeError(e); }
  };
  const place = async () => {
    if (!confirmation || busy) return;
    setPlaceError(null);
    setBusy(true);
    try {
      const o = await post(`/groups/${token}/place`, { ...confirmation, note });
      toast(`Đã đặt đơn nhóm ${o.code}`);
      nav(`/don-hang/${o.id}`);
    } catch (e) {
      setPlaceError(e.message);
      if (e.status === 409 || e.status === 400) await load();
    } finally { setBusy(false); }
  };

  const header = (
    <div className="panel" style={{ marginBottom: 14 }}>
      <div className="row between wrap">
        <div>
          <h1>{g.title}</h1>
          <div className="muted">Trưởng nhóm <b>{g.leaderName}</b>, {g.storeName}, giao <b>{g.slotLabel} {dateVN(g.deliveryDate)}</b> tới {g.street}, phường {g.wardName}</div>
        </div>
        <span className="pill brand" style={{ fontSize: 14 }}>{GROUP_STATUS[g.status]}</span>
      </div>
      {['open', 'locked'].includes(g.status) && <div className="small" style={{ marginTop: 8 }}>⏳ Hạn chọn món: trước <b>{g.deadline.slice(11, 16)}</b>{left ? ` (còn ${left})` : ''}. Quá hạn mà Trưởng nhóm chưa đặt, đơn nhóm tự hết hạn.</div>}
      {g.status === 'placed' && <div className="ok-box" style={{ marginTop: 10, marginBottom: 0 }}>Trưởng nhóm đã đặt: đơn <b>{g.orderCode}</b>. {g.orderId && <Link to={`/don-hang/${g.orderId}`}>Theo dõi đơn</Link>}</div>}
      {g.status === 'locked' && <div className="warn-box" style={{ marginTop: 10, marginBottom: 0 }}>Trưởng nhóm đã khóa nhóm để chốt đơn nên không thêm/sửa món được nữa.</div>}
      {['expired', 'cancelled'].includes(g.status) && <div className="err-box" style={{ marginTop: 10, marginBottom: 0 }}>Đơn nhóm đã {GROUP_STATUS[g.status].toLowerCase()}.</div>}
      {g.isLeader && ['open', 'locked'].includes(g.status) && (
        <div className="share-link" style={{ marginTop: 12 }}>
          <input className="input" readOnly aria-label="Link mời vào nhóm" value={link} onFocus={(e) => e.target.select()} />
          <button className="btn" onClick={() => { navigator.clipboard?.writeText(link); toast('Đã sao chép link mời'); }}>Sao chép link mời</button>
        </div>
      )}
    </div>
  );

  if (!name && editable) {
    return (
      <main style={{ maxWidth: 520 }}>{header}
        <form className="panel" onSubmit={(e) => { e.preventDefault(); if (nameDraft.trim()) { sessionStorage.setItem(nameKey, nameDraft.trim()); setName(nameDraft.trim()); } }}>
          <h2>Bạn tên gì?</h2>
          <p className="muted small">Tên sẽ được dán lên hộp cơm của bạn. Không cần tài khoản.</p>
          <Field label="Tên của bạn"><input className="input" value={nameDraft} onChange={(e) => setNameDraft(e.target.value)} maxLength={60} autoFocus /></Field>
          <button className="btn pri">Vào chọn món</button>
        </form>
      </main>
    );
  }

  const cats = (catList || []).filter((c) => menu.dishes.some((d) => d.category_id === c.id));
  return (
    <main>
      {header}
      <div className="layout-side">
        <div>
          {editable && (
            <>
              <div className="row between" style={{ marginBottom: 8 }}>
                <h2 style={{ margin: 0 }}>Chọn món cho <span style={{ color: 'var(--brand-d)' }}>{name}</span></h2>
                <button className="btn sm ghost" onClick={() => { sessionStorage.removeItem(nameKey); setName(''); }}>Đổi tên</button>
              </div>
              <div className="chips"><button className={`chip ${cat === 'all' ? 'on' : ''}`} onClick={() => setCat('all')}>Tất cả</button>
                {cats.map((c) => <button key={c.id} className={`chip ${cat === c.id ? 'on' : ''}`} onClick={() => setCat(c.id)}>{c.icon} {c.name}</button>)}</div>
              <div className="grid">
                {menu.dishes.filter((d) => cat === 'all' || d.category_id === cat).map((d) => (
                  <div className="card" key={d.id}>
                    <DishThumb dish={d}>{!!d.is_sold_out && <div className="out">Tạm hết</div>}</DishThumb>
                    <div className="bd"><h3>{d.name}</h3><div className="ds">{d.description}</div>
                      <div className="ft"><span className="price">{money(d.price)}</span>
                        {d.is_sold_out ? <span className="pill err">Tạm hết</span> : mine[d.id] ? <Qty value={mine[d.id]} max={20} onChange={(v) => setQty(d.id, v)} />
                          : <button className="btn pri sm" onClick={() => setQty(d.id, 1)}>+ Chọn</button>}</div></div>
                  </div>
                ))}
              </div>
            </>
          )}
          {!editable && <div className="panel"><p className="muted">Không thể chọn món lúc này.</p></div>}
        </div>
        <div className="sticky">
          <div className="panel">
            <h2>Giỏ chung: {members.length} người, {g.items.reduce((s, i) => s + i.quantity, 0)} món</h2>
            {members.map((m) => (
              <div key={m.key || m.name} className={`member-block ${m.mine ? 'mine' : ''}`}>
                <div className="row between"><b>{m.name}{m.mine ? ' (bạn)' : ''}</b>
                  {g.isLeader && m.key && !m.mine && (editable || (g.status === 'locked' && members.length > 1)) && <button className="btn sm ghost danger" disabled={busy} onClick={async () => {
                    try { await del(`/groups/${token}/members/${m.key}`); load(); }
                    catch (e) { handleChangeError(e); }
                  }}>Bỏ</button>}</div>
                {g.isLeader && !m.mine && g.status === 'locked' && members.length === 1 &&
                  <div className="muted small">Hãy mở lại nhóm nếu cần bỏ phần cuối cùng.</div>}
                {m.items.map((i) => {
                  const dish = menu.dishes.find((d) => d.id === i.dish_id);
                  const warning = !dish ? 'Không còn bán tại bếp này' : dish.is_sold_out ? 'Tạm hết' : '';
                  return (
                    <div className="line small" key={i.id}>
                      <div>
                        <span>{i.quantity} × {i.name}</span>
                        {(editable || g.status === 'locked') && warning && <div style={{ color: 'var(--err)' }}>{warning}</div>}
                      </div>
                      <div className="right">
                        <span className="nowrap">{money(i.price * i.quantity)}</span>
                        {editable && i.mine && <div><button type="button" aria-label={`Bỏ ${i.name}`} className="btn sm ghost danger" onClick={() => setQty(i.dish_id, 0)}>Bỏ món</button></div>}
                      </div>
                    </div>
                  );
                })}
              </div>
            ))}
            {!members.length && <div className="muted small">Chưa ai chọn món. Gửi link mời cho đồng nghiệp nhé!</div>}
            <div className="line total"><span>Tạm tính</span><span>{money(g.subtotal)}</span></div>
            {g.isLeader && ['open', 'locked'].includes(g.status) && (
              <div style={{ marginTop: 12 }}>
                <ErrorBox error={placeError} />
                {g.status === 'open'
                  ? <button className="btn dark block" disabled={!g.items.length} onClick={() => leader('lock')}>Khóa nhóm để chốt đơn</button>
                  : (
                    <>
                      <VoucherBox pricing={pricing} busy={busy} />
                      <div style={{ marginTop: 8 }}><Totals pricing={pricing} /></div>
                      <Field label="Ghi chú"><input className="input" value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} /></Field>
                      <button className="btn pri block lg" disabled={busy || !confirmation} onClick={place}>Đặt đơn nhóm{quote ? `, tổng ${money(quote.total)}` : ''}</button>
                      <button className="btn ghost block" disabled={busy} style={{ marginTop: 6 }} onClick={() => leader('unlock')}>Mở lại cho mọi người sửa</button>
                    </>
                  )}
                <button className="btn ghost danger block sm" disabled={busy} style={{ marginTop: 6 }} onClick={() => window.confirm('Hủy đơn nhóm này?') && leader('cancel')}>Hủy đơn nhóm</button>
              </div>
            )}
          </div>
        </div>
      </div>
    </main>
  );
}
