// UI state lives in the query string (GitHub Pages has no SPA fallback, so no paths).
// ?fish=<id> opens the detail; filters use q, area, rarity, bait, status, bred, unl, view; tab=current|market|furniture|guides|timers|breeders|online
// (current: carea=a,b, chide, cown=0; market: marea, mq, mown=0, mplus=1; guides: gsec, gfruit, ghide=1, gfos; breeders: vs, vwhat, varea;
// online, admin only: odays=7|90|0).

export function readParams(): URLSearchParams {
  return new URLSearchParams(window.location.search);
}

/** Replaces the query without adding history entries; empty values are removed. */
export function writeParams(values: Record<string, string | null | undefined>) {
  const url = new URL(window.location.href);
  for (const [k, v] of Object.entries(values)) {
    if (v) url.searchParams.set(k, v);
    else url.searchParams.delete(k);
  }
  window.history.replaceState(window.history.state, '', url);
}
