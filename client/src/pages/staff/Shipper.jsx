import { useState } from 'react';
import { api } from '../../lib/api.js';
import { useApp, useFetch, useLive } from '../../lib/app.jsx';
import { money, dateVN, dateTimeVN } from '../../lib/format.js';
import { Loading, Empty, StatusPill, Field } from '../../components/ui.jsx';
import OrderActions from '../../components/OrderActions.jsx';
import { beep } from './Kitchen.jsx';

function Card({ o, allowed, onDone }) {
  return (
    <div className="ticket">
      <div className="hd"><b>{o.code}</b><StatusPill status={o.status} /></div>
      <div className="row between wrap"><span className="slot-big">{o.slot_label}</span>
        <b style={{ fontSize: 17 }}>{o.status === 'failed' ? 'Không thu COD' : `${o.status === 'delivered' ? 'Đã thu' : 'Thu'} ${money(o.total)}`}</b></div>
      <div className="small muted">Ngày hẹn giao {dateVN(o.delivery_date)}</div>
      <div><b>{o.recipient_name}</b>, <a href={`tel:${o.recipient_phone}`}>{o.recipient_phone}</a></div>
      <div className="small">{o.street}, phường {o.ward_name}</div>
      {o.note && <div className="small warn-box" style={{ margin: 0 }}>{o.note}</div>}
      <div className="small muted">{o.items.reduce((s, i) => s + i.quantity, 0)} món{o.group_order_id ? ', đơn nhóm (hộp có dán tên)' : ''}</div>
      {o.status === 'delivered' && <div className="small muted">Giao lúc {dateTimeVN(o.delivered_at)}</div>}
      <OrderActions order={o} allowed={allowed} onDone={onDone} size="sm" />
    </div>
  );
}

export function ShipperBoard() {
  const { user, nowStr } = useApp();
  const today = nowStr?.slice(0, 10);
  const { data, reload } = useFetch(() => api('/shipper/board'), [today]);
  useLive('order:changed', (o) => { if (o.status === 'ready') beep(); reload(); }, []);
  useLive('clock:changed', () => reload(), []);
  if (!data) return <main><Loading /></main>;
  return (
    <main>
      <h1>Giao hàng, {user.storeName}</h1>
      <div className="grid3" style={{ marginBottom: 14 }}>
        <div className="stat"><div className="k">Đơn chờ nhận</div><div className="v">{data.waiting.length}</div></div>
        <div className="stat"><div className="k">Đang giao</div><div className="v">{data.mine.length}</div></div>
        <div className="stat"><div className="k">Tiền COD đã thu ngày {dateVN(data.date)}</div><div className="v">{money(data.codTotal)}</div><div className="h">{data.deliveredCount} đơn đã giao, nộp lại cho cửa hàng cuối ca</div></div>
      </div>
      <h2>Đang giao</h2>
      {!data.mine.length ? <Empty>Bạn chưa nhận đơn nào.</Empty> : <div className="tickets">{data.mine.map((o) => <Card key={o.id} o={o} allowed={['delivered', 'failed']} onDone={reload} />)}</div>}
      <h2 style={{ marginTop: 20 }}>Chờ giao, ai nhận trước được trước</h2>
      {!data.waiting.length ? <Empty>Chưa có đơn nào đóng hộp xong.</Empty> : <div className="tickets">{data.waiting.map((o) => <Card key={o.id} o={o} allowed={['delivering']} onDone={reload} />)}</div>}
      <h2 style={{ marginTop: 20 }}>Đã xong hôm nay</h2>
      {!data.done.length ? <Empty>Chưa có.</Empty> : <div className="tickets">{data.done.map((o) => <Card key={o.id} o={o} allowed={[]} />)}</div>}
    </main>
  );
}

export function ShipperHistory() {
  const { nowStr } = useApp();
  const today = nowStr?.slice(0, 10);
  const back = today ? (() => { const d = new Date(today); d.setUTCDate(d.getUTCDate() - 13); return d.toISOString().slice(0, 10); })() : null;
  const [from, setFrom] = useState(null); const [to, setTo] = useState(null);
  const f = from || back; const t = to || today;
  const { data, reload } = useFetch(() => (f ? api('/shipper/history', { query: { from: f, to: t } }) : Promise.resolve(null)), [f, t]);
  useLive('order:changed', () => reload(), []);
  return (
    <main style={{ maxWidth: 760 }}>
      <h1>Đối soát tiền COD</h1>
      <p className="muted small">Đơn được ghi nhận theo ngày giao thực tế. Chỉ đơn Đã giao mới có tiền COD.</p>
      <div className="row"><Field label="Từ ngày"><input className="input" type="date" value={f || ''} onChange={(e) => setFrom(e.target.value)} /></Field>
        <Field label="Đến ngày"><input className="input" type="date" value={t || ''} onChange={(e) => setTo(e.target.value)} /></Field></div>
      {!data ? <Loading /> : (
        <div className="panel table-wrap"><table className="tbl">
          <thead><tr><th>Ngày</th><th>Đã giao</th><th>Giao thất bại</th><th className="right">Tiền COD đã thu</th></tr></thead>
          <tbody>{data.map((r) => <tr key={r.d}><td>{dateVN(r.d)}</td><td>{r.delivered}</td><td>{r.failed}</td><td className="right"><b>{money(r.cod)}</b></td></tr>)}
            {!data.length && <tr><td colSpan={4} className="muted">Không có dữ liệu.</td></tr>}</tbody>
          {data.length > 0 && <tfoot><tr><td><b>Tổng</b></td><td>{data.reduce((s, r) => s + Number(r.delivered), 0)}</td><td>{data.reduce((s, r) => s + Number(r.failed), 0)}</td>
            <td className="right"><b>{money(data.reduce((s, r) => s + Number(r.cod), 0))}</b></td></tr></tfoot>}
        </table></div>
      )}
    </main>
  );
}
