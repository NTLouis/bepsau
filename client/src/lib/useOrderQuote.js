import { useCallback, useEffect, useMemo, useState } from 'react';
import { post } from './api.js';

// Chỉ kết quả của lần tính mới nhất mới có thể dùng để đặt hàng.
// Ô nhập mã là bản nháp, tách khỏi Mã giảm giá máy chủ đã áp dụng.
export default function useOrderQuote(storeId, items, enabled = true) {
  const [selection, setSelection] = useState({ code: '' });
  const [result, setResult] = useState(null);
  const request = useMemo(() => (
    enabled && storeId && items.length
      ? { storeId, items, voucherCode: selection.code }
      : null
  ), [enabled, storeId, items, selection]);

  useEffect(() => {
    if (!request) return;
    let current = true;
    post('/orders/quote', request)
      .then((quote) => { if (current) setResult({ request, quote }); })
      .catch((e) => { if (current) setResult({ request, error: e.message }); });
    return () => { current = false; };
  }, [request]);

  const latest = result?.request === request ? result : null;
  const quote = latest?.quote;
  const apply = (code) => setSelection({ code: code.trim() });
  const retry = useCallback(() => setSelection((current) => ({ ...current })), []);
  return {
    quote, apply, error: latest?.error,
    pending: !!request && !latest,
    retry,
    // Khi máy chủ báo thay đổi giá, chỉ tính lại mã đã dùng trong đơn.
    refresh: () => apply(quote?.voucher?.code || ''),
    confirmation: quote && !quote.belowMinimum
      ? { voucherCode: quote.voucher?.code || '', expectedTotal: quote.total }
      : null,
  };
}
