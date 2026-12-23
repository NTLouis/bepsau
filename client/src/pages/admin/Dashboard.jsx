import { useState } from 'react';
import { ResponsiveContainer, ComposedChart, Bar, Line, XAxis, YAxis, Tooltip, CartesianGrid, ReferenceLine, BarChart, Legend } from 'recharts';
import { api } from '../../lib/api.js';
import { useApp, useFetch, useLive } from '../../lib/app.jsx';
import { money, dateVN } from '../../lib/format.js';
import { Loading, Field, Stars } from '../../components/ui.jsx';

const shortMoney = (v) => (v >= 1e6 ? `${(v / 1e6).toFixed(1)}tr` : `${Math.round(v / 1000)}k`);
const shiftDate = (date, n) => {
  const d = new Date(date);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

export default function Dashboard() {
  const { nowStr } = useApp();
  const stores = useFetch(() => api('/admin/stores'), []);
  const [storeId, setStoreId] = useState('');
  const [range, setRange] = useState(30);
  const to = nowStr?.slice(0, 10);
  const from = to ? shiftDate(to, 1 - range) : null;
  const { data, reload } = useFetch(() => (from ? api('/admin/stats', { query: { from, to, storeId } }) : Promise.resolve(null)), [from, to, storeId]);
  useLive('order:changed', () => reload(), []);
  if (!data || !stores.data) return <Loading />;
  const t = data.totals;
  const days = new Map(data.daily.map((row) => [row.d, row]));
  const daily = [];
  for (let d = data.from; d <= data.to; d = shiftDate(d, 1)) {
    daily.push({ portions: 0, revenue: 0, ...days.get(d), label: dateVN(d).slice(0, 5) });
  }
  const cancelRate = (s) => (s.orders ? Math.round(((s.cancelled + s.failed) / s.orders) * 1000) / 10 : 0);
  return (
    <div>
      <div className="row between wrap">
        <h1>Thống kê kinh doanh</h1>
        <div className="row">
          <Field label="Cửa hàng"><select className="input" value={storeId} onChange={(e) => setStoreId(e.target.value)}>
            <option value="">Toàn chuỗi</option>{stores.data.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></Field>
          <Field label="Khoảng thời gian"><select className="input" value={range} onChange={(e) => setRange(Number(e.target.value))}>
            <option value={1}>Hôm nay</option><option value={7}>7 ngày</option><option value={14}>14 ngày</option><option value={30}>30 ngày</option></select></Field>
        </div>
      </div>
      <p className="muted small">Doanh thu ghi nhận theo ngày thu tiền của đơn <b>Đã giao</b>, từ {dateVN(data.from)} đến {dateVN(data.to)}.</p>
      <div className="grid4">
        <div className="stat"><div className="k">Doanh thu</div><div className="v">{money(t.revenue)}</div><div className="h">{t.orders} đơn đã giao</div></div>
        <div className="stat"><div className="k">Suất chính / ngày</div><div className="v">{t.portionsPerDay.toLocaleString('vi-VN')}</div>
          <div className="h" style={{ color: t.meetsTarget ? 'var(--ok)' : 'var(--err)' }}>{t.meetsTarget ? 'Đạt' : 'Chưa đạt'} mốc {data.breakEven} suất/ngày</div></div>
        <div className="stat"><div className="k">Giá trị đơn trung bình</div><div className="v">{money(t.avg_order)}</div><div className="h">{t.portions} suất chính trong kỳ</div></div>
        <div className="stat"><div className="k">Đã giảm qua mã</div><div className="v">{money(t.discount)}</div><div className="h">Tổng tiền giảm giá</div></div>
      </div>

      <div className="panel" style={{ marginTop: 14 }}>
        <h2>Suất chính mỗi ngày so với điểm hòa vốn</h2>
        <p className="muted small" style={{ marginTop: -6 }}>Kế hoạch 26 ngày bán mỗi tháng cần khoảng {data.breakEvenPerStore} suất chính/ngày cho mỗi cửa hàng{storeId ? '' : ` × ${data.storeCount} cửa hàng`}. Trung bình tính trên mọi ngày trong kỳ, kể cả ngày chưa giao đơn nào.</p>
        <div style={{ height: 290 }}>
          <ResponsiveContainer>
            <ComposedChart data={daily} margin={{ top: 10, right: 20, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#eee" />
              <XAxis dataKey="label" fontSize={12} />
              <YAxis yAxisId="p" fontSize={12} />
              <YAxis yAxisId="r" orientation="right" fontSize={12} tickFormatter={shortMoney} />
              <Tooltip formatter={(v, n) => (n === 'Doanh thu' ? money(v) : v)} />
              <Legend />
              <Bar yAxisId="p" dataKey="portions" name="Suất chính" maxBarSize={54} fill="#A9C1E8" radius={[4, 4, 0, 0]} />
              <Line yAxisId="r" dataKey="revenue" name="Doanh thu" stroke="#1D4E9E" strokeWidth={2} dot={daily.length === 1} />
              <ReferenceLine yAxisId="p" y={data.breakEven} ifOverflow="extendDomain" stroke="#DE3F36" strokeDasharray="6 4" label={{ value: `Hòa vốn ${data.breakEven}`, fill: '#DE3F36', fontSize: 12, position: 'insideTopLeft' }} />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="grid2" style={{ marginTop: 14 }}>
        <div className="panel table-wrap">
          <h2>Top 10 món bán chạy</h2>
          <table className="tbl"><thead><tr><th>#</th><th>Món</th><th>Số lượng</th><th>Doanh số</th><th>Đánh giá</th></tr></thead>
            <tbody>{data.topDishes.map((d, i) => <tr key={d.dish_id}><td>{i + 1}</td><td>{d.name}</td><td>{d.qty}</td><td>{money(d.amount)}</td><td>{d.rating ? <Stars value={d.rating} count={undefined} /> : '–'} {d.rating || ''}</td></tr>)}</tbody></table>
        </div>
        <div className="panel">
          <h2>Đơn theo khung giờ giao</h2>
          <div style={{ height: 260 }}>
            <ResponsiveContainer>
              <BarChart data={data.bySlot}><CartesianGrid strokeDasharray="3 3" stroke="#eee" /><XAxis dataKey="slot" fontSize={11} /><YAxis fontSize={12} /><Tooltip />
                <Bar dataKey="orders" name="Số đơn" fill="#1D4E9E" radius={[4, 4, 0, 0]} /></BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      <div className="panel table-wrap" style={{ marginTop: 14 }}>
        <h2>Theo cửa hàng</h2>
        <table className="tbl"><thead><tr><th>Cửa hàng</th><th>Tổng đơn</th><th>Đã giao</th><th>Đã hủy</th><th>Giao thất bại</th><th>Tỷ lệ hủy + thất bại</th><th className="right">Doanh thu</th></tr></thead>
          <tbody>{data.byStore.map((s) => <tr key={s.id}><td>{s.name}</td><td>{s.orders}</td><td>{s.delivered}</td><td>{s.cancelled}</td><td>{s.failed}</td>
            <td><span className={`pill ${cancelRate(s) > 10 ? 'err' : 'muted'}`}>{cancelRate(s)}%</span></td><td className="right"><b>{money(s.revenue)}</b></td></tr>)}</tbody></table>
      </div>
    </div>
  );
}
