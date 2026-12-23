import { useEffect, useState } from 'react';
import { Loading } from '../components/ui.jsx';

/** Ghi công tác giả ảnh món ăn (Wikimedia Commons, giấy phép CC) */
export default function Credits() {
  const [list, setList] = useState(null);
  useEffect(() => { fetch('/mon/nguon.json').then((r) => r.json()).then(setList); }, []);
  return (
    <main style={{ maxWidth: 980 }}>
      <h1>Nguồn ảnh món ăn</h1>
      <p className="muted">Ảnh chụp thật lấy từ Wikimedia Commons, đều cho phép dùng lại theo giấy phép ghi bên dưới. Ảnh đã được cắt về khung 4:3.</p>
      {!list ? <Loading /> : (
        <div className="panel table-wrap">
          <table className="tbl credits">
            <thead><tr><th>Món</th><th>Tác giả</th><th>Giấy phép</th><th>Ảnh gốc</th></tr></thead>
            <tbody>{list.map((c) => (
              <tr key={c.file}>
                <td><div className="row"><div className="dish-avatar" style={{ backgroundImage: `url(/mon/${c.file})` }} /><b>{c.dish}</b></div></td>
                <td>{c.author}</td>
                <td>{c.licenseUrl ? <a href={c.licenseUrl} target="_blank" rel="noreferrer">{c.license}</a> : c.license}</td>
                <td><a href={c.page} target="_blank" rel="noreferrer">{c.title}</a></td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
    </main>
  );
}
