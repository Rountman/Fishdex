// The overlay over the game: a Document Picture-in-Picture window (Chrome / Edge on a computer) that stays above
// the Fishao window. React renders into it through a portal; it gets the page's styles, theme and language.
import { useCallback, useEffect, useRef, useState } from 'react';

type DocumentPiP = { requestWindow(options?: { width?: number; height?: number }): Promise<Window>; window: Window | null };

const api = (): DocumentPiP | undefined =>
  typeof window === 'undefined' ? undefined : (window as unknown as { documentPictureInPicture?: DocumentPiP }).documentPictureInPicture;

/** The page's theme and language attributes follow into the window (dark mode switches there too). */
const ATTRS = ['data-theme', 'lang', 'style', 'class'];

export function useOverlay(enabled: boolean, title: string) {
  const [win, setWin] = useState<Window | null>(null);
  const supported = !!api();
  const titleRef = useRef(title);

  const show = useCallback(async () => {
    const pip = api();
    if (!pip) return;
    if (pip.window) return pip.window.focus();
    let w: Window;
    try {
      w = await pip.requestWindow({ width: 380, height: 560 });
    } catch {
      return; // no user activation, or the browser said no
    }
    const d = w.document;
    // the window's document is about:blank: resolve the page's relative URLs (styles, fonts, fish images) as the page does
    const base = d.createElement('base');
    base.href = document.baseURI;
    d.head.append(base);
    for (const n of document.head.querySelectorAll('link[rel="stylesheet"], style')) d.head.append(n.cloneNode(true));
    w.addEventListener('pagehide', () => setWin(null), { once: true });
    setWin(w);
  }, []);

  const close = useCallback(() => win?.close(), [win]);

  // unlinking the game closes the window
  useEffect(() => { if (!enabled) win?.close(); }, [enabled, win]);

  useEffect(() => {
    if (!win) return;
    const src = document.documentElement;
    const copy = () => {
      // the open window, read from the API (the state only says that there is one)
      const doc = api()?.window?.document;
      if (!doc) return;
      doc.title = titleRef.current;
      const dst = doc.documentElement;
      for (const a of ATTRS) {
        const v = src.getAttribute(a);
        if (v === null) dst.removeAttribute(a); else dst.setAttribute(a, v);
      }
    };
    copy();
    const mo = new MutationObserver(copy);
    mo.observe(src, { attributes: true, attributeFilter: ATTRS });
    return () => mo.disconnect();
  }, [win]);

  // a new language changes the title too (and `lang`, which runs copy)
  useEffect(() => { titleRef.current = title; }, [title]);

  return { supported, win, open: win !== null, show, close };
}
