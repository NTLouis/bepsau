import { useState } from 'react';
import { api, post, put } from '../../lib/api.js';
import { useApp, useFetch } from '../../lib/app.jsx';
import { money, dateTimeVN } from '../../lib/format.js';
import { Loading, Modal, Field, ErrorBox } from '../../components/ui.jsx';

function VoucherForm({ v, onClose, onSaved, nowStr }) {
  const later = (() => { const d = new Date(nowStr.replace(' ', 'T')); d.setDate(d.getDate() + 30); return d; })();
  const fmt = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}T00:00`;
  const [f, setF] = useState(v ? { code: v.code, description: v.description, type: v.type, value: v.value, maxDiscount: v.max_discount ?? '', minSubtotal: v.min_subtotal,
    startsAt: v.starts_at.slice(0, 16).replace(' ', 'T'), endsAt: v.ends_at.slice(0, 16).replace(' ', 'T'), usageLimit: v.usage_limit ?? '' }
    : { code: '', description: '', type: 'percent', value: 10, maxDiscount: 20000, minSubtotal: 50000, startsAt: `${nowStr.slice(0, 10)}T00:00`, endsAt: fmt(later), usageLimit: 100 });
  const [err, setErr] = useState(null);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const save = async () => { try { if (v) await put(`/admin/vouchers/${v.id}`, f); else await post('/admin/vouchers', f); onSaved(); } catch (e) { setErr(e.message); } };
  return (
    <Modal title={v ? `Sửa mã ${v.code}` : 'Tạo mã giảm giá'} onClose={onClose} footer={<><button className="btn" onClick={onClose}>Hủy</button><button className="btn pri" onClick={save}>Lưu</button></>}>
      <ErrorBox error={err} />
      <div className="grid2">
        <Field label="Mã"><input className="input" autoComplete="off" spellCheck={false} value={f.code} onChange={(e) => setF({ ...f, code: e.target.value.toUpperCase() })} /></Field>
        <Field label="Loại"><select className="input" value={f.type} onChange={set('type')}><option value="percent">Giảm theo %</option><option value="fixed">Giảm số tiền cố định</option></select></Field>
        <Field label={f.type === 'percent' ? 'Phần trăm giảm' : 'Số tiền giảm (đ)'}><input className="input" type="number" value={f.value} onChange={set('value')} /></Field>
        {f.type === 'percent' && <Field label="Giảm tối đa (đ)" hint="Để trống = không giới hạn"><input className="input" type="number" value={f.maxDiscount} onChange={set('maxDiscount')} /></Field>}
        <Field label="Tạm tính tối thiểu (đ)"><input className="input" type="number" value={f.minSubtotal} onChange={set('minSubtotal')} /></Field>
        <Field label="Tổng số lượt" hint="Để trống = không giới hạn"><input className="input" type="number" value={f.usageLimit} onChange={set('usageLimit')} /></Field>
        <Field label="Bắt đầu"><input className="input" type="datetime-local" value={f.startsAt} onChange={set('startsAt')} /></Field>
        <Field label="Kết thúc"><input className="input" type="datetime-local" value={f.endsAt} onChange={set('endsAt')} /></Field>
      </div>
      <Field label="Mô tả cho khách"><input className="input" value={f.description} onChange={set('description')} /></Field>
      <div className="muted small">Mỗi khách dùng một lần mỗi mã; mỗi đơn một mã. Đơn bị hủy được trả lại lượt dùng.</div>
    </Modal>
  );
}

export default function Vouchers() {
  const { toast, nowStr } = useApp();
  const { data, reload } = useFetch(() => api('/admin/vouchers'), []);
  const [edit, setEdit] = useState(null);
  if (!data || !nowStr) return <Loading />;
  const state = (v) => {
    if (!v.is_active) return <span className="pill muted">Đã tắt</span>;
    if (v.ends_at < nowStr) return <span className="pill muted">Hết hạn</span>;
    if (v.starts_at > nowStr) return <span className="pill info">Chưa bắt đầu</span>;
    if (v.usage_limit != null && v.used_count >= v.usage_limit) return <span className="pill warn">Hết lượt</span>;
    return <span className="pill ok">Đang chạy</span>;
  };
  return (
    <div>
      <div className="row between"><h1>Mã giảm giá</h1><button className="btn pri" onClick={() => setEdit('new')}>+ Tạo mã</button></div>
      <div className="panel table-wrap"><table className="tbl compact-table voucher-table">
        <thead><tr><th>Mã</th><th>Mức giảm</th><th>Điều kiện</th><th>Thời gian</th><th>Đã dùng</th><th>Trạng thái</th><th /></tr></thead>
        <tbody>{data.map((v) => (
          <tr key={v.id}><td><span className="kbd">{v.code}</span><div className="muted small">{v.description}</div></td>
            <td data-label="Giảm">{v.type === 'percent' ? `${v.value}%${v.max_discount ? ` (tối đa ${money(v.max_discount)})` : ''}` : money(v.value)}</td>
            <td className="small">Đơn từ {money(v.min_subtotal)}</td>
            <td className="small nowrap">{dateTimeVN(v.starts_at)}<br />đến {dateTimeVN(v.ends_at)}</td>
            <td data-label="Đã dùng">{v.used_count}{v.usage_limit != null ? ` / ${v.usage_limit}` : ''}</td><td>{state(v)}</td>
            <td className="right nowrap"><button className="btn sm" onClick={() => setEdit(v)}>Sửa</button>{' '}
              <button className="btn sm" onClick={async () => { await post(`/admin/vouchers/${v.id}/active`, { active: !v.is_active }); reload(); }}>{v.is_active ? 'Tắt' : 'Bật'}</button></td></tr>
        ))}</tbody>
      </table></div>
      {edit && <VoucherForm v={edit === 'new' ? null : edit} nowStr={nowStr} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); reload(); toast('Đã lưu mã'); }} />}
    </div>
  );
}
