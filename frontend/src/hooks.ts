import { useEffect, useState } from "react";

export function useOnline(): boolean {
  const [online, setOnline] = useState(() => navigator.onLine !== false);
  useEffect(() => {
    const goOnline = () => setOnline(true);
    const goOffline = () => setOnline(false);
    window.addEventListener("online", goOnline);
    window.addEventListener("offline", goOffline);
    return () => {
      window.removeEventListener("online", goOnline);
      window.removeEventListener("offline", goOffline);
    };
  }, []);
  return online;
}

export function useTimezoneRevision(): number {
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const stamp = () =>
      `${Intl.DateTimeFormat().resolvedOptions().timeZone}|${new Date().getTimezoneOffset()}`;
    let last = stamp();
    const check = () => {
      const next = stamp();
      if (next !== last) {
        last = next;
        setRevision((n) => n + 1);
      }
    };
    const timer = window.setInterval(check, 30000);
    window.addEventListener("focus", check);
    document.addEventListener("visibilitychange", check);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", check);
      document.removeEventListener("visibilitychange", check);
    };
  }, []);
  return revision;
}

export function useImagesLoaded(urls: string[], enabled = true): boolean {
  const key = urls.join("|");
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    if (!enabled) {
      setLoaded(false);
      return;
    }
    const list = key ? key.split("|") : [];
    if (list.length === 0) {
      setLoaded(true);
      return;
    }
    let cancelled = false;
    let remaining = list.length;
    setLoaded(false);
    const finish = () => {
      remaining -= 1;
      if (remaining <= 0 && !cancelled) setLoaded(true);
    };
    for (const url of list) {
      const img = new Image();
      img.onload = finish;
      img.onerror = finish;
      img.src = url;
    }
    return () => {
      cancelled = true;
    };
  }, [key, enabled]);
  return loaded;
}
