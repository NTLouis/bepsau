import { lazy, Suspense } from 'react';
import { Routes, Route, Navigate, useLocation, Link } from 'react-router-dom';
import Credits from './pages/Credits.jsx';
import { useApp } from './lib/app.jsx';
import Header, { TabBar } from './components/Header.jsx';
import { Loading } from './components/ui.jsx';
import StoreMenu from './pages/customer/StoreMenu.jsx';
import Cart from './pages/customer/Cart.jsx';
import Checkout from './pages/customer/Checkout.jsx';
import Orders from './pages/customer/Orders.jsx';
import OrderDetail from './pages/customer/OrderDetail.jsx';
import Account from './pages/customer/Account.jsx';
import { Login, Register } from './pages/customer/Auth.jsx';
import { MyGroups, NewGroup } from './pages/customer/Groups.jsx';
import GroupPage from './pages/customer/GroupPage.jsx';
import { KitchenBoard, KitchenToday, KitchenMenu, KitchenReviews } from './pages/staff/Kitchen.jsx';
import { ShipperBoard, ShipperHistory } from './pages/staff/Shipper.jsx';
// Trang quản trị kéo theo thư viện biểu đồ: chỉ tải khi Quản trị viên mở
const AdminLayout = lazy(() => import('./pages/admin/AdminLayout.jsx'));

const HOME = { kitchen: '/bep', shipper: '/giao-hang', admin: '/quan-tri' };

/** Chỉ cho vào khi đúng vai trò */
function Only({ roles, children }) {
  const { user } = useApp();
  const loc = useLocation();
  if (!user) return <Navigate to={`/dang-nhap?back=${encodeURIComponent(loc.pathname)}`} replace />;
  if (!roles.includes(user.role)) return <Navigate to={HOME[user.role] || '/'} replace />;
  return children;
}

/** Trang mua hàng: khách vãng lai hoặc Khách hàng; nhân viên được chuyển về màn của mình */
function Shop({ children }) {
  const { user } = useApp();
  if (user && user.role !== 'customer') return <Navigate to={HOME[user.role]} replace />;
  return children;
}

export default function App() {
  const { ready, toasts, config, user } = useApp();
  if (!ready) return <Loading />;
  return (
    <div className={`app ${!user || user.role === 'customer' ? 'shopper' : 'staff'}`}>
      <a className="skip" href="#noi-dung" onClick={(e) => { const m = document.querySelector('main'); if (m) { e.preventDefault(); m.tabIndex = -1; m.focus(); m.scrollIntoView(); } }}>Bỏ qua, tới nội dung chính</a>
      <Header />
      {!config && <main><div className="err-box">Không kết nối được máy chủ. Hãy chạy <span className="kbd">npm run dev</span> ở thư mục bepsau và bật MySQL.</div></main>}
      <Routes>
        <Route path="/" element={<Shop><StoreMenu /></Shop>} />
        <Route path="/cua-hang/:id" element={<Shop><StoreMenu /></Shop>} />
        <Route path="/gio-hang" element={<Shop><Cart /></Shop>} />
        <Route path="/thanh-toan" element={<Only roles={['customer']}><Checkout /></Only>} />
        <Route path="/don-hang" element={<Only roles={['customer']}><Orders /></Only>} />
        <Route path="/don-hang/:id" element={<Only roles={['customer', 'kitchen', 'shipper', 'admin']}><OrderDetail /></Only>} />
        <Route path="/tai-khoan" element={<Only roles={['customer']}><Account /></Only>} />
        <Route path="/nhom" element={<Only roles={['customer']}><MyGroups /></Only>} />
        <Route path="/nhom/moi" element={<Only roles={['customer']}><NewGroup /></Only>} />
        <Route path="/nhom/:token" element={<GroupPage />} />
        <Route path="/nguon-anh" element={<Credits />} />
        <Route path="/dang-nhap" element={<Login />} />
        <Route path="/dang-ky" element={<Register />} />
        <Route path="/bep" element={<Only roles={['kitchen']}><KitchenBoard /></Only>} />
        <Route path="/bep/hom-nay" element={<Only roles={['kitchen']}><KitchenToday /></Only>} />
        <Route path="/bep/thuc-don" element={<Only roles={['kitchen']}><KitchenMenu /></Only>} />
        <Route path="/bep/danh-gia" element={<Only roles={['kitchen']}><KitchenReviews /></Only>} />
        <Route path="/giao-hang" element={<Only roles={['shipper']}><ShipperBoard /></Only>} />
        <Route path="/giao-hang/lich-su" element={<Only roles={['shipper']}><ShipperHistory /></Only>} />
        <Route path="/quan-tri/*" element={<Only roles={['admin']}><Suspense fallback={<main><Loading /></main>}><AdminLayout /></Suspense></Only>} />
        <Route path="*" element={<main><div className="empty">Không tìm thấy trang này. <Link to="/">Về trang thực đơn</Link></div></main>} />
      </Routes>
      <footer className="footer"><span translate="no">Bếp Sáu</span> — Cơm trưa văn phòng tại Hà Nội.  <Link to="/nguon-anh">Nguồn ảnh món ăn</Link></footer>
      <TabBar />
      <div className="toasts" role="status" aria-live="polite">{toasts.map((t) => <div key={t.id} className={`toast ${t.tone}`}>{t.msg}</div>)}</div>
    </div>
  );
}
