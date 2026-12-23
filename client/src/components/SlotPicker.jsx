import { useState, useEffect } from 'react';
import { api } from '../lib/api.js';
import { useApp, useLive } from '../lib/app.jsx';
import { Meter } from './ui.jsx';

/** Chọn ngày + Khung giờ giao; value = { date, slot } */
export default function SlotPicker({ storeId, value, onChange }) {
  const { nowStr } = useApp();
  const [days, setDays] = useState(null);
  const [dayIdx, setDayIdx] = useState(0);
  const load = () => api(`/stores/${storeId}/slots`).then(setDays).catch(() => setDays([]));
  useEffect(() => { if (storeId) load(); }, [storeId, nowStr?.slice(0, 16)]); // eslint-disable-line react-hooks/exhaustive-deps
  useLive('order:changed', (o) => { if (o.storeId === Number(storeId)) load(); }, [storeId]);
  useLive('clock:changed', () => load(), [storeId]);
  useLive('menu:changed', (e) => { if (e.storeChanged && e.storeId === Number(storeId)) load(); }, [storeId]);

  // nếu khung đang chọn không còn hợp lệ thì bỏ chọn
  useEffect(() => {
    if (!days || !value?.slot) return;
    const d = days.find((x) => x.date === value.date);
    const s = d?.slots.find((x) => x.start === value.slot);
    if (!s || !s.available) onChange(null);
  }, [days]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (days && !value && days[0] && !days[0].slots.some((s) => s.available) && dayIdx === 0) setDayIdx(1);
  }, [days]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!days) return <div className="muted small">Đang tải khung giờ…</div>;
  const day = days[dayIdx];
  if (!day) return <div className="muted">Không có khung giờ.</div>;
  return (
    <div>
      <div className="chips day-switch">
        {days.map((d, i) => (
          <button type="button" key={d.date} aria-pressed={i === dayIdx} className={`chip ${i === dayIdx ? 'on' : ''}`} onClick={() => {
            if (dayIdx !== i) { setDayIdx(i); onChange(null); }
          }}>
            {d.label} {d.date.slice(8, 10)}/{d.date.slice(5, 7)}
            <small>{d.slots.filter((s) => s.available).length} khung trống</small>
          </button>
        ))}
      </div>
      <div className="slots">
        {day.slots.map((s) => {
          const on = value?.date === day.date && value?.slot === s.start;
          return (
            <button type="button" key={s.start} className={`slot ${on ? 'on' : ''}`} disabled={!s.available}
              title={s.reason || ''} onClick={() => onChange({ date: day.date, slot: s.start, label: s.label })}>
              <b>{s.label}</b>
              <small>{s.available ? `Còn ${s.capacity - s.used}/${s.capacity} chỗ` : s.reason}</small>
              <Meter used={s.used} capacity={s.capacity} />
            </button>
          );
        })}
      </div>
      <p className="muted small" style={{ marginBottom: 0 }}>Đặt trước giờ bắt đầu khung ít nhất 45 phút. Mỗi khung có số đơn tối đa để bếp nấu kịp.</p>
    </div>
  );
}
