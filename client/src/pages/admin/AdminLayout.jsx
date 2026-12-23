import { NavLink, Routes, Route, useLocation, useNavigate } from 'react-router-dom';
import Dashboard from './Dashboard.jsx';
import AdminOrders from './Orders.jsx';
import Stores from './Stores.jsx';
import Menu from './Menu.jsx';
import Users from './Users.jsx';
import Vouchers from './Vouchers.jsx';
import Reviews from './Reviews.jsx';
import Clock from './Clock.jsx';

const LINKS = [['', 'Thống kê'], ['don-hang', 'Đơn hàng'], ['cua-hang', 'Cửa hàng'], ['thuc-don', 'Thực đơn'], ['tai-khoan', 'Tài khoản'],
  ['ma-giam-gia', 'Mã giảm giá'], ['danh-gia', 'Đánh giá'], ['gio-demo', 'Giờ demo']];

export default function AdminLayout() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  return (
    <main className="admin" style={{ maxWidth: 1320 }}>
      <div className="admin-picker">
        <label htmlFor="admin-section">Quản trị</label>
        <select id="admin-section" className="input" value={pathname.replace(/\/$/, '')} onChange={(e) => navigate(e.target.value)}>
          {LINKS.map(([to, label]) => <option key={to} value={to ? `/quan-tri/${to}` : '/quan-tri'}>{label}</option>)}
        </select>
      </div>
      <aside className="side">{LINKS.map(([to, l]) => <NavLink key={to} to={to ? `/quan-tri/${to}` : "/quan-tri"} end className={({ isActive }) => (isActive ? 'active' : '')}>{l}</NavLink>)}</aside>
      <section>
        <Routes>
          <Route index element={<Dashboard />} />
          <Route path="don-hang" element={<AdminOrders />} />
          <Route path="cua-hang" element={<Stores />} />
          <Route path="thuc-don" element={<Menu />} />
          <Route path="tai-khoan" element={<Users />} />
          <Route path="ma-giam-gia" element={<Vouchers />} />
          <Route path="danh-gia" element={<Reviews />} />
          <Route path="gio-demo" element={<Clock />} />
        </Routes>
      </section>
    </main>
  );
}
