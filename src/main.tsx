import { createRoot } from "react-dom/client";
import "./index.css";
import App from "./App";
import { registerServiceWorker } from "@/lib/serviceWorker";

const wait = (ms: number) => new Promise((resolve) => window.setTimeout(resolve, ms));
type AuthLockGrantedCallback = (lock: Lock | null) => Promise<unknown> | unknown;

const ensureAuthLockManager = () => {
  if ('locks' in navigator) return;

  const ownerPrefix = `${Date.now()}:${Math.random().toString(36).slice(2)}`;
  let counter = 0;

  Object.defineProperty(navigator, 'locks', {
    configurable: true,
    value: {
      async request(name: string, optionsOrCallback: LockOptions | AuthLockGrantedCallback, callback?: AuthLockGrantedCallback) {
        const options = typeof optionsOrCallback === 'function' ? {} : optionsOrCallback;
        const cb = (typeof optionsOrCallback === 'function' ? optionsOrCallback : callback) as AuthLockGrantedCallback;
        const key = `fawz-auth-lock:${name}`;
        const owner = `${ownerPrefix}:${counter++}`;
        const ttl = 15000;

        while (true) {
          if (options.signal?.aborted) throw new DOMException('Lock request aborted', 'AbortError');
          const current = localStorage.getItem(key);
          const [expiresAt = '0'] = current?.split(':') ?? [];
          if (!current || Number(expiresAt) < Date.now() || options.steal) {
            localStorage.setItem(key, `${Date.now() + ttl}:${owner}`);
            if (localStorage.getItem(key)?.endsWith(owner)) break;
          }
          if (options.ifAvailable) return cb(null);
          await wait(75);
        }

        try {
          return await cb({ name, mode: options.mode ?? 'exclusive' } as Lock);
        } finally {
          if (localStorage.getItem(key)?.endsWith(owner)) localStorage.removeItem(key);
        }
      },
      async query() {
        return { held: [], pending: [] };
      },
    } satisfies Pick<LockManager, 'request' | 'query'>,
  });
};

ensureAuthLockManager();

if (!('__fawzAuthLockPatched' in window)) {
  Object.defineProperty(window, '__fawzAuthLockPatched', { value: true });
  const originalRequest = navigator.locks.request.bind(navigator.locks);
  navigator.locks.request = ((name: string, optionsOrCallback: LockOptions | AuthLockGrantedCallback, callback?: AuthLockGrantedCallback) => {
    const options = typeof optionsOrCallback === 'function' ? undefined : optionsOrCallback;
    const cb = typeof optionsOrCallback === 'function' ? optionsOrCallback : callback;
    if (name.includes('supabase') && options?.steal) {
      return originalRequest(name, { mode: options.mode ?? 'exclusive' }, cb as AuthLockGrantedCallback);
    }
    return typeof optionsOrCallback === 'function'
      ? originalRequest(name, optionsOrCallback)
      : originalRequest(name, optionsOrCallback, callback as AuthLockGrantedCallback);
  }) as LockManager['request'];
}

window.addEventListener("load", () => { void registerServiceWorker().catch(() => undefined); });
createRoot(document.getElementById("root")!).render(<App />);
