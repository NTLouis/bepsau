import { Link } from 'react-router-dom';
import { api } from '../../lib/api.js';
import { useFetch, useLive } from '../../lib/app.jsx';
import { money, dateVN, dateTimeVN } from '../../lib/format.js';
import { Loading, Empty, ErrorBox, StatusPill } from '../../components/ui.jsx';

export default function Orders() {
  const { data, error, reload } = useFetch(() => api('/orders/mine'), []);
  useLive('order:changed', () => reload(), []);
  return (
    <main>
      <h1>Đơn của tôi</h1>
      {error && <div className="panel">
        <ErrorBox error={error} />
        <button className="btn" onClick={reload}>Thử lại</button>
      </div>}
      {!data ? (!error && <Loading />) : !data.length ? <div className="panel"><Empty>Bạn chưa có đơn nào. <Link to="/">Đặt món ngay</Link></Empty></div> : (
        <div className="panel table-wrap">
          <table className="tbl">
            <thead><tr><th>Mã đơn</th><th>Cửa hàng</th><th>Giao lúc</th><th>Số món</th><th>Tổng thanh toán</th><th>Trạng thái</th><th>Đặt lúc</th></tr></thead>
            <tbody>
              {data.map((o) => (
                <tr key={o.id}>
                  <td><Link to={`/don-hang/${o.id}`}><b>{o.code}</b></Link>{o.group_order_id ? <> <span className="pill brand">Nhóm</span></> : null}</td>
                  <td>{o.store_name}</td>
                  <td className="nowrap">{o.slot}, {dateVN(o.delivery_date)}</td>
                  <td>{o.portions}</td>
                  <td><b>{money(o.total)}</b></td>
                  <td><StatusPill status={o.status} /></td>
                  <td className="muted small nowrap">{dateTimeVN(o.created_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </main>
  );
}
