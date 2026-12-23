import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api, post, put, del } from '../../lib/api.js';
import { useApp, useFetch } from '../../lib/app.jsx';
import { Field, ErrorBox, Loading } from '../../components/ui.jsx';
import { AddressForm } from '../../components/AddressPicker.jsx';

export default function Account() {
  const { user, setUser, toast } = useApp();
  const [sp] = useSearchParams();
  const addrs = useFetch(() => api('/auth/addresses'), []);
  const wards = useFetch(() => api('/wards'), []);
  const [edit, setEdit] = useState(sp.get('moi') ? 'new' : null);
  const [p, setP] = useState({ fullName: user.fullName, email: user.email || '' });
  const [pw, setPw] = useState({ oldPassword: '', newPassword: '', confirm: '' });
  const [err, setErr] = useState(null); const [pwErr, setPwErr] = useState(null);

  const saveProfile = async (e) => {
    e.preventDefault(); setErr(null);
    try { setUser((await put('/auth/me', p)).user); toast('Đã lưu thông tin'); } catch (ex) { setErr(ex.message); }
  };
  const savePw = async (e) => {
    e.preventDefault(); setPwErr(null);
    if (pw.newPassword !== pw.confirm) return setPwErr('Mật khẩu nhập lại không khớp');
    try { await post('/auth/change-password', pw); setPw({ oldPassword: '', newPassword: '', confirm: '' }); toast('Đã đổi mật khẩu'); } catch (ex) { setPwErr(ex.message); }
  };
  const saveAddr = async (f) => {
    if (edit === 'new') await post('/auth/addresses', f); else await put(`/auth/addresses/${edit.id}`, f);
    setEdit(null); addrs.reload(); toast('Đã lưu địa chỉ');
  };
  if (!addrs.data || !wards.data) return <main><Loading /></main>;
  return (
    <main>
      <h1>Tài khoản</h1>
      {sp.get('moi') && <div className="ok-box">Chào mừng {user.fullName}! Thêm địa chỉ nhận cơm để đặt món nhanh hơn.</div>}
      {user.orderBlocked && <div className="err-box">Tài khoản đang bị chặn đặt hàng (3 lần không nhận hàng trong 30 ngày). Liên hệ Bếp Sáu để được mở lại.</div>}
      <div className="grid2">
        <div>
          <div className="panel">
            <h2>Địa chỉ giao</h2>
            <div className="list">
              {addrs.data.map((a) => (
                <div className="li row wrap between top" key={a.id}>
                  <div style={{ flex: '1 1 230px' }}><b>{a.label}</b> {a.is_default ? <span className="pill brand">Mặc định</span> : null}<br />{a.recipient_name}, {a.recipient_phone}<br /><span className="muted">{a.street}, phường {a.ward_name}</span></div>
                  <div className="row"><button className="btn sm" onClick={() => setEdit(a)}>Sửa</button>
                    <button className="btn sm danger" onClick={async () => { if (window.confirm('Xóa địa chỉ này?')) { await del(`/auth/addresses/${a.id}`); addrs.reload(); } }}>Xóa</button></div>
                </div>
              ))}
            </div>
            {edit ? (
              <div className="panel tight" style={{ marginTop: 10 }}>
                <AddressForm wards={wards.data} onSaved={saveAddr} onCancel={() => setEdit(null)}
                  initial={edit === 'new' ? undefined : { label: edit.label, recipientName: edit.recipient_name, recipientPhone: edit.recipient_phone, street: edit.street, wardId: edit.ward_id, isDefault: !!edit.is_default }} />
              </div>
            ) : <button className="btn" style={{ marginTop: 8 }} onClick={() => setEdit('new')}>+ Thêm địa chỉ</button>}
          </div>
        </div>
        <div>
          <form className="panel" onSubmit={saveProfile}>
            <h2>Thông tin cá nhân</h2>
            <ErrorBox error={err} />
            <Field label="Số điện thoại (đăng nhập)"><input className="input" value={user.phone} disabled /></Field>
            <Field label="Họ tên"><input className="input" name="name" autoComplete="name" value={p.fullName} onChange={(e) => setP({ ...p, fullName: e.target.value })} /></Field>
            <Field label="Email"><input className="input" type="email" name="email" autoComplete="email" spellCheck={false} value={p.email} onChange={(e) => setP({ ...p, email: e.target.value })} /></Field>
            <button className="btn pri">Lưu</button>
          </form>
          <form className="panel" onSubmit={savePw}>
            <h2>Đổi mật khẩu</h2>
            <ErrorBox error={pwErr} />
            <Field label="Mật khẩu hiện tại"><input className="input" type="password" name="current-password" autoComplete="current-password" value={pw.oldPassword} onChange={(e) => setPw({ ...pw, oldPassword: e.target.value })} /></Field>
            <Field label="Mật khẩu mới"><input className="input" type="password" name="new-password" autoComplete="new-password" value={pw.newPassword} onChange={(e) => setPw({ ...pw, newPassword: e.target.value })} /></Field>
            <Field label="Nhập lại mật khẩu mới"><input className="input" type="password" name="confirm-password" autoComplete="new-password" value={pw.confirm} onChange={(e) => setPw({ ...pw, confirm: e.target.value })} /></Field>
            <button className="btn">Đổi mật khẩu</button>
          </form>
        </div>
      </div>
    </main>
  );
}
