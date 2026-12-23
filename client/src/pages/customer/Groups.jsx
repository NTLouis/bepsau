import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api, post } from '../../lib/api.js';
import { useApp, useFetch } from '../../lib/app.jsx';
import { GROUP_STATUS, dateVN } from '../../lib/format.js';
import { Loading, Empty, Field, ErrorBox } from '../../components/ui.jsx';
import SlotPicker from '../../components/SlotPicker.jsx';
import AddressPicker from '../../components/AddressPicker.jsx';

export function MyGroups() {
  const { data } = useFetch(() => api('/groups/mine'), []);
  return (
    <main>
      <div className="row between"><h1>Đơn nhóm của tôi</h1><Link className="btn pri" to="/nhom/moi">+ Mở đơn nhóm</Link></div>
      <div className="info-box">Bạn là <b>Trưởng nhóm</b>: chọn bếp, khung giờ, địa chỉ rồi gửi link cho đồng nghiệp. Mọi người tự chọn món chỉ bằng một cái tên, không cần tài khoản. Khi đủ, bạn khóa nhóm và đặt, cả nhóm thành <b>một đơn</b>, trả tiền một lần.</div>
      {!data ? <Loading /> : !data.length ? <div className="panel"><Empty>Chưa có đơn nhóm nào.</Empty></div> : (
        <div className="panel table-wrap"><table className="tbl">
          <thead><tr><th>Tên nhóm</th><th>Cửa hàng</th><th>Giao lúc</th><th>Thành viên</th><th>Số món</th><th>Trạng thái</th><th /></tr></thead>
          <tbody>{data.map((g) => (
            <tr key={g.token}>
              <td><Link to={`/nhom/${g.token}`}><b>{g.title}</b></Link></td><td>{g.store_name}</td>
              <td className="nowrap">{g.slot}, {dateVN(g.delivery_date)}</td><td>{g.members}</td><td>{g.portions}</td>
              <td><span className="pill brand">{GROUP_STATUS[g.status]}</span></td>
              <td>{g.order_id ? <Link to={`/don-hang/${g.order_id}`}>Đơn {g.order_code}</Link> : <Link to={`/nhom/${g.token}`}>Mở</Link>}</td>
            </tr>))}</tbody>
        </table></div>
      )}
    </main>
  );
}

export function NewGroup() {
  const { user } = useApp();
  const nav = useNavigate();
  const [sp] = useSearchParams();
  const [stores, setStores] = useState(null);
  const [storeId, setStoreId] = useState(sp.get('store') || '');
  const [menu, setMenu] = useState(null);
  const [addr, setAddr] = useState(null);
  const [slot, setSlot] = useState(null);
  const [title, setTitle] = useState(`Cơm trưa ${user.fullName.split(' ').at(-1)} & team`);
  const [err, setErr] = useState(null);
  useEffect(() => { api('/stores').then(setStores); }, []);
  useEffect(() => { setMenu(null); setAddr(null); setSlot(null); if (storeId) api(`/stores/${storeId}/menu`).then(setMenu); }, [storeId]);
  const create = async () => {
    setErr(null);
    if (!addr || !slot) return setErr('Chọn địa chỉ và khung giờ giao');
    try {
      const { token } = await post('/groups', { title, storeId: Number(storeId), deliveryDate: slot.date, slotStart: slot.slot,
        recipientName: addr.recipient_name, recipientPhone: addr.recipient_phone, street: addr.street, wardId: addr.ward_id });
      nav(`/nhom/${token}`);
    } catch (e) { setErr(e.message); }
  };
  if (!stores) return <main><Loading /></main>;
  return (
    <main style={{ maxWidth: 760 }}>
      <h1>Mở đơn nhóm</h1>
      {user.orderBlocked && <div className="err-box">Tài khoản đang bị chặn đặt hàng nên không mở được đơn nhóm.</div>}
      <div className="panel">
        <Field label="Tên nhóm"><input className="input" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={100} /></Field>
        <Field label="Bếp"><select className="input" value={storeId} onChange={(e) => setStoreId(e.target.value)}>
          <option value="">— Chọn bếp —</option>{stores.filter((s) => s.status === 'open').map((s) => <option key={s.id} value={s.id}>{s.name} (giao: {s.ward_names})</option>)}
        </select></Field>
      </div>
      {menu && (
        <>
          <div className="panel"><h2>Địa chỉ giao cho cả nhóm</h2><AddressPicker storeWardIds={menu.wards.map((w) => w.id)} value={addr} onChange={setAddr} /></div>
          <div className="panel"><h2>Khung giờ giao</h2><SlotPicker storeId={menu.store.id} value={slot} onChange={setSlot} /></div>
          <ErrorBox error={err} />
          <button className="btn pri lg" disabled={user.orderBlocked} onClick={create}>Tạo đơn nhóm & lấy link mời</button>
        </>
      )}
    </main>
  );
}
