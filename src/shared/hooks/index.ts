import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../messaging/client';
import { EVENT_CHANNEL, type GlyphEvent } from '../messaging/protocol';
import type { GlyphSettings } from '../types/models';

/** Subscribe to GLYPH change events broadcast by the background. */
export function useGlyphEvents(handler: (e: GlyphEvent, sender: chrome.runtime.MessageSender) => void): void {
  const ref = useRef(handler);
  ref.current = handler;
  useEffect(() => {
    const listener = (msg: unknown, sender: chrome.runtime.MessageSender) => {
      if (msg && typeof msg === 'object' && (msg as GlyphEvent).channel === EVENT_CHANNEL) ref.current(msg as GlyphEvent, sender);
      return false;
    };
    chrome.runtime.onMessage.addListener(listener);
    return () => chrome.runtime.onMessage.removeListener(listener);
  }, []);
}

/** Load async data and reload it whenever GLYPH data changes. */
export function useLiveQuery<T>(load: () => Promise<T>, deps: unknown[] = []): { data: T | undefined; error: string | null; loading: boolean; reload: () => void } {
  const [data, setData] = useState<T>();
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const seq = useRef(0);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const run = useCallback(() => {
    const s = ++seq.current;
    setLoading(true);
    load().then((d) => { if (s === seq.current) { setData(d); setError(null); } })
      .catch((e) => { if (s === seq.current) setError(e instanceof Error ? e.message : String(e)); })
      .finally(() => { if (s === seq.current) setLoading(false); });
  }, deps); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { run(); }, [run]);
  useGlyphEvents((e) => { if (e.type === 'data-changed') run(); });
  return { data, error, loading, reload: run };
}

/** Apply the theme preference to <html>. */
export function useTheme(): GlyphSettings | undefined {
  const { data } = useLiveQuery(() => api('settings.get'));
  useEffect(() => {
    const pref = data?.theme ?? 'system';
    const mq = matchMedia('(prefers-color-scheme: dark)');
    const apply = () => document.documentElement.classList.toggle('dark', pref === 'dark' || (pref === 'system' && mq.matches));
    apply();
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [data?.theme]);
  return data;
}

export function useToast(): { message: { text: string; tone: 'info' | 'error' } | null; show: (text: string, tone?: 'info' | 'error') => void } {
  const [message, setMessage] = useState<{ text: string; tone: 'info' | 'error' } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const show = useCallback((text: string, tone: 'info' | 'error' = 'info') => {
    setMessage({ text, tone });
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setMessage(null), 2800);
  }, []);
  return { message, show };
}
