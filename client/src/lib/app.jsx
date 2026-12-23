// Trạng thái chung: người dùng, đồng hồ hệ thống, giỏ hàng, thông báo nhanh, socket
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { api, setToken, getToken } from './api.js';
import { connectSocket, getSocket } from './socket.js';

const Ctx = createContext(null);
export const useApp = () => useContext(Ctx);

const emptyCart = () => ({ storeId: null, items: {} });
const guestCartKey = 'bs_cart:guest';
const cartKey = (user) => user ? `bs_cart:${user.id}` : guestCartKey;
const cartStorage = (user) => user ? localStorage : sessionStorage;
function loadCart(user) {
  if (user && user.role !== 'customer') return emptyCart();
  try {
    const cart = JSON.parse(cartStorage(user).getItem(cartKey(user)));
    if (cart?.items && typeof cart.items === 'object') return cart;
  } catch { /* Giỏ lưu trên máy bị lỗi, cho phép chọn lại món. */ }
  return emptyCart();
}

export function AppProvider({ children }) {
  const [user, setUser] = useState(null);
  const [ready, setReady] = useState(false);
  const [config, setConfig] = useState(null);
  const [toasts, setToasts] = useState([]);
  const [cart, setCart] = useState(emptyCart);
  const [unread, setUnread] = useState(0);
  const [nowStr, setNowStr] = useState(null);
  const [socketVer, setSocketVer] = useState(0);
  const [ward, setWardState] = useState(() => sessionStorage.getItem('bs_ward') || '');
  const setWard = useCallback((w) => { const v = w ? String(w) : ''; if (v) sessionStorage.setItem('bs_ward', v); else sessionStorage.removeItem('bs_ward'); setWardState(v); }, []);
  const offsetRef = useRef(0);

  const toast = useCallback((msg, tone = 'ok') => {
    const id = Math.random();
    setToasts((t) => [...t, { id, msg, tone }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3800);
  }, []);

  const applyClock = useCallback((clock) => {
    setNowStr(clock.now);
    // giữ độ lệch giữa giờ hệ thống (có thể là Giờ demo) và giờ máy khách
    offsetRef.current = new Date(clock.now.replace(' ', 'T')).getTime() - Date.now();
    setConfig((c) => (c ? { ...c, clock } : c));
  }, []);

  const loadConfig = useCallback(async () => {
    const c = await api('/config');
    setConfig(c);
    applyClock(c.clock);
  }, [applyClock]);

  const refreshUnread = useCallback(async () => {
    const token = getToken();
    if (!token) return setUnread(0);
    try {
      const { unread } = await api('/notifications');
      if (token === getToken()) setUnread(unread);
    } catch { /* bỏ qua */ }
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      // máy chủ có thể khởi động chậm hơn giao diện: thử lại vài lần
      for (let i = 0; active && i < 10; i++) {
        try { await loadConfig(); break; } catch { await new Promise((r) => setTimeout(r, 1500)); }
      }
      let current = null;
      if (active && getToken()) {
        try { current = (await api('/auth/me')).user; } catch { if (active) setToken(null); }
      }
      if (!active) return;
      setUser(current);
      setCart(loadCart(current));
      setReady(true);
    })();
    return () => { active = false; };
  }, [loadConfig]);

  // đồng hồ hiển thị, chạy theo giờ hệ thống
  useEffect(() => {
    const pad = (n) => String(n).padStart(2, '0');
    const tick = () => {
      const d = new Date(Date.now() + offsetRef.current);
      setNowStr(`${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`);
    };
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, []);

  // kết nối lại socket mỗi khi đổi người dùng
  useEffect(() => {
    if (!ready) return;
    const s = connectSocket();
    s.on('clock:changed', (clock) => applyClock(clock));
    s.on('notification:new', (n) => { refreshUnread(); if (n?.title) toast(n.title, 'info'); });
    setSocketVer((v) => v + 1);
    refreshUnread();
    return () => s.disconnect();
  }, [user?.id, ready, applyClock, refreshUnread, toast]);

  useEffect(() => {
    if (!ready || (user && user.role !== 'customer')) return;
    const storage = cartStorage(user);
    if (Object.keys(cart.items).length) storage.setItem(cartKey(user), JSON.stringify(cart));
    else storage.removeItem(cartKey(user));
  }, [cart, ready, user]);

  const login = useCallback((token, u) => {
    // Ưu tiên giỏ vừa chọn trước khi đăng nhập, không tự thêm món từ lần trước.
    const useGuestCart = !user && u.role === 'customer' && Object.keys(cart.items).length > 0;
    if (useGuestCart) sessionStorage.removeItem(guestCartKey);
    setCart(useGuestCart ? cart : loadCart(u));
    setToken(token);
    setUser(u);
  }, [user, cart]);
  const logout = useCallback(() => {
    setToken(null);
    setUser(null);
    setUnread(0);
    setWard('');
    setCart(loadCart(null));
  }, [setWard]);

  const cartApi = useMemo(() => ({
    count: Object.values(cart.items).reduce((a, b) => a + b, 0),
    setQty(storeId, dishId, qty, name) {
      setCart((c) => {
        const base = c.storeId === storeId ? c : { storeId, items: {} };
        const items = { ...base.items };
        // Nhớ tên để khách vẫn nhận ra món khi món đã biến mất khỏi thực đơn.
        const names = { ...base.names };
        if (qty <= 0) {
          delete items[dishId];
          delete names[dishId];
        } else {
          items[dishId] = Math.min(qty, 50);
          if (name) names[dishId] = name;
        }
        return { storeId, items, names };
      });
    },
    clear() { setCart({ storeId: null, items: {} }); },
  }), [cart]);

  const value = { socketVer, user, setUser, ready, config, loadConfig, nowStr, toast, toasts, cart, cartApi, login, logout, unread, refreshUnread, ward, setWard };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** Nghe một sự kiện tức thời từ máy chủ */
export function useLive(event, handler, deps = []) {
  const { socketVer } = useApp();
  useEffect(() => {
    if (!socketVer) return undefined;
    const s = getSocket();
    s.on(event, handler);
    return () => s.off(event, handler);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [event, socketVer, ...deps]);
}

/** Tải dữ liệu từ API, có reload */
export function useFetch(fn, deps = []) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);
  const fnRef = useRef(fn);
  const latest = useRef(0);
  fnRef.current = fn;
  const reload = useCallback(async () => {
    const id = ++latest.current;
    setError(null);
    try {
      const next = await fnRef.current();
      if (id === latest.current) setData(next);
    } catch (e) {
      if (id === latest.current) setError(e.message);
    } finally {
      if (id === latest.current) setLoading(false);
    }
  }, []);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { setLoading(true); reload(); }, deps);
  return { data, error, loading, reload, setData };
}
