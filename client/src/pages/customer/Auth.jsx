import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { post } from '../../lib/api.js';
import { useApp } from '../../lib/app.jsx';
import { Field, ErrorBox } from '../../components/ui.jsx';

const HOME = { customer: '/', kitchen: '/bep', shipper: '/giao-hang', admin: '/quan-tri' };

export function Login() {
  const { login } = useApp();
  const nav = useNavigate();
  const [sp] = useSearchParams();
  const [f, setF] = useState({ login: '', password: '' });
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault(); setErr(null); setBusy(true);
    try {
      const r = await post('/auth/login', f);
      login(r.token, r.user);
      nav(r.user.role === 'customer' ? sp.get('back') || '/' : HOME[r.user.role], { replace: true });
    } catch (ex) { setErr(ex.message); setBusy(false); }
  };
  return (
    <main className="auth-box">
      <div className="panel rim">
        <h1>Đăng nhập</h1>
        <p className="muted small">Dùng số điện thoại hoặc email đã đăng ký với Bếp Sáu.</p>
        <form onSubmit={submit}>
          <ErrorBox error={err} />
          <Field label="Số điện thoại hoặc email"><input className="input" name="username" autoComplete="username" spellCheck={false} autoCapitalize="none" placeholder="0912345678 hoặc ten@bepsau.vn…" value={f.login} onChange={(e) => setF({ ...f, login: e.target.value })} autoFocus={window.matchMedia('(pointer: fine)').matches} required /></Field>
          <Field label="Mật khẩu"><input className="input" type="password" name="password" autoComplete="current-password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} required /></Field>
          <button className="btn pri block lg" disabled={busy}>{busy ? 'Đang đăng nhập…' : 'Đăng nhập'}</button>
        </form>
        <p className="small">Chưa có tài khoản? <Link to={`/dang-ky${sp.get('back') ? `?back=${sp.get('back')}` : ''}`}>Đăng ký</Link></p>
        <p className="muted small">Quên mật khẩu? Liên hệ Bếp Sáu (0243 666 0601) để Quản trị viên đặt lại.</p>
      </div>
      <details className="panel small sample-users">
        <summary>Tài khoản dùng thử</summary>
        Bấm tên vai trò để điền sẵn. Mật khẩu chung <span className="kbd">123456</span>, quản trị viên <span className="kbd">admin123</span>.
        <table className="tbl" style={{ marginTop: 6 }}><tbody>
          {[['Khách hàng', '0912345678'], ['Khách sắp bị chặn', '0977000111'], ['Nhân viên bếp Cầu Giấy', 'bep.caugiay@bepsau.vn'], ['Shipper Cầu Giấy', 'ship.caugiay@bepsau.vn'], ['Quản trị viên', 'admin@bepsau.vn']].map(([r, l]) => (
            <tr key={l}><td><button type="button" className="linkish" onClick={() => setF({ login: l, password: l.startsWith('admin') ? 'admin123' : '123456' })}>{r}</button></td><td className="muted" translate="no">{l}</td></tr>
          ))}
        </tbody></table>
      </details>
    </main>
  );
}

export function Register() {
  const { login, config } = useApp();
  const nav = useNavigate();
  const [sp] = useSearchParams();
  const [f, setF] = useState({ fullName: '', phone: '', email: '', password: '', confirm: '' });
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const submit = async (e) => {
    e.preventDefault(); setErr(null);
    if (f.password !== f.confirm) return setErr('Mật khẩu nhập lại không khớp. Gõ lại cho giống ô Mật khẩu.');
    setBusy(true);
    try {
      const r = await post('/auth/register', f);
      login(r.token, r.user);
      nav(sp.get('back') || '/tai-khoan?moi=1', { replace: true });
    } catch (ex) { setErr(ex.message); setBusy(false); }
  };
  return (
    <main className="auth-box">
      <div className="panel rim">
        <h1>Đăng ký tài khoản</h1>
        {config?.sharedDemo && <p className="info-box">Đây là bản dùng thử chung. Hãy nhập thông tin giả định và dùng mật khẩu riêng cho bản thử.</p>}
        <form onSubmit={submit}>
          <ErrorBox error={err} />
          <Field label="Họ tên"><input className="input" name="name" autoComplete="name" value={f.fullName} onChange={set('fullName')} required /></Field>
          <Field label="Số điện thoại" hint="10 số, bắt đầu bằng 0, dùng để đăng nhập"><input className="input" type="tel" inputMode="numeric" name="tel" autoComplete="tel" placeholder="0912345678…" value={f.phone} onChange={set('phone')} required /></Field>
          <Field label="Email (không bắt buộc)"><input className="input" type="email" name="email" autoComplete="email" spellCheck={false} value={f.email} onChange={set('email')} /></Field>
          <Field label="Mật khẩu" hint="Ít nhất 6 ký tự"><input className="input" type="password" name="new-password" autoComplete="new-password" value={f.password} onChange={set('password')} required /></Field>
          <Field label="Nhập lại mật khẩu"><input className="input" type="password" name="confirm-password" autoComplete="new-password" value={f.confirm} onChange={set('confirm')} required /></Field>
          <button className="btn pri block lg" disabled={busy}>{busy ? 'Đang tạo tài khoản…' : 'Đăng ký'}</button>
        </form>
        <p className="small">Đã có tài khoản? <Link to="/dang-nhap">Đăng nhập</Link></p>
      </div>
    </main>
  );
}
