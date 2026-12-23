import { useEffect, useMemo, useState } from 'react';
import { useNavigate, Navigate, Link } from 'react-router-dom';
import { api, post } from '../../lib/api.js';
import { useApp, useFetch, useLive } from '../../lib/app.jsx';
import useOrderQuote from '../../lib/useOrderQuote.js';
import { money } from '../../lib/format.js';
import { Loading, ErrorBox, Field } from '../../components/ui.jsx';
import SlotPicker from '../../components/SlotPicker.jsx';
import AddressPicker from '../../components/AddressPicker.jsx';

export function VoucherBox({ pricing, busy }) {
  const { quote, apply, pending } = pricing;
  const [code, setCode] = useState('');
  const [vouchers, setVouchers] = useState([]);
  useEffect(() => { api('/orders/vouchers').then(setVouchers).catch(() => {}); }, []);
  return (
    <div>
      <div className="row wrap">
        <input className="input" style={{ flex: '1 1 155px' }} name="voucher" aria-label="Mã giảm giá" autoComplete="off" spellCheck={false} autoCapitalize="characters" placeholder="Nhập mã giảm giá" disabled={busy} value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} />
        <button type="button" className="btn" disabled={busy || pending || !code.trim()} onClick={() => apply(code)}>Áp dụng</button>
        {quote?.voucher && <button type="button" className="btn ghost" disabled={busy} onClick={() => { setCode(''); apply(''); }}>Bỏ mã</button>}
      </div>
      {quote?.voucherError && <div className="err-box small" style={{ marginTop: 8 }}>{quote.voucherError}</div>}
      {quote?.voucher && <div className="ok-box small" style={{ marginTop: 8 }}>Đã áp dụng {quote.voucher.code}: {quote.voucher.description}</div>}
      {vouchers.filter((v) => !v.used).length > 0 && (
        <div className="row wrap small" style={{ marginTop: 8 }}>
          <span className="muted">Mã gợi ý</span>
          {vouchers.filter((v) => !v.used).map((v) => (
            <button type="button" key={v.code} className="chip" disabled={busy || pending} title={v.description} onClick={() => { setCode(v.code); apply(v.code); }}>{v.code}</button>
          ))}
        </div>
      )}
    </div>
  );
}

export function Totals({ pricing }) {
  const { config } = useApp();
  const { quote: q, pending, error, retry } = pricing;
  if (pending) return <div role="status" className="muted small">Đang tính tổng thanh toán…</div>;
  if (error) return <><ErrorBox error={error} /><button className="btn sm" onClick={retry}>Tính lại</button></>;
  if (!q) return null;
  return (
    <>
      <div className="line"><span>Tạm tính</span><span>{money(q.subtotal)}</span></div>
      {q.discount > 0 && <div className="line"><span>Giảm giá</span><span style={{ color: 'var(--ok)' }}>−{money(q.discount)}</span></div>}
      <div className="line"><span>Phí giao</span><span>{q.deliveryFee ? money(q.deliveryFee) : 'Miễn phí'}</span></div>
      <div className="line total"><span>Tổng thanh toán</span><span>{money(q.total)}</span></div>
      <div className="muted small">Thanh toán tiền mặt khi nhận hàng (COD)</div>
      {q.belowMinimum && <ErrorBox error={`Đơn tối thiểu ${money(config.minSubtotal)}. Vui lòng chọn thêm món.`} />}
    </>
  );
}

export default function Checkout() {
  const { user, cart, cartApi, toast } = useApp();
  const nav = useNavigate();
  const [addr, setAddr] = useState(null);
  const [slot, setSlot] = useState(null);
  const [note, setNote] = useState('');
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);
  const items = useMemo(() => Object.entries(cart.items).map(([dishId, quantity]) => ({ dishId: Number(dishId), quantity })), [cart.items]);
  const { data: menu, error, reload } = useFetch(() => cart.storeId && api(`/stores/${cart.storeId}/menu`), [cart.storeId]);
  const pricing = useOrderQuote(cart.storeId, items);
  const { quote, confirmation, retry } = pricing;
  useLive('menu:changed', ({ storeId, storeChanged }) => {
    if (storeId != null && Number(storeId) !== cart.storeId) return;
    retry();
    if (storeChanged) reload();
  }, [cart.storeId, retry, reload]);
  useEffect(() => {
    if (addr && menu && !menu.wards.some((w) => w.id === addr.ward_id)) setAddr(null);
  }, [addr, menu]);

  if (!user) return <Navigate to="/dang-nhap?back=/thanh-toan" replace />;
  if (!cart.storeId || !items.length) return <Navigate to="/gio-hang" replace />;
  if (error) return <main><ErrorBox error={error} /><button className="btn" onClick={reload}>Thử lại</button></main>;
  if (!menu) return <main><Loading /></main>;

  const place = async () => {
    if (!confirmation || busy || menu.store.status !== 'open') return;
    setErr(null);
    if (!addr) return setErr('Vui lòng chọn địa chỉ giao');
    if (!slot) return setErr('Vui lòng chọn khung giờ giao');
    setBusy(true);
    try {
      const o = await post('/orders', {
        storeId: cart.storeId, deliveryDate: slot.date, slotStart: slot.slot, recipientName: addr.recipient_name, recipientPhone: addr.recipient_phone,
        street: addr.street, wardId: addr.ward_id, note, items, ...confirmation,
      });
      cartApi.clear();
      toast(`Đặt hàng thành công! Mã đơn ${o.code}`);
      nav(`/don-hang/${o.id}`);
    } catch (e) {
      setErr(e.message);
      if (e.status === 409 || e.status === 400) pricing.refresh();
    } finally { setBusy(false); }
  };

  return (
    <main>
      <h1>Xác nhận đặt hàng</h1>
      <p className="muted">Từ <b>{menu.store.name}</b>. <Link to="/gio-hang">Sửa giỏ hàng</Link></p>
      {user.orderBlocked && <div className="err-box">Tài khoản đang bị <b>chặn đặt hàng</b> vì đã nhiều lần không nhận hàng trong 30 ngày. Vui lòng liên hệ Bếp Sáu để được mở lại.</div>}
      <div className="layout-side">
        <div>
          <div className="panel"><h2>1. Địa chỉ giao</h2>
            <AddressPicker storeWardIds={menu.wards.map((w) => w.id)} value={addr} onChange={setAddr} /></div>
          <div className="panel"><h2>2. Khung giờ giao</h2><SlotPicker storeId={menu.store.id} value={slot} onChange={setSlot} /></div>
          <div className="panel"><h2>3. Ghi chú & mã giảm giá</h2>
            <Field label="Ghi chú cho bếp / shipper"><textarea className="input" value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} placeholder="Ít cơm, gọi trước khi lên tầng…" /></Field>
            <VoucherBox pricing={pricing} busy={busy} />
          </div>
        </div>
        <div className="sticky">
          <div className="panel rim">
            <h2>Đơn của bạn</h2>
            {quote?.lines.map((l) => <div className="line small" key={l.dishId}><span>{l.quantity} × {l.name}</span><span>{money(l.unitPrice * l.quantity)}</span></div>)}
            <Totals pricing={pricing} />
            {slot && <div className="info-box small" style={{ marginTop: 10 }}>Giao lúc {slot.label}, ngày {slot.date.split('-').reverse().join('/')}</div>}
            <ErrorBox error={err} />
            {menu.store.status !== 'open' && <ErrorBox error="Bếp đang tạm đóng, chưa thể nhận đơn." />}
            <button className="btn pri block lg" style={{ marginTop: 8 }} disabled={busy || user.orderBlocked || !confirmation || menu.store.status !== 'open'} onClick={place}>
              {busy ? 'Đang đặt…' : quote ? `Đặt hàng, tổng ${money(quote.total)}` : 'Đặt hàng'}
            </button>
          </div>
        </div>
      </div>
    </main>
  );
}
