import { useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { api, post } from '../../lib/api.js';
import { useApp, useFetch, useLive } from '../../lib/app.jsx';
import { money, dateVN, dateTimeVN, remaining, STATUS } from '../../lib/format.js';
import { Loading, ErrorBox, StatusPill, Stars, StarInput, Modal, Field } from '../../components/ui.jsx';
import OrderActions from '../../components/OrderActions.jsx';

const FLOW = ['pending', 'preparing', 'ready', 'delivering', 'delivered'];

function ReviewModal({ order, item, current, onClose, onSaved }) {
  const { toast } = useApp();
  const [rating, setRating] = useState(current?.rating || 5);
  const [comment, setComment] = useState(current?.comment || '');
  const [err, setErr] = useState(null);
  const save = async () => {
    try { await post(`/orders/${order.id}/reviews`, { dishId: item.dish_id, rating, comment }); toast('Cảm ơn bạn đã đánh giá!'); onSaved(); }
    catch (e) { setErr(e.message); }
  };
  return (
    <Modal title={`Đánh giá: ${item.dish_name}`} onClose={onClose} footer={<><button className="btn" onClick={onClose}>Đóng</button><button className="btn pri" onClick={save}>Gửi đánh giá</button></>}>
      <ErrorBox error={err} />
      <Field label="Số sao"><StarInput value={rating} onChange={setRating} /></Field>
      <Field label="Nhận xét (không bắt buộc)"><textarea className="input" maxLength={500} value={comment} onChange={(e) => setComment(e.target.value)} /></Field>
    </Modal>
  );
}

export default function OrderDetail() {
  const { id } = useParams();
  const { nowStr, user } = useApp();
  const { data: o, error, reload } = useFetch(() => api(`/orders/${id}`), [id]);
  const [rev, setRev] = useState(null);
  useLive('order:changed', (x) => { if (String(x.id) === String(id)) reload(); }, [id]);
  useLive('clock:changed', () => reload(), [id]);
  if (error) return <main><ErrorBox error={error} /></main>;
  if (!o) return <main><Loading /></main>;
  const idx = FLOW.indexOf(o.status);
  const left = o.status === 'pending' && nowStr ? remaining(o.confirm_deadline, nowStr) : null;
  const eaters = [...new Set(o.items.map((i) => i.eater_name).filter(Boolean))];
  const dishIds = [...new Set(o.items.map((i) => i.dish_id))];
  return (
    <main>
      <div className="row between wrap">
        <div><h1>Đơn {o.code} {o.group_title && <span className="pill brand">Đơn nhóm: {o.group_title}</span>}</h1>
          <div className="muted">Đặt lúc {dateTimeVN(o.created_at)}, {o.store_name}</div></div>
        <StatusPill status={o.status} />
      </div>

      <div className="layout-side" style={{ marginTop: 14 }}>
        <div>
          <div className="panel">
            {['cancelled', 'failed'].includes(o.status) ? (
              <div className={o.status === 'failed' ? 'err-box' : 'warn-box'} style={{ marginBottom: 0 }}>
                <b>{STATUS[o.status].label}.</b> {o.status === 'cancelled' ? o.cancel_reason : o.events.at(-1)?.reason}
              </div>
            ) : (
              <div className="steps">{FLOW.map((s, i) => <div key={s} className={`st ${i <= idx ? 'done' : ''}`}>{STATUS[s].label}</div>)}</div>
            )}
            {o.status === 'pending' && (
              <div className="info-box small" style={{ marginTop: 12, marginBottom: 0 }}>
                Bếp cần xác nhận trước <b>{o.confirm_deadline.slice(11, 16)}</b>{left ? ` (còn ${left})` : ''}. Nếu quá hạn, đơn sẽ tự hủy để bạn kịp đặt chỗ khác.
              </div>
            )}
            <div className="row wrap" style={{ marginTop: 12 }}><OrderActions order={o} allowed={o.allowed} onDone={reload} /></div>
          </div>

          <div className="panel">
            <h2>Món đã đặt</h2>
            {(eaters.length ? eaters : [null]).map((e) => (
              <div key={e || 'all'} style={{ marginBottom: 8 }}>
                {e && <div className="small" style={{ fontWeight: 700, marginTop: 6 }}>{e}</div>}
                {o.items.filter((i) => i.eater_name === e).map((i) => (
                  <div className="line" key={i.id}><span>{i.quantity} × {i.dish_name} <span className="muted small">({money(i.unit_price)})</span></span><span>{money(i.unit_price * i.quantity)}</span></div>
                ))}
              </div>
            ))}
            <div className="line"><span>Tạm tính</span><span>{money(o.subtotal)}</span></div>
            {o.discount > 0 && <div className="line"><span>Giảm giá {o.voucher_code && <span className="kbd">{o.voucher_code}</span>}</span><span style={{ color: 'var(--ok)' }}>−{money(o.discount)}</span></div>}
            <div className="line"><span>Phí giao</span><span>{o.delivery_fee ? money(o.delivery_fee) : 'Miễn phí'}</span></div>
            <div className="line total"><span>Tổng thanh toán (COD)</span><span>{money(o.total)}</span></div>
          </div>

          {o.status === 'delivered' && user?.role === 'customer' && (
            <div className="panel">
              <h2>Đánh giá món</h2>
              {o.can_review ? <p className="muted small">Bạn có thể đánh giá hoặc sửa đánh giá tới {dateTimeVN(o.review_until)}.</p>
                : <p className="muted small">Đã hết hạn 3 ngày để đánh giá đơn này.</p>}
              <div className="list">
                {dishIds.map((did) => {
                  const it = o.items.find((i) => i.dish_id === did);
                  const r = o.reviews.find((x) => x.dish_id === did);
                  return (
                    <div className="li row between" key={did}>
                      <span>{it.dish_name}</span>
                      <span className="row">{r ? <Stars value={r.rating} /> : <span className="muted small">Chưa đánh giá</span>}
                        {o.can_review && <button className="btn sm" onClick={() => setRev({ item: it, current: r })}>{r ? 'Sửa' : 'Đánh giá'}</button>}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        <div>
          <div className="panel">
            <h2>Giao hàng</h2>
            <div className="line"><span className="muted">Khung giờ</span><b>{o.slot_label}, {dateVN(o.delivery_date)}</b></div>
            <div className="line"><span className="muted">Người nhận</span><span className="right">{o.recipient_name}<br />{o.recipient_phone}</span></div>
            <div className="line"><span className="muted">Địa chỉ</span><span className="right">{o.street}<br />phường {o.ward_name}</span></div>
            {o.note && <div className="line"><span className="muted">Ghi chú</span><span className="right">{o.note}</span></div>}
            <div className="line"><span className="muted">Cửa hàng</span><span className="right">{o.store_name}<br />{o.store_phone}</span></div>
            {o.shipper_name && <div className="line"><span className="muted">Shipper</span><span className="right">{o.shipper_name}<br />{o.shipper_phone}</span></div>}
          </div>
          <div className="panel">
            <h2>Lịch sử đơn</h2>
            <ul className="timeline">
              {o.events.map((e) => (
                <li key={e.id} className={`c-${e.to_status}`}>
                  <b>{STATUS[e.to_status]?.label}</b> <span className="muted small">{dateTimeVN(e.created_at)}</span>
                  <div className="small muted">{e.actor_label}</div>
                  {e.reason && <div className="small">“{e.reason}”</div>}
                </li>
              ))}
            </ul>
          </div>
          {user?.role === 'customer' && <Link to="/don-hang">Tất cả đơn của tôi</Link>}
        </div>
      </div>
      {rev && <ReviewModal order={o} item={rev.item} current={rev.current} onClose={() => setRev(null)} onSaved={() => { setRev(null); reload(); }} />}
    </main>
  );
}
