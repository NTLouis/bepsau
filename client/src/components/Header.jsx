import { useState, useRef, useEffect } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { useApp } from '../lib/app.jsx';
import { api, post } from '../lib/api.js';
import { ROLE, dateTimeVN, timeVN, dateVN } from '../lib/format.js';
import Icon, { LogoMark } from './Icon.jsx';

const NAV = {
  guest: [['/', 'Thực đơn'], ['/nhom', 'Đơn nhóm'], ['/don-hang', 'Đơn của tôi']],
  customer: [['/', 'Thực đơn'], ['/nhom', 'Đơn nhóm'], ['/don-hang', 'Đơn của tôi'], ['/tai-khoan', 'Tài khoản']],
  kitchen: [['/bep', 'Đơn của bếp'], ['/bep/hom-nay', 'Cần nấu hôm nay'], ['/bep/thuc-don', 'Tạm hết món'], ['/bep/danh-gia', 'Đánh giá']],
  shipper: [['/giao-hang', 'Giao hàng'], ['/giao-hang/lich-su', 'Đối soát COD']],
  admin: [['/quan-tri', 'Quản trị']],
};

function Bell() {
  const { unread, refreshUnread } = useApp();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState([]);
  const nav = useNavigate();
  const ref = useRef(null);
  useEffect(() => {
    const close = (e) => ref.current && !ref.current.contains(e.target) && setOpen(false);
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);
  const toggle = async () => {
    if (!open) setItems((await api('/notifications')).items);
    setOpen(!open);
  };
  const readAll = async () => { await post('/notifications/read-all'); setItems((x) => x.map((i) => ({ ...i, is_read: 1 }))); refreshUnread(); };
  const go = async (n) => {
    await post(`/notifications/${n.id}/read`);
    refreshUnread();
    setOpen(false);
    if (n.order_id) nav(`/don-hang/${n.order_id}`);
  };
  return (
    <div style={{ position: 'relative' }} ref={ref}>
      <button className="icon-btn" onClick={toggle} aria-label={unread ? `Thông báo, ${unread} chưa đọc` : 'Thông báo'} aria-expanded={open} aria-haspopup="true"><Icon name="bell" />{unread > 0 && <span className="badge-dot" aria-hidden="true">{unread}</span>}</button>
      {open && (
        <div className="dropdown">
          <div className="row between" style={{ padding: '10px 14px', borderBottom: '1px solid var(--line)' }}>
            <b>Thông báo</b>{unread > 0 && <button className="btn sm ghost" onClick={readAll}>Đánh dấu đã đọc hết</button>}
          </div>
          {!items.length && <div className="empty small">Chưa có thông báo</div>}
          {items.map((n) => (
            <button type="button" key={n.id} className={`nt ${n.is_read ? '' : 'unread'}`} onClick={() => go(n)}>
              <b>{n.title}</b>
              {n.body && <span className="muted small" style={{ display: 'block' }}>{n.body}</span>}
              <span className="muted small" style={{ display: 'block' }}>{dateTimeVN(n.created_at)}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function WardPill() {
  const { ward, setWard } = useApp();
  const [wards, setWards] = useState([]);
  useEffect(() => { api('/wards').then(setWards).catch(() => {}); }, []);
  return (
    <label className="ward-pill" title="Phường nhận cơm">
      <Icon name="pin" /><span className="ward-lbl">Giao tới</span>
      <select value={ward} onChange={(e) => setWard(e.target.value)} aria-label="Phường nhận cơm">
        <option value="">Giao đến</option>
        {wards.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
      </select><Icon name="chevron" />
    </label>
  );
}

export default function Header() {
  const { user, logout, cartApi, config, nowStr } = useApp();
  const nav = useNavigate();
  const links = NAV[user?.role || 'guest'];
  const demo = config?.clock?.demo;
  const shopper = !user || user.role === 'customer';
  return (
    <header className="top">
      {demo && nowStr && (
        <div className="demo-bar">
          <Icon name="clock" /> Giờ demo {timeVN(nowStr)}, {dateVN(nowStr)}
          {user?.role === 'admin' && <Link to="/quan-tri/gio-demo">Chỉnh giờ demo</Link>}
        </div>
      )}
      <div className="top-in">
        <Link to={user && user.role !== 'customer' ? NAV[user.role][0][0] : '/'} className="logo" aria-label="Bếp Sáu, về trang chủ">
          <LogoMark /><b translate="no">Bếp Sáu</b>
        </Link>
        <nav className="nav">
          {links.map(([to, label]) => (
            <NavLink key={to} to={to} end={to === '/' || to === '/bep' || to === '/giao-hang'} className={({ isActive }) => `navlink ${isActive ? 'active' : ''}`}>{label}</NavLink>
          ))}
        </nav>
        <div className="top-act">
          {shopper && <WardPill />}
          {shopper && (
            <Link className="icon-btn cart-btn" to="/gio-hang" aria-label={cartApi.count ? `Giỏ hàng, ${cartApi.count} món` : 'Giỏ hàng'}><Icon name="bag" /><span className="lbl" aria-hidden="true">Giỏ hàng</span>{cartApi.count > 0 && <span className="badge-dot" aria-hidden="true">{cartApi.count}</span>}</Link>
          )}
          {user?.role === 'customer' && <Bell />}
          {!user && <><Link className="login-link" to="/dang-nhap">Đăng nhập</Link><Link className="btn pri register-btn" to="/dang-ky">Đăng ký</Link></>}
          {user && (
            <>
              <div className="who"><b>{user.fullName}</b>{ROLE[user.role]}{user.storeName ? `, ${user.storeName}` : ''}</div>
              <button className="icon-btn" onClick={() => { logout(); nav('/'); }} aria-label="Đăng xuất" title="Đăng xuất"><Icon name="logout" /></button>
            </>
          )}
        </div>
      </div>
    </header>
  );
}

/** Thanh menu dưới đáy, chỉ hiện trên điện thoại cho khách (≤ 5 mục) */
export function TabBar() {
  const { user, cartApi } = useApp();
  if (user && user.role !== 'customer') return null;
  const items = user
    ? [['/', 'menu', 'Thực đơn'], ['/nhom', 'users', 'Đơn nhóm'], ['/gio-hang', 'bag', 'Giỏ hàng'], ['/don-hang', 'receipt', 'Đơn của tôi'], ['/tai-khoan', 'user', 'Tài khoản']]
    : [['/', 'menu', 'Thực đơn'], ['/gio-hang', 'bag', 'Giỏ hàng'], ['/dang-nhap', 'login', 'Đăng nhập']];
  return (
    <nav className="tabbar" aria-label="Điều hướng chính">
      {items.map(([to, ic, label]) => (
        <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) => (isActive ? 'on' : '')}>
          <span className="ti"><Icon name={ic} />{to === '/gio-hang' && cartApi.count > 0 && <span className="badge-dot" aria-hidden="true">{cartApi.count}</span>}</span>
          <span>{label}{to === '/gio-hang' && cartApi.count > 0 && <span className="sr-only">, {cartApi.count} món</span>}</span>
        </NavLink>
      ))}
    </nav>
  );
}
