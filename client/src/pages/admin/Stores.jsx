import { useState } from 'react';
import { api, post, put } from '../../lib/api.js';
import { useApp, useFetch } from '../../lib/app.jsx';
import { money, STORE_STATUS } from '../../lib/format.js';
import { Loading, Modal, Field, ErrorBox } from '../../components/ui.jsx';

function StoreForm({ store, wards, onClose, onSaved }) {
  const [f, setF] = useState(store ? { name: store.name, address: store.address, phone: store.phone, deliveryFee: store.delivery_fee, slotCapacity: store.slot_capacity, wardIds: store.wards.map((w) => w.id) }
    : { name: '', address: '', phone: '', deliveryFee: 15000, slotCapacity: 30, wardIds: [], copyMenu: true });
  const [err, setErr] = useState(null);
  const [newWard, setNewWard] = useState('');
  const [wardList, setWardList] = useState(wards);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const toggleWard = (id) => setF({ ...f, wardIds: f.wardIds.includes(id) ? f.wardIds.filter((x) => x !== id) : [...f.wardIds, id] });
  const save = async () => {
    setErr(null);
    try { if (store) await put(`/admin/stores/${store.id}`, f); else await post('/admin/stores', f); onSaved(); } catch (e) { setErr(e.message); }
  };
  const addWard = async () => {
    try { const { id } = await post('/admin/wards', { name: newWard }); setWardList(await api('/admin/wards')); setF({ ...f, wardIds: [...f.wardIds, id] }); setNewWard(''); } catch (e) { setErr(e.message); }
  };
  return (
    <Modal title={store ? `Sửa ${store.name}` : 'Thêm cửa hàng'} onClose={onClose} wide footer={<><button className="btn" onClick={onClose}>Hủy</button><button className="btn pri" onClick={save}>Lưu</button></>}>
      <ErrorBox error={err} />
      <div className="grid2">
        <Field label="Tên cửa hàng"><input className="input" value={f.name} onChange={set('name')} /></Field>
        <Field label="Điện thoại"><input className="input" type="tel" inputMode="numeric" autoComplete="off" value={f.phone} onChange={set('phone')} /></Field>
      </div>
      <Field label="Địa chỉ"><input className="input" value={f.address} onChange={set('address')} /></Field>
      <div className="grid2">
        <Field label="Phí giao (đ)" hint="Được miễn khi Tạm tính ≥ 150.000đ"><input className="input" type="number" value={f.deliveryFee} onChange={set('deliveryFee')} /></Field>
        <Field label="Sức chứa mỗi khung giờ (đơn)"><input className="input" type="number" value={f.slotCapacity} onChange={set('slotCapacity')} /></Field>
      </div>
      <Field label={`Khu vực giao (${f.wardIds.length} phường)`}>
        <div className="check-grid">{wardList.map((w) => <label key={w.id} className="check"><input type="checkbox" checked={f.wardIds.includes(w.id)} onChange={() => toggleWard(w.id)} /> {w.name}</label>)}</div>
      </Field>
      <div className="row"><input className="input" aria-label="Tên phường mới" autoComplete="off" placeholder="Tên phường mới, ví dụ Mai Dịch…" value={newWard} onChange={(e) => setNewWard(e.target.value)} /><button className="btn" type="button" onClick={addWard} disabled={!newWard.trim()}>Thêm phường</button></div>
      {!store && <label className="check" style={{ marginTop: 12 }}><input type="checkbox" checked={!!f.copyMenu} onChange={(e) => setF({ ...f, copyMenu: e.target.checked })} /> Bán toàn bộ thực đơn chung ngay khi mở</label>}
    </Modal>
  );
}

export default function Stores() {
  const { toast } = useApp();
  const { data, reload } = useFetch(() => api('/admin/stores'), []);
  const wards = useFetch(() => api('/admin/wards'), []);
  const [edit, setEdit] = useState(null);
  if (!data || !wards.data) return <Loading />;
  const setStatus = async (s, status) => {
    try { await post(`/admin/stores/${s.id}/status`, { status }); toast(`${s.name}: ${STORE_STATUS[status]}`); reload(); } catch (e) { toast(e.message, 'err'); }
  };
  return (
    <div>
      <div className="row between"><h1>Cửa hàng</h1><button className="btn pri" onClick={() => setEdit('new')}>+ Thêm cửa hàng</button></div>
      <p className="muted small">Cửa hàng không bị xóa, chỉ <b>Tạm đóng</b> hoặc <b>Ngừng hoạt động</b>, và chỉ khi không còn đơn chưa kết thúc.</p>
      <div className="grid2">
        {data.map((s) => (
          <div className="panel" key={s.id} style={{ marginTop: 0 }}>
            <div className="row between"><h2 style={{ margin: 0, fontSize: 20 }}>{s.name}</h2><span className={`pill ${s.status === 'open' ? 'ok' : s.status === 'paused' ? 'warn' : 'muted'}`}>{STORE_STATUS[s.status]}</span></div>
            <div className="muted small">{s.address}. Điện thoại {s.phone}</div>
            <div className="small" style={{ margin: '8px 0' }}>Phí giao {money(s.delivery_fee)}. Sức chứa {s.slot_capacity} đơn mỗi khung. {s.dish_count} món. <b>{s.open_orders}</b> đơn chưa kết thúc.</div>
            <div className="small muted">Khu vực giao: {s.wards.map((w) => w.name).join(', ')}</div>
            <div className="row wrap" style={{ marginTop: 10 }}>
              <button className="btn sm" onClick={() => setEdit(s)}>Sửa</button>
              {s.status !== 'open' && <button className="btn sm ok" onClick={() => setStatus(s, 'open')}>Mở lại</button>}
              {s.status === 'open' && <button className="btn sm" onClick={() => setStatus(s, 'paused')}>Tạm đóng</button>}
              {s.status !== 'closed' && <button className="btn sm danger" onClick={() => window.confirm(`Ngừng hoạt động ${s.name}?`) && setStatus(s, 'closed')}>Ngừng hoạt động</button>}
            </div>
          </div>
        ))}
      </div>
      {edit && <StoreForm store={edit === 'new' ? null : edit} wards={wards.data} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); reload(); toast('Đã lưu cửa hàng'); }} />}
    </div>
  );
}
