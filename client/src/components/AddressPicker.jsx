import { useEffect, useState } from 'react';
import { api, post } from '../lib/api.js';
import { useApp } from '../lib/app.jsx';
import { Field, ErrorBox } from './ui.jsx';

export function AddressForm({ wards, initial, onSaved, onCancel, submitLabel = 'Lưu địa chỉ', allowedWardIds }) {
  const { user, config } = useApp();
  const [f, setF] = useState(initial || { label: 'Công ty', recipientName: user?.fullName || '', recipientPhone: user?.phone || '', street: '', wardId: '', isDefault: false });
  const [err, setErr] = useState(null);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  const submit = async (e) => {
    e.preventDefault();
    setErr(null);
    try { await onSaved(f); } catch (ex) { setErr(ex.message); }
  };
  const list = allowedWardIds ? wards.filter((w) => allowedWardIds.includes(w.id)) : wards;
  return (
    <form onSubmit={submit}>
      {config?.sharedDemo && <p className="info-box">Đơn hàng chỉ để minh họa. Hãy dùng tên, số điện thoại và địa chỉ giả định.</p>}
      <ErrorBox error={err} />
      <div className="grid2">
        <Field label="Tên gợi nhớ"><input className="input" name="address-label" autoComplete="off" value={f.label} onChange={set('label')} placeholder="Công ty, Nhà riêng…" /></Field>
        <Field label="Phường"><select className="input" value={f.wardId} onChange={set('wardId')} required>
          <option value="">— Chọn phường —</option>{list.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
        </select></Field>
        <Field label="Người nhận"><input className="input" name="name" autoComplete="name" value={f.recipientName} onChange={set('recipientName')} required /></Field>
        <Field label="Số điện thoại"><input className="input" type="tel" inputMode="numeric" name="tel" autoComplete="tel" value={f.recipientPhone} onChange={set('recipientPhone')} required /></Field>
      </div>
      <Field label="Số nhà, tòa nhà, tầng, đường"><input className="input" name="street-address" autoComplete="street-address" value={f.street} onChange={set('street')} placeholder="Tầng 5, 175 Xuân Thủy…" required /></Field>
      <label className="check" style={{ marginBottom: 12 }}><input type="checkbox" checked={!!f.isDefault} onChange={set('isDefault')} /> Đặt làm địa chỉ mặc định</label>
      <div className="row"><button className="btn pri">{submitLabel}</button>{onCancel && <button type="button" className="btn" onClick={onCancel}>Hủy</button>}</div>
    </form>
  );
}

/** Chọn một Địa chỉ giao đã lưu thuộc Khu vực giao của cửa hàng; có thể thêm địa chỉ mới */
export default function AddressPicker({ storeWardIds, value, onChange }) {
  const [list, setList] = useState(null);
  const [wards, setWards] = useState([]);
  const [adding, setAdding] = useState(false);
  const load = async () => {
    const [a, w] = await Promise.all([api('/auth/addresses'), api('/wards')]);
    setList(a); setWards(w);
    return a;
  };
  useEffect(() => {
    load().then((a) => {
      if (!value) {
        const ok = a.filter((x) => storeWardIds.includes(x.ward_id));
        const def = ok.find((x) => x.is_default) || ok[0];
        if (def) onChange(def); else if (!a.length) setAdding(true);
      }
    });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  if (!list) return <div className="muted small">Đang tải địa chỉ…</div>;
  const save = async (f) => {
    const { id } = await post('/auth/addresses', f);
    const a = await load();
    setAdding(false);
    const created = a.find((x) => x.id === id);
    if (created && storeWardIds.includes(created.ward_id)) onChange(created);
  };
  return (
    <div>
      <div className="list">
        {list.map((a) => {
          const ok = storeWardIds.includes(a.ward_id);
          return (
            <label key={a.id} className="li check" style={{ alignItems: 'flex-start', opacity: ok ? 1 : 0.55, cursor: ok ? 'pointer' : 'not-allowed' }}>
              <input type="radio" name="addr" disabled={!ok} checked={value?.id === a.id} onChange={() => onChange(a)} style={{ marginTop: 4 }} />
              <span>
                <b>{a.label}</b> {a.is_default ? <span className="pill brand">Mặc định</span> : null}<br />
                {a.recipient_name}, {a.recipient_phone}<br />
                <span className="muted">{a.street}, phường {a.ward_name}</span>
                {!ok && <><br /><span className="small" style={{ color: 'var(--err)' }}>Cửa hàng này không giao tới phường {a.ward_name}</span></>}
              </span>
            </label>
          );
        })}
      </div>
      {adding
        ? <div className="panel tight" style={{ marginTop: 10 }}><AddressForm wards={wards} allowedWardIds={storeWardIds} onSaved={save} onCancel={list.length ? () => setAdding(false) : null} submitLabel="Lưu và dùng địa chỉ này" /></div>
        : <button type="button" className="btn sm" style={{ marginTop: 8 }} onClick={() => setAdding(true)}>+ Thêm địa chỉ mới</button>}
    </div>
  );
}
