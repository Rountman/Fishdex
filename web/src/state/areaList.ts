// Several areas in one query parameter (Aktuální `carea`, Trh `marea`), comma-separated.
type HasId = { id: string };

/** Known ids only, in data order, no repeats; an old single-area link still works. */
export function parseAreaList(v: string | null, areas: readonly HasId[]): string[] {
  const want = new Set((v ?? '').split(',').map(s => s.trim()).filter(Boolean));
  return areas.map(a => a.id).filter(id => want.has(id));
}

export const serializeAreaList = (ids: readonly string[]) => (ids.length ? ids.join(',') : null);

/** Empty selection = every area. */
export const inAreas = (fishAreas: readonly string[], selected: readonly string[]) =>
  selected.length === 0 || fishAreas.some(a => selected.includes(a));
