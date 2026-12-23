// Nút chuyển Trạng thái đơn — chỉ hiện các bước máy chủ cho phép với người đang đăng nhập
import { useState } from 'react';
import { post } from '../lib/api.js';
import { useApp } from '../lib/app.jsx';
import { Modal, Field } from './ui.jsx';

const LABEL = {
  preparing: ['Xác nhận & nấu', 'pri'],
  ready: ['Đã đóng hộp – chờ giao', 'pri'],
  delivering: ['Nhận đơn đi giao', 'pri'],
  delivered: ['Đã giao & thu tiền', 'ok'],
  failed: ['Giao thất bại', 'danger'],
  cancelled: ['Hủy đơn', 'danger'],
};

export default function OrderActions({ order, allowed, onDone, size = '', total }) {
  const { config, user, toast } = useApp();
  const [ask, setAsk] = useState(null);
  const [reason, setReason] = useState('');
  const [failReason, setFailReason] = useState('');
  const [busy, setBusy] = useState(false);
  const go = async (to, extra = {}) => {
    setBusy(true);
    try {
      const r = await post(`/orders/${order.id}/status`, { to, ...extra });
      toast(`Đơn ${order.code}: ${config.statusLabel[to]}`);
      if (r.blocked) toast('Khách đã bị chặn đặt hàng do 3 lần không nhận trong 30 ngày', 'info');
      setAsk(null); setReason(''); setFailReason('');
      onDone?.();
    } catch (e) { toast(e.message, 'err'); } finally { setBusy(false); }
  };
  const click = (to) => {
    if (to === 'failed') return setAsk('failed');
    if (to === 'cancelled') {
      if (user.role === 'customer') { if (window.confirm(`Hủy đơn ${order.code}?`)) go('cancelled'); return; }
      return setAsk('cancelled');
    }
    if (to === 'delivered' && !window.confirm(`Xác nhận đã giao đơn ${order.code} và thu đủ ${(total ?? order.total).toLocaleString('vi-VN')}đ?`)) return;
    go(to);
  };
  if (!allowed?.length) return null;
  return (
    <>
      <div className="row wrap">
        {allowed.map((to) => (
          <button key={to} disabled={busy} className={`btn ${size} ${LABEL[to][1]}`} onClick={() => click(to)}>{LABEL[to][0]}</button>
        ))}
      </div>
      {ask === 'cancelled' && (
        <Modal title={`Hủy đơn ${order.code}`} onClose={() => setAsk(null)}
          footer={<><button className="btn" onClick={() => setAsk(null)}>Thôi</button><button className="btn danger fill" disabled={!reason.trim() || busy} onClick={() => go('cancelled', { reason })}>Hủy đơn</button></>}>
          <Field label="Lý do hủy (khách sẽ thấy lý do này)">
            <textarea className="input" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Hết nguyên liệu, bếp quá tải…" autoFocus />
          </Field>
          <div className="row wrap small">{['Hết nguyên liệu', 'Bếp quá tải, không kịp giao đúng giờ', 'Khách yêu cầu hủy qua điện thoại'].map((t) => <button key={t} className="chip" onClick={() => setReason(t)}>{t}</button>)}</div>
        </Modal>
      )}
      {ask === 'failed' && (
        <Modal title={`Giao thất bại: đơn ${order.code}`} onClose={() => setAsk(null)}
          footer={<><button className="btn" onClick={() => setAsk(null)}>Thôi</button><button className="btn danger fill" disabled={!failReason || busy} onClick={() => go('failed', { failReason, reason })}>Xác nhận</button></>}>
          <Field label="Lý do giao thất bại">
            {Object.entries(config.failReasons).map(([k, v]) => (
              <label key={k} className="check" style={{ padding: '4px 0' }}><input type="radio" name="fr" checked={failReason === k} onChange={() => setFailReason(k)} /> {v}</label>
            ))}
          </Field>
          {failReason === 'customer_refused' && <div className="warn-box small">Lý do này tính là lỗi của khách. Khách có 3 lần trong 30 ngày sẽ bị chặn đặt hàng.</div>}
          <Field label="Ghi chú thêm (không bắt buộc)"><input className="input" value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
        </Modal>
      )}
    </>
  );
}
