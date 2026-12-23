import { Link } from 'react-router-dom';
import { api } from '../../lib/api.js';
import { useApp, useFetch, useLive } from '../../lib/app.jsx';
import { Loading, Empty, ErrorBox } from '../../components/ui.jsx';
import { CartSummary } from './StoreMenu.jsx';

export default function Cart() {
  const { cart, ward, setWard, toast } = useApp();
  const { data, reload, error } = useFetch(() => (cart.storeId ? api(`/stores/${cart.storeId}/menu`) : Promise.resolve(null)), [cart.storeId]);
  useLive('menu:changed', (event) => {
    if (event.storeId == null || Number(event.storeId) === cart.storeId) reload();
  }, [cart.storeId]);
  if (!cart.storeId || !Object.keys(cart.items).length) {
    return <main><div className="panel"><Empty>Giỏ hàng trống. <Link to="/">Chọn bếp và món ngay</Link></Empty></div></main>;
  }
  if (error) return <main><ErrorBox error={error} /><button className="btn" onClick={reload}>Thử lại</button></main>;
  if (!data) return <main><Loading /></main>;
  const returnToStore = () => {
    if (ward && !data.wards.some((w) => String(w.id) === ward)) {
      setWard('');
      toast(`Đã bỏ lọc phường để xem lại ${data.store.name}. Địa chỉ giao vẫn giữ nguyên.`, 'info');
    }
  };
  return (
    <main style={{ maxWidth: 560 }}>
      <CartSummary store={data.store} dishes={data.dishes} />
      <div style={{ marginTop: 10 }}><Link to={`/cua-hang/${data.store.id}`} onClick={returnToStore}>Chọn thêm món</Link></div>
    </main>
  );
}
