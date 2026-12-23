import { useLayoutEffect, useRef, useId, cloneElement, isValidElement, Children } from 'react';
import { createPortal } from 'react-dom';
import { STATUS, money } from '../lib/format.js';
import Icon from './Icon.jsx';

export function Modal({ title, onClose, children, footer, wide }) {
  const box = useRef(null);
  const titleId = useId();
  useLayoutEffect(() => {
    const back = document.activeElement;
    const root = document.getElementById('root');
    const inert = root.inert;
    const overflow = document.body.style.overflow;
    if (!box.current.contains(back)) box.current.focus({ preventScroll: true });
    root.inert = true;
    document.body.style.overflow = 'hidden';
    return () => {
      root.inert = inert;
      document.body.style.overflow = overflow;
      back?.focus?.({ preventScroll: true });
    };
  }, []);
  const onKeyDown = (e) => {
    if (e.key === 'Escape') return onClose?.();
    if (e.key !== 'Tab') return;
    const controls = [...box.current.querySelectorAll('a[href], button, input, select, textarea, [tabindex]')]
      .filter((el) => el.tabIndex >= 0 && !el.matches(':disabled') && el.getClientRects().length);
    const first = controls[0];
    const last = controls.at(-1);
    if (!first || e.target === box.current || e.target === (e.shiftKey ? first : last)) {
      e.preventDefault();
      (e.shiftKey ? last : first)?.focus();
    }
  };
  // Hộp thoại phải nằm ngoài các lớp riêng của banner, thanh dính và thẻ món.
  return createPortal(
    <div className="overlay" onKeyDown={onKeyDown} onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}>
      <div className={`modal ${wide ? 'wide' : ''}`} role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1} ref={box}>
        <div className="mh"><h2 id={titleId}>{title}</h2><button type="button" className="btn ghost sm" onClick={onClose} aria-label="Đóng"><Icon name="x" /></button></div>
        <div className="mb">{children}</div>
        {footer && <div className="mf">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

export const StatusPill = ({ status }) => {
  const s = STATUS[status] || { label: status, tone: 'muted' };
  return <span className={`pill ${s.tone}`}>{s.label}</span>;
};

export const Empty = ({ children }) => <div className="empty"><div>{children}</div></div>;

export const Loading = () => <div className="empty">Đang tải…</div>;

export const ErrorBox = ({ error }) => (error ? <div className="err-box" role="alert">{error}</div> : null);

export function Stars({ value = 0, count, size }) {
  const v = Math.round(Number(value));
  return (
    <span className="small" style={size ? { fontSize: size } : undefined}>
      <span className="stars">{'★'.repeat(v)}<span style={{ color: '#E2E8F0' }}>{'★'.repeat(5 - v)}</span></span>
      {count !== undefined && <span className="muted"> {Number(value) ? Number(value).toFixed(1) : '–'} ({count})</span>}
    </span>
  );
}

export function StarInput({ value, onChange }) {
  return (
    <span className="stars star-input" role="group" aria-label="Chấm điểm">
      {[1, 2, 3, 4, 5].map((i) => (
        <button type="button" key={i} onClick={() => onChange(i)} className={i <= value ? 'on' : ''} aria-pressed={i === value} aria-label={`${i} sao`}>★</button>
      ))}
    </span>
  );
}

export function Qty({ value, onChange, max = 50, size = '' }) {
  return (
    <span className={`qty ${size}`} role="group" aria-label="Số lượng">
      <button type="button" onClick={() => onChange(value - 1)} aria-label="Giảm"><Icon name="minus" /></button>
      <span className="num" aria-live="polite">{value}</span>
      <button type="button" onClick={() => onChange(Math.min(max, value + 1))} aria-label="Tăng"><Icon name="plus" /></button>
    </span>
  );
}

/** Ảnh món: <img> tải lười, có kích thước sẵn để trang không nhảy; bấm được thì là <button> */
export function DishThumb({ dish, className = 'thumb', children, onClick, eager = false }) {
  const inner = (
    <>
      {dish.image
        ? <img src={dish.image} alt={onClick || className !== 'thumb' ? '' : dish.name} width="400" height="300" loading={eager ? 'eager' : 'lazy'} decoding="async" fetchpriority={eager ? 'high' : undefined} />
        : <span aria-hidden="true">{dish.emoji}</span>}
      {children}
    </>
  );
  const style = dish.image ? undefined : { background: dish.color || 'var(--orange-50)' };
  if (onClick) return <button type="button" className={`${className} as-btn`} style={style} onClick={onClick} aria-label={`Xem chi tiết ${dish.name}`}>{inner}</button>;
  return <div className={className} style={style}>{inner}</div>;
}

/** Nhãn gắn với ô nhập qua htmlFor/id, nên bấm vào nhãn là vào ô */
export function Field({ label, hint, children }) {
  const auto = useId();
  const only = Children.count(children) === 1 && isValidElement(children) ? children : null;
  const id = only ? only.props.id || auto : undefined;
  const hintId = hint ? `${auto}-hint` : undefined;
  const control = only ? cloneElement(only, { id, 'aria-describedby': hintId }) : children;
  return <div className="field"><label htmlFor={id}>{label}</label>{control}{hint && <span className="hint" id={hintId}>{hint}</span>}</div>;
}

export const Money = ({ v }) => <span className="nowrap">{money(v)}</span>;

export function Meter({ used, capacity }) {
  const pct = Math.min(100, Math.round((used / capacity) * 100));
  return <div className={`meter ${pct >= 100 ? 'full' : pct >= 70 ? 'mid' : ''}`}><i style={{ width: `${pct}%` }} /></div>;
}
