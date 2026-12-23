import { api, post } from '../../lib/api.js';
import { useApp, useFetch } from '../../lib/app.jsx';
import { dateTimeVN } from '../../lib/format.js';
import { Loading, Stars } from '../../components/ui.jsx';

export default function Reviews() {
  const { toast } = useApp();
  const { data, reload } = useFetch(() => api('/admin/reviews'), []);
  if (!data) return <Loading />;
  const toggle = async (r) => { await post(`/admin/reviews/${r.id}/hidden`, { hidden: !r.is_hidden }); toast(r.is_hidden ? 'Đã hiện lại đánh giá' : 'Đã ẩn đánh giá'); reload(); };
  return (
    <div>
      <h1>Đánh giá</h1>
      <p className="muted small">Quản trị viên chỉ được <b>ẩn</b> đánh giá vi phạm (lăng mạ, spam), không sửa nội dung. Đánh giá bị ẩn không tính vào điểm trung bình.</p>
      <div className="panel table-wrap"><table className="tbl">
        <thead><tr><th>Món</th><th>Đánh giá</th><th>Khách</th><th>Đơn</th><th>Lúc</th><th /></tr></thead>
        <tbody>{data.map((r) => (
          <tr key={r.id} className={r.is_hidden ? 'dim' : ''}><td><b>{r.dish_name}</b><div className="muted small">{r.store_name}</div></td>
            <td><Stars value={r.rating} /><div className="small">{r.comment}</div>{r.is_hidden ? <span className="pill muted">Đã ẩn</span> : null}</td>
            <td>{r.full_name}</td><td className="kbd">{r.code}</td><td className="small nowrap">{dateTimeVN(r.updated_at)}</td>
            <td className="right"><button className="btn sm" onClick={() => toggle(r)}>{r.is_hidden ? 'Hiện lại' : 'Ẩn'}</button></td></tr>
        ))}</tbody>
      </table></div>
    </div>
  );
}
