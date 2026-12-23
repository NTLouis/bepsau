import { useState } from 'react';
import { api, post, put, del } from '../../lib/api.js';
import { useApp, useFetch } from '../../lib/app.jsx';
import { money } from '../../lib/format.js';
import { Loading, Modal, Field, ErrorBox, DishThumb } from '../../components/ui.jsx';

function DishForm({ dish, cats, stores, onClose, onSaved }) {
  const [f, setF] = useState(dish ? { name: dish.name, price: dish.price, unit: dish.unit, categoryId: dish.category_id, isMain: !!dish.is_main, description: dish.description, emoji: dish.emoji, color: dish.color, image: dish.image, storeIds: dish.stores.map((s) => s.storeId) }
    : { name: '', price: '', unit: 'Suất', categoryId: cats[0]?.id, description: '', emoji: '', color: '#FED7AA', image: null, storeIds: stores.map((s) => s.id) });
  const [err, setErr] = useState(null);
  const [reading, setReading] = useState(false);
  const isMain = f.isMain ?? [1, 2, 3].includes(Number(f.categoryId));
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const pick = (e) => {
    const file = e.target.files[0]; if (!file) return;
    e.target.value = '';
    if (!file.type.startsWith('image/')) return setErr('Vui lòng chọn tệp ảnh.');
    if (file.size > 1_000_000) return setErr('Ảnh tối đa 1MB');
    setErr(null);
    setReading(true);
    const r = new FileReader();
    r.onload = () => setF((x) => ({ ...x, image: r.result }));
    r.onerror = () => setErr('Không đọc được ảnh. Vui lòng chọn ảnh khác.');
    r.onloadend = () => setReading(false);
    r.readAsDataURL(file);
  };
  const save = async () => {
    setErr(null);
    const payload = { ...f, isMain };
    if (dish && dish.image === f.image) delete payload.image;
    try { if (dish) await put(`/admin/dishes/${dish.id}`, payload); else await post('/admin/dishes', payload); onSaved(); } catch (e) { setErr(e.message); }
  };
  return (
    <Modal title={dish ? `Sửa món: ${dish.name}` : 'Thêm món'} onClose={onClose} wide footer={<><button className="btn" onClick={onClose}>Hủy</button><button className="btn pri" disabled={reading} onClick={save}>Lưu</button></>}>
      <ErrorBox error={err} />
      {dish && <div className="info-box small">Đổi giá chỉ áp dụng cho đơn đặt sau khi lưu, đơn cũ giữ giá đã chốt lúc đặt.</div>}
      <div className="row top">
        <div style={{ width: 200 }}><DishThumb dish={f} /><input type="file" aria-label="Chọn ảnh món" accept="image/*" disabled={reading} onChange={pick} style={{ marginTop: 8, maxWidth: '100%', fontSize: 12 }} />
          {f.image && <button className="btn sm ghost" disabled={reading} onClick={() => setF({ ...f, image: null })}>Bỏ ảnh</button>}</div>
        <div className="grow">
          <div className="grid2">
            <Field label="Tên món"><input className="input" value={f.name} onChange={set('name')} /></Field>
            <Field label="Nhóm món"><select className="input" value={f.categoryId} onChange={set('categoryId')}>{cats.map((c) => <option key={c.id} value={c.id}>{c.icon} {c.name}</option>)}</select></Field>
            <Field label="Giá (đ) – một giá cho mọi cửa hàng"><input className="input" type="number" value={f.price} onChange={set('price')} /></Field>
            <Field label="Đơn vị tính"><input className="input" value={f.unit} onChange={set('unit')} /></Field>
            <Field label="Biểu tượng (khi không có ảnh)"><input className="input" value={f.emoji} onChange={set('emoji')} /></Field>
            <Field label="Màu nền"><input className="input" type="color" value={f.color} onChange={set('color')} style={{ height: 40 }} /></Field>
          </div>
          <label className="check"><input type="checkbox" checked={isMain} onChange={(e) => setF({ ...f, isMain: e.target.checked })} /> Món chính (tính vào số suất để so với điểm hòa vốn)</label>
          <Field label="Mô tả"><textarea className="input" value={f.description} onChange={set('description')} maxLength={500} /></Field>
        </div>
      </div>
      <Field label="Cửa hàng bán món này">
        <div className="check-grid">{stores.map((s) => <label key={s.id} className="check"><input type="checkbox" checked={f.storeIds.includes(s.id)}
          onChange={() => setF({ ...f, storeIds: f.storeIds.includes(s.id) ? f.storeIds.filter((x) => x !== s.id) : [...f.storeIds, s.id] })} /> {s.name}</label>)}</div>
      </Field>
    </Modal>
  );
}

function CategoryPanel({ cats, reload }) {
  const { toast } = useApp();
  const [f, setF] = useState(null);
  const save = async () => {
    try { if (f.id) await put(`/admin/categories/${f.id}`, f); else await post('/admin/categories', f); setF(null); reload(); toast('Đã lưu nhóm món'); } catch (e) { toast(e.message, 'err'); }
  };
  const remove = async (c) => { try { await del(`/admin/categories/${c.id}`); reload(); toast('Đã xóa nhóm món'); } catch (e) { toast(e.message, 'err'); } };
  return (
    <div className="panel">
      <div className="row between"><h2 style={{ margin: 0 }}>Nhóm món</h2><button className="btn sm" onClick={() => setF({ name: '', icon: '', sortOrder: cats.length + 1 })}>+ Thêm</button></div>
      <table className="tbl" style={{ marginTop: 8 }}><tbody>{cats.map((c) => (
        <tr key={c.id}><td>{c.icon} {c.name}</td><td className="muted small">{c.dish_count} món</td>
          <td className="right"><button className="btn sm ghost" onClick={() => setF({ id: c.id, name: c.name, icon: c.icon, sortOrder: c.sort_order })}>Sửa</button>
            <button className="btn sm ghost danger" onClick={() => remove(c)}>Xóa</button></td></tr>))}</tbody></table>
      {f && (
        <Modal title={f.id ? 'Sửa nhóm món' : 'Thêm nhóm món'} onClose={() => setF(null)} footer={<><button className="btn" onClick={() => setF(null)}>Hủy</button><button className="btn pri" onClick={save}>Lưu</button></>}>
          <Field label="Tên nhóm"><input className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
          <div className="grid2"><Field label="Biểu tượng"><input className="input" value={f.icon} onChange={(e) => setF({ ...f, icon: e.target.value })} /></Field>
            <Field label="Thứ tự"><input className="input" type="number" value={f.sortOrder} onChange={(e) => setF({ ...f, sortOrder: e.target.value })} /></Field></div>
        </Modal>
      )}
    </div>
  );
}

export default function Menu() {
  const { toast } = useApp();
  const dishes = useFetch(() => api('/admin/dishes'), []);
  const cats = useFetch(() => api('/admin/categories'), []);
  const stores = useFetch(() => api('/admin/stores'), []);
  const [edit, setEdit] = useState(null);
  const [showOff, setShowOff] = useState(true);
  if (!dishes.data || !cats.data || !stores.data) return <Loading />;
  const reloadAll = () => { dishes.reload(); cats.reload(); };
  const discontinue = async (d, v) => { await post(`/admin/dishes/${d.id}/discontinue`, { discontinued: v }); toast(v ? `Đã ngừng bán ${d.name}` : `Đã mở bán lại ${d.name}`); dishes.reload(); };
  const remove = async (d) => {
    if (!window.confirm(`Xóa hẳn món ${d.name}?`)) return;
    try { await del(`/admin/dishes/${d.id}`); toast('Đã xóa món'); reloadAll(); } catch (e) { toast(e.message, 'err'); }
  };
  const list = dishes.data.filter((d) => showOff || !d.is_discontinued);
  return (
    <div>
      <div className="row between"><h1>Thực đơn chung</h1><button className="btn pri" onClick={() => setEdit('new')}>+ Thêm món</button></div>
      <p className="muted small">Món đã có trong đơn hàng không xóa được, hãy dùng <b>Ngừng bán</b> để rút khỏi mọi cửa hàng mà vẫn giữ lịch sử. “Tạm hết” do Nhân viên bếp báo theo từng cửa hàng.</p>
      <div className="col">
        <CategoryPanel cats={cats.data} reload={reloadAll} />
        <div className="panel table-wrap">
          <label className="check small" style={{ marginBottom: 8 }}><input type="checkbox" checked={showOff} onChange={(e) => setShowOff(e.target.checked)} /> Hiện cả món đã ngừng bán</label>
          <table className="tbl"><thead><tr><th>Món</th><th>Giá</th><th>Bán tại</th><th>Đã đặt</th><th /></tr></thead>
            <tbody>{list.map((d) => (
              <tr key={d.id} className={d.is_discontinued ? 'dim' : ''}>
                <td><div className="row"><DishThumb dish={d} className="dish-avatar" /><div><b>{d.name}</b><div className="muted small">{d.category_name}{d.rating ? `, ★ ${d.rating}` : ''}</div>
                  {!!d.is_discontinued && <span className="pill muted">Ngừng bán</span>}</div></div></td>
                <td className="nowrap">{money(d.price)}<div className="muted small">/{d.unit}</div></td>
                <td className="small">{d.stores.map((s) => { const st = stores.data.find((x) => x.id === s.storeId); return <div key={s.storeId}>{st?.name.replace('Bếp Sáu ', '')}{s.soldOut ? <span className="pill err" style={{ marginLeft: 4 }}>Tạm hết</span> : ''}</div>; })}</td>
                <td>{d.times_ordered}</td>
                <td className="right nowrap"><button className="btn sm" onClick={() => setEdit(d)}>Sửa</button>{' '}
                  {d.is_discontinued ? <button className="btn sm ok" onClick={() => discontinue(d, false)}>Mở bán</button> : <button className="btn sm" onClick={() => discontinue(d, true)}>Ngừng bán</button>}{' '}
                  {d.times_ordered === 0 && <button className="btn sm danger" onClick={() => remove(d)}>Xóa</button>}</td>
              </tr>))}</tbody></table>
        </div>
      </div>
      {edit && <DishForm dish={edit === 'new' ? null : edit} cats={cats.data} stores={stores.data} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); reloadAll(); toast('Đã lưu món'); }} />}
    </div>
  );
}
