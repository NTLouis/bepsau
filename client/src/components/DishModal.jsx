import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import { money, dateVN } from '../lib/format.js';
import { Modal, Stars, DishThumb, Loading } from './ui.jsx';

export default function DishModal({ dishId, onClose, footer }) {
  const [d, setD] = useState(null);
  useEffect(() => { api(`/dishes/${dishId}`).then(setD); }, [dishId]);
  return (
    <Modal title={d?.dish.name || 'Món ăn'} onClose={onClose} footer={footer}>
      {!d ? <Loading /> : (
        <>
          <DishThumb dish={d.dish} className="thumb" eager />
          <div className="row between" style={{ marginTop: 12 }}>
            <span className="price" style={{ fontSize: 20 }}>{money(d.dish.price)} <span className="muted small">/ {d.dish.unit}</span></span>
            <Stars value={d.dish.rating} count={d.dish.rating_count} />
          </div>
          <p>{d.dish.description}</p>
          <h3>Đánh giá từ khách đã ăn</h3>
          {!d.reviews.length && <div className="muted small">Chưa có đánh giá.</div>}
          <div className="list">
            {d.reviews.map((r, i) => (
              <div className="li" key={i}>
                <div className="row between"><b className="small">{r.full_name}</b><span className="muted small">{dateVN(r.updated_at)}</span></div>
                <Stars value={r.rating} />{r.comment && <div className="small">{r.comment}</div>}
              </div>
            ))}
          </div>
        </>
      )}
    </Modal>
  );
}
