import { useEffect, useState } from 'react';

const MINUTE = 60_000;

/** Ticks on the minute, so countdowns and "biting now" stay right while the page is open. Off = no ticking. */
export function useNow(on = true) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!on) return;
    setNow(Date.now());
    let id = 0;
    const tick = () => {
      setNow(Date.now());
      id = window.setTimeout(tick, MINUTE - (Date.now() % MINUTE) + 50);
    };
    id = window.setTimeout(tick, MINUTE - (Date.now() % MINUTE) + 50);
    return () => clearTimeout(id);
  }, [on]);
  return now;
}
