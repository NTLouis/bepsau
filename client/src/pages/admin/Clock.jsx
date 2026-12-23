import { useState } from 'react';
import { api, post } from '../../lib/api.js';
import { useApp, useFetch } from '../../lib/app.jsx';
import { dateTimeVN } from '../../lib/format.js';
import { Loading, Field } from '../../components/ui.jsx';

export default function Clock() {
  const { toast, nowStr, loadConfig } = useApp();
  const { data, reload } = useFetch(() => api('/admin/clock'), []);
  const [at, setAt] = useState('');
  if (!data) return <Loading />;
  const send = async (body, msg) => {
    try { await post('/admin/clock', body); await loadConfig(); reload(); toast(msg); } catch (e) { toast(e.message, 'err'); }
  };
  const today = nowStr?.slice(0, 10);
  return (
    <div style={{ maxWidth: 720 }}>
      <h1>Giờ demo</h1>
      <p className="muted">Mọi quy tắc theo thời gian (hạn đặt 45 phút, Hạn xác nhận 30 phút, khung giờ giao, hạn đánh giá 3 ngày) đều chạy theo giờ hệ thống. Đặt giờ demo để thuyết trình ngoài giờ trưa. Khi bật, toàn web hiện dải báo vàng.</p>
      <div className="grid2">
        <div className="stat"><div className="k">Giờ hệ thống đang dùng</div><div className="v">{nowStr ? dateTimeVN(nowStr) : '…'}</div><div className="h">{data.demo ? 'Giờ demo' : 'Giờ thật'}</div></div>
        <div className="stat"><div className="k">Giờ thật của máy</div><div className="v">{dateTimeVN(data.realNow)}</div></div>
      </div>
      <div className="panel" style={{ marginTop: 14 }}>
        <h2>Nhảy nhanh tới</h2>
        <div className="row wrap">
          {['09:30', '10:15', '11:00', '11:45', '12:30', '14:00'].map((t) => <button key={t} className="btn" onClick={() => send({ at: `${today} ${t}` }, `Giờ demo: ${t}`)}>{t} hôm nay</button>)}
        </div>
        <div className="row" style={{ marginTop: 12 }}>
          <Field label="Hoặc chọn ngày giờ"><input className="input" type="datetime-local" value={at} onChange={(e) => setAt(e.target.value)} /></Field>
          <button className="btn pri" disabled={!at} onClick={() => send({ at }, 'Đã đặt giờ demo')}>Đặt</button>
        </div>
      </div>
      <div className="panel">
        <h2>Tua nhanh</h2>
        <p className="muted small">Ví dụ tua 15 phút để thấy đơn Chờ xác nhận quá Hạn xác nhận bị Hệ thống tự hủy ngay.</p>
        <div className="row wrap">
          {[5, 15, 30, 60, 180, 1440].map((m) => <button key={m} className="btn" onClick={() => send({ addMinutes: m }, `Đã tua ${m >= 60 ? `${m / 60} giờ` : `${m} phút`}`)}>+{m >= 1440 ? '1 ngày' : m >= 60 ? `${m / 60} giờ` : `${m} phút`}</button>)}
        </div>
      </div>
      <button className="btn danger" onClick={() => send({ reset: true }, 'Đã về giờ thật')} disabled={!data.demo}>Tắt giờ demo – dùng giờ thật</button>
    </div>
  );
}
