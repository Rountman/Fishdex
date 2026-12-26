// Journal sections (masthead tabs), in display order. `?tab=` holds any but the first.
export const TABS = ['fish', 'current', 'market', 'furniture', 'guides', 'timers', 'breeders', 'online'] as const;
export type Tab = typeof TABS[number];
/** Hráči online: only the admin sees the tab (and only the admin gets the data from the API). */
export const PUBLIC_TABS: readonly Tab[] = TABS.filter(t => t !== 'online');
