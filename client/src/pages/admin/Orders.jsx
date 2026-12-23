import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../lib/api.js';
import { useApp, useFetch, useLive } from '../../lib/app.jsx';
import { money, STATUS } from '../../lib/format.js';
import { Loading, StatusPill, Field } from '../../components/ui.jsx';

export default function AdminOrders() {
  const { nowStr } = useApp();
  const stores = useFetch(() => api('/admin/stores'), []);
  const [f, setF] = useState({ date: '', storeId: '', status: '', q: '' });
  const date = f.date || nowStr?.slice(0, 10);
  const { data, reload } = useFetch(() => (date ? api('/admin/orders', { query: { ...f, date } }) : Promise.resolve(null)), [date, f.storeId, f.status, f.q]);
  useLive('order:changed', () => reload(), [date, f.storeId, f.status, f.q]);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  return (
    <div>
      <h1>Đơn hàng toàn chuỗi</h1>
      <div className="row wrap">
        <Field label="Ngày giao"><input className="input" type="date" value={date || ''} onChange={set('date')} /></Field>
        <Field label="Cửa hàng"><select className="input" value={f.storeId} onChange={set('storeId')}><option value="">Tất cả</option>{stores.data?.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></Field>
        <Field label="Trạng thái"><select className="input" value={f.status} onChange={set('status')}><option value="">Tất cả</option>{Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select></Field>
        <Field label="Tìm mã đơn / SĐT (mọi ngày)"><input className="input" type="search" autoComplete="off" spellCheck={false} value={f.q} onChange={set('q')} placeholder="BS0019…" /></Field>
      </div>
      {!data ? <Loading /> : (
        <div className="panel table-wrap">
          <div className="muted small" style={{ marginBottom: 6 }}>{data.length} đơn. Quản trị viên được hủy đơn chưa rời bếp (mở chi tiết đơn).</div>
          <table className="tbl"><thead><tr><th>Mã</th><th>Cửa hàng</th><th>Khung</th><th>Người nhận</th><th>Shipper</th><th>Tổng</th><th>Trạng thái</th></tr></thead>
            <tbody>{data.map((o) => (
              <tr key={o.id}><td><Link to={`/don-hang/${o.id}`}><b>{o.code}</b></Link>{o.group_order_id ? <> <span className="pill brand">Nhóm</span></> : null}</td><td>{o.store_name}</td>
                <td className="nowrap">{o.slot}</td><td>{o.recipient_name}<div className="muted small">{o.recipient_phone}</div></td><td>{o.shipper_name || '–'}</td>
                <td>{money(o.total)}</td><td><StatusPill status={o.status} /></td></tr>
            ))}{!data.length && <tr><td colSpan={7} className="muted">Không có đơn.</td></tr>}</tbody></table>
        </div>
      )}
    </div>
  );
}
