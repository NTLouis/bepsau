import { useState } from 'react';
import { api, post, put } from '../../lib/api.js';
import { useApp, useFetch } from '../../lib/app.jsx';
import { ROLE, dateVN } from '../../lib/format.js';
import { Loading, Modal, Field, ErrorBox } from '../../components/ui.jsx';

function NewStaff({ stores, onClose, onSaved }) {
  const [f, setF] = useState({ role: 'kitchen', storeId: stores[0]?.id, fullName: '', phone: '', email: '', password: '' });
  const [err, setErr] = useState(null);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const save = async () => { try { await post('/admin/users', f); onSaved(); } catch (e) { setErr(e.message); } };
  return (
    <Modal title="Tạo tài khoản nhân viên" onClose={onClose} footer={<><button className="btn" onClick={onClose}>Hủy</button><button className="btn pri" onClick={save}>Tạo</button></>}>
      <ErrorBox error={err} />
      <div className="grid2">
        <Field label="Vai trò"><select className="input" value={f.role} onChange={set('role')}><option value="kitchen">Nhân viên bếp</option><option value="shipper">Shipper</option></select></Field>
        <Field label="Thuộc cửa hàng"><select className="input" value={f.storeId} onChange={set('storeId')}>{stores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></Field>
      </div>
      <Field label="Họ tên"><input className="input" value={f.fullName} onChange={set('fullName')} /></Field>
      <div className="grid2">
        <Field label="Số điện thoại"><input className="input" type="tel" inputMode="numeric" autoComplete="off" value={f.phone} onChange={set('phone')} /></Field>
        <Field label="Email (không bắt buộc)"><input className="input" type="email" autoComplete="off" spellCheck={false} value={f.email} onChange={set('email')} /></Field>
      </div>
      <Field label="Mật khẩu ban đầu" hint="Nhân viên tự đổi sau khi đăng nhập"><input className="input" autoComplete="new-password" spellCheck={false} value={f.password} onChange={set('password')} /></Field>
    </Modal>
  );
}

export default function Users() {
  const { toast, user: me } = useApp();
  const [role, setRole] = useState('');
  const [kw, setKw] = useState('');
  const { data, reload } = useFetch(() => api('/admin/users', { query: { role, q: kw } }), [role, kw]);
  const stores = useFetch(() => api('/admin/stores'), []);
  const [creating, setCreating] = useState(false);
  const [reset, setReset] = useState(null);
  const [pw, setPw] = useState('');
  if (!data || !stores.data) return <Loading />;
  const act = async (fn, msg) => { try { await fn(); toast(msg); reload(); } catch (e) { toast(e.message, 'err'); } };
  return (
    <div>
      <div className="row between"><h1>Tài khoản</h1><button className="btn pri" onClick={() => setCreating(true)}>+ Tạo Nhân viên bếp / Shipper</button></div>
      <div className="row wrap">
        <div className="chips" style={{ margin: 0 }}>{[['', 'Tất cả'], ['customer', 'Khách hàng'], ['kitchen', 'Nhân viên bếp'], ['shipper', 'Shipper'], ['admin', 'Quản trị viên']].map(([k, l]) =>
          <button key={k} className={`chip ${role === k ? 'on' : ''}`} onClick={() => setRole(k)}>{l}</button>)}</div>
        <input className="input" style={{ maxWidth: 260 }} placeholder="Tìm tên, SĐT, email…" aria-label="Tìm tài khoản" type="search" autoComplete="off" value={kw} onChange={(e) => setKw(e.target.value)} />
      </div>
      <div className="panel table-wrap" style={{ marginTop: 12 }}>
        <table className="tbl"><thead><tr><th>Họ tên</th><th>Vai trò</th><th>Liên hệ</th><th>Cửa hàng</th><th>Tình trạng</th><th /></tr></thead>
          <tbody>{data.map((u) => (
            <tr key={u.id} className={u.is_locked ? 'dim' : ''}>
              <td><b>{u.full_name}</b><div className="muted small">từ {dateVN(u.created_at)}{u.role === 'customer' ? `, ${u.order_count} đơn` : ''}</div></td>
              <td>{ROLE[u.role]}</td>
              <td className="small">{u.phone}<div className="muted">{u.email}</div></td>
              <td>{['kitchen', 'shipper'].includes(u.role) ? (
                <select className="input" aria-label={`Cửa hàng của ${u.full_name}`} style={{ padding: '4px 8px', minWidth: 120 }} value={u.store_id || ''} onChange={(e) => act(() => put(`/admin/users/${u.id}/store`, { storeId: e.target.value }), 'Đã đổi cửa hàng')}>
                  {stores.data.map((s) => <option key={s.id} value={s.id}>{s.name.replace('Bếp Sáu ', '')}</option>)}</select>) : '–'}</td>
              <td className="small">
                {u.is_locked ? <span className="pill muted">Khóa tài khoản</span> : <span className="pill ok">Hoạt động</span>}{' '}
                {u.order_blocked ? <span className="pill err">Chặn đặt hàng</span> : null}
                {u.role === 'customer' && u.refused_30d > 0 && <div className="muted">{u.refused_30d}/3 lần không nhận hàng (30 ngày)</div>}
              </td>
              <td className="right nowrap">
                {u.order_blocked ? <button className="btn sm ok" onClick={() => act(() => post(`/admin/users/${u.id}/unblock`), 'Đã gỡ chặn đặt hàng')}>Gỡ chặn</button> : null}{' '}
                <button className="btn sm" onClick={() => { setReset(u); setPw(''); }}>Đặt lại mật khẩu</button>{' '}
                {u.id !== me.id && <button className={`btn sm ${u.is_locked ? '' : 'danger'}`} onClick={() => act(() => post(`/admin/users/${u.id}/lock`, { locked: !u.is_locked }), u.is_locked ? 'Đã mở khóa' : 'Đã khóa tài khoản')}>{u.is_locked ? 'Mở khóa' : 'Khóa'}</button>}
              </td>
            </tr>))}</tbody></table>
      </div>
      {creating && <NewStaff stores={stores.data} onClose={() => setCreating(false)} onSaved={() => { setCreating(false); reload(); toast('Đã tạo tài khoản'); }} />}
      {reset && (
        <Modal title={`Đặt lại mật khẩu: ${reset.full_name}`} onClose={() => setReset(null)}
          footer={<><button className="btn" onClick={() => setReset(null)}>Hủy</button><button className="btn pri" disabled={pw.length < 6} onClick={() => act(() => post(`/admin/users/${reset.id}/reset-password`, { password: pw }), 'Đã đặt lại mật khẩu').then(() => setReset(null))}>Lưu</button></>}>
          <p className="muted small">Không có SMS/email khi chạy trên máy, nên Quản trị viên đặt mật khẩu mới rồi báo trực tiếp cho người dùng.</p>
          <Field label="Mật khẩu mới (≥ 6 ký tự)"><input className="input" autoComplete="new-password" spellCheck={false} value={pw} onChange={(e) => setPw(e.target.value)} autoFocus /></Field>
        </Modal>
      )}
    </div>
  );
}
