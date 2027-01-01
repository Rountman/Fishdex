import { MotionConfig } from 'motion/react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AreaIndex } from './components/AreaIndex';
import { BackupDialog } from './components/BackupDialog';
import { BreedersView } from './components/BreedersView';
import { CompareView } from './components/CompareView';
import { CurrentView } from './components/CurrentView';
import { ExportButton } from './components/ExportButton';
import { CARD_HELP_ID } from './components/FishCard';
import { FishDetail } from './components/FishDetail';
import { FishGrid } from './components/FishGrid';
import { Filters } from './components/Filters';
import { ZoneMap } from './components/ZoneMap';
import { Footer } from './components/Footer';
import { ITEM_HELP_ID } from './components/FurnitureCard';
import { FurnitureFilters } from './components/FurnitureFilters';
import { FurnitureIndex } from './components/FurnitureIndex';
import { FurnitureView } from './components/FurnitureView';
import { GuidesIndex } from './components/GuidesIndex';
import { GuidesView } from './components/GuidesView';
import { Masthead } from './components/Masthead';
import { Modal } from './components/Modal';
import { SyncPanel } from './components/SyncPanel';
import { MarketView } from './components/MarketView';
import { OnlineView } from './components/OnlineView';
import { BackupHint, BridgeNotice, StorageNotice } from './components/Notices';
import { Overview } from './components/Overview';
import { TimersView } from './components/TimersView';
import { Toast, type ToastData } from './components/Toast';
import { baitOdds, bestBait } from './bait/odds';
import { AREAS, COLLECTIONS, FISH, FISH_IDS, FRUIT_REWARDS, FURNITURE, FURNITURE_IDS, isBackyard } from './data';
import type { FossilPiece } from './data/types';
import { guidesTotals, parseGuides, serializeGuides, type GuidesFilters } from './guides/guides';
import { areaScores, journalOf, split, WHATS, type What } from './breeders/compare';
import type { Catches } from './breeders/api';
import { useBreeders } from './breeders/useBreeders';
import { useSession } from './breeders/useSession';
import { useSync, type SyncResult } from './sync/useSync';
import { marketFacets, marketRows, parseMarket, serializeMarket, todayOf, type MarketFilters } from './market/market';
import { mmdd } from './current/current';
import { useNow } from './hooks/useNow';
import { toGameCatches, type BridgeCatch } from './game/bridge';
import { useGameBridge, type GameSync } from './game/useGameBridge';
import { useOverlay } from './game/useOverlay';
import { inventoryView } from './game/view';
import { afterImport, isNewerInventory, logEntries, logNews, type FishIds, type GameLog } from './game/log';
import { GameImport } from './components/GameImport';
import { GameOverlay } from './components/GameOverlay';
import { inventoryRows, inventorySummary } from './market/inventory';
import { profits } from './market/profit';
import { useMarket } from './market/useMarket';
import { isZonedArea, unlockArea } from './data/types';
import { MOBILE, useMediaQuery } from './hooks/useMediaQuery';
import { fishName, itemName } from './i18n/format';
import { I18nProvider } from './i18n/I18n';
import { STRINGS } from './i18n/strings';
import { downloadProgress } from './progress/download';
import { ownedCount, totals, type ImportPreview } from './progress/progress';
import type { ProgressField } from './progress/schema';
import { useProgress } from './progress/useProgress';
import { applyFilters, EMPTY_FILTERS, facets as countFacets, locationPatch, parseFilters, parseSort, serializeFilters, serializeSort, sortFish, type Filters as FilterState, type Sort, type View } from './state/filters';
import {
  applyFurnitureFilters, EMPTY_FURNITURE_FILTERS, furnitureFacets, parseFurnitureFilters, parseFurnitureSort, serializeFurnitureFilters,
  serializeFurnitureSort, sortFurniture, type FurnitureSort,
  type FurnitureFilters as FurnitureFilterState,
} from './state/furnitureFilters';
import { parseAreaList, serializeAreaList } from './state/areaList';
import { lockedFish } from './state/catchable';
import { shouldShowHint, usePrefs } from './state/prefs';
import { PUBLIC_TABS, TABS, type Tab } from './state/tabs';
import { buildIndex } from './state/search';
import type { TimerId } from './timers/timers';
import { useTimers } from './timers/useTimers';
import { DEFAULT_ZONE, fixedOffset, localizeFish, offsetLabel, prefOffset, resolveZone } from './time/zone';
import { DEFAULT_RANGE, parseRange } from './online/online';
import { readParams, writeParams } from './url';
import styles from './App.module.css';

const INDEX = buildIndex(FISH);
const AREA_IDS = new Set(AREAS.map(a => a.id));
const AREA_NAMES = new Map(AREAS.map(a => [a.id, a.name]));
const FISH_BY_ID = new Map(FISH.map(f => [f.id, f]));
/** Most do hry: the game speaks fishao.net ids. */
const ID_BY_NET = new Map(FISH.map(f => [f.netId, f.id]));
const FISH_BY_NET = new Map(FISH.map(f => [f.netId, f]));
const CURRENT_AREAS = AREAS.filter(a => a.count > 0);
const areaName = (id: string) => AREA_NAMES.get(id) ?? id;
const FINDEX = buildIndex(FURNITURE);
const COLLECTION_IDS = new Set(COLLECTIONS.map(c => c.id));
const PRICES = FURNITURE.flatMap(x => (x.price === null ? [] : [x.price]));
const PRICE_BOUNDS = { min: Math.min(...PRICES), max: Math.max(...PRICES) };
const ITEM_BY_ID = new Map(FURNITURE.map(f => [f.id, f]));
const SET_COUNT = COLLECTIONS.filter(c => c.kind === 'set').length;
const BACKYARD_FISH = FISH.filter(isBackyard);
const BACKYARD_IDS: ReadonlySet<string> = new Set(BACKYARD_FISH.map(f => f.id));
const LOG_IDS: FishIds = {
  byNet: ID_BY_NET, backyard: BACKYARD_IDS, raft: new Set(FISH.filter(f => unlockArea(f) === 'lucky-raft').map(f => f.id)),
};
const parseVs = (v: string | null) => (v && /^\d{1,9}$/.test(v) ? Number(v) : null);
const parseWhat = (v: string | null): What | null => ((WHATS as readonly string[]).includes(v ?? '') ? v as What : null);
/** '' = all, an area id or '<area>:<Spot>' from the data. */
const parsePlace = (v: string | null) =>
  (v && AREAS.some(a => a.id === v || a.spots.some(s => `${a.id}:${s}` === v)) ? v : '');
const parseTab = (v: string | null): Tab => ((TABS as readonly string[]).includes(v ?? '') ? v as Tab : 'fish');

export default function App() {
  const [prefs, setPrefs] = usePrefs();
  const { lang } = prefs;
  const t = STRINGS[lang];
  const p = useProgress();
  const mobile = useMediaQuery(MOBILE);
  const systemDark = useMediaQuery('(prefers-color-scheme: dark)');
  const dark = prefs.theme === 'dark' || (prefs.theme === 'auto' && systemDark);

  // catch times in the data are game time (UTC); everything on screen uses the picked zone
  const [openedAt] = useState(Date.now);
  const offset = useMemo(() => prefOffset(prefs.zone, openedAt), [prefs.zone, openedAt]);
  const fixed = fixedOffset(prefs.zone);
  const zoneName = prefs.zone === DEFAULT_ZONE ? t.tzCzechShort
    : fixed !== null ? offsetLabel(fixed) : resolveZone(prefs.zone).split('/').pop()!.replace(/_/g, ' ');
  const fish = useMemo(() => localizeFish(FISH, offset), [offset]);
  const fishById = useMemo(() => new Map(fish.map(f => [f.id, f])), [fish]);

  // ---- URL state ---------------------------------------------------------
  // "Za domem" / "Odemčeno: mám / nemám" are remembered (prefs) unless the link says otherwise
  const [filters, setFilters] = useState<FilterState>(() => {
    const params = readParams(), f = parseFilters(params, AREA_IDS);
    return { ...f, bred: params.has('bred') ? f.bred : prefs.have.bred, unlocked: params.has('unl') ? f.unlocked : prefs.have.unlocked };
  });
  const [sort, setSort] = useState<Sort>(() => parseSort(readParams()));
  const [tab, setTab] = useState<Tab>(() => parseTab(readParams().get('tab')));
  const [ffilters, setFFilters] = useState<FurnitureFilterState>(() => parseFurnitureFilters(readParams(), COLLECTION_IDS));
  const [fsort, setFSort] = useState<FurnitureSort>(() => parseFurnitureSort(readParams()));
  const [curAreas, setCurAreas] = useState(() => parseAreaList(readParams().get('carea'), CURRENT_AREAS));
  const [curHide, setCurHide] = useState(() => readParams().get('chide') === '1');
  // on unless the link says cown=0
  const [curOwn, setCurOwn] = useState(() => readParams().get('cown') !== '0');
  // Guides: gsec, gfruit, ghide, gfos
  const [gFilters, setGFilters] = useState<GuidesFilters>(() => parseGuides(readParams()));
  // Trh: marea, mmin, mmax, mown, msort
  const [mFilters, setMFilters] = useState<MarketFilters>(() => parseMarket(readParams()));
  // Hráči: who I compare with (entry number), what (null = whatever the player publishes) and where
  const [vs, setVs] = useState(() => parseVs(readParams().get('vs')));
  const [vsWhat, setVsWhat] = useState(() => parseWhat(readParams().get('vwhat')));
  const [vsArea, setVsArea] = useState(() => parsePlace(readParams().get('varea')));
  // Hráči online: the period
  const [oRange, setORange] = useState(() => parseRange(readParams().get('odays')));
  const [view, setView] = useState<View>(() => (readParams().get('view') === 'progress' ? 'progress' : 'grid'));
  const [openId, setOpenId] = useState<string | null>(() => {
    const id = readParams().get('fish');
    return id && FISH_BY_ID.has(id) ? id : null;
  });
  const [sheetOpen, setSheetOpen] = useState(false);
  const [backupOpen, setBackupOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [toast, setToast] = useState<ToastData | null>(null);

  useEffect(() => {
    writeParams({
      ...serializeFilters(filters), sort: serializeSort(sort), view: view === 'progress' ? 'progress' : null, fish: openId,
      tab: tab === 'fish' ? null : tab, ...serializeFurnitureFilters(ffilters), fsort: serializeFurnitureSort(fsort),
      carea: serializeAreaList(curAreas), chide: curHide ? '1' : null, cown: curOwn ? null : '0', ...serializeMarket(mFilters),
      ...serializeGuides(gFilters, tab === 'guides'),
      vs: tab === 'breeders' && vs !== null ? String(vs) : null,
      vwhat: tab === 'breeders' && vs !== null ? vsWhat : null, varea: tab === 'breeders' && vs !== null ? vsArea : null,
      odays: tab === 'online' && oRange !== DEFAULT_RANGE ? String(oRange) : null,
    });
  }, [filters, sort, view, openId, tab, ffilters, fsort, curAreas, curHide, curOwn, mFilters, gFilters, vs, vsWhat, vsArea, oRange]);

  useEffect(() => { document.documentElement.lang = lang; }, [lang]);
  useEffect(() => {
    const root = document.documentElement;
    if (prefs.theme === 'auto') delete root.dataset.theme;
    else root.dataset.theme = prefs.theme;
  }, [prefs.theme]);

  const changeFilters = useCallback((patch: Partial<FilterState>) => setFilters(f => ({ ...f, ...patch })), []);
  useEffect(() => {
    if (filters.bred !== prefs.have.bred || filters.unlocked !== prefs.have.unlocked) setPrefs({ have: { bred: filters.bred, unlocked: filters.unlocked } });
  }, [filters.bred, filters.unlocked, prefs.have, setPrefs]);
  const changeFFilters = useCallback((patch: Partial<FurnitureFilterState>) => setFFilters(f => ({ ...f, ...patch })), []);
  const changeMFilters = useCallback((patch: Partial<MarketFilters>) => setMFilters(f => ({ ...f, ...patch })), []);
  const changeGFilters = useCallback((patch: Partial<GuidesFilters>) => {
    setGFilters(f => ({ ...f, ...patch }));
    if (patch.sec) window.scrollTo({ top: 0 });
  }, []);

  // ---- progress ----------------------------------------------------------
  const toastId = useRef(0);
  const showToast = useCallback((text: string, undo?: () => void) => setToast({ id: ++toastId.current, text, undo }), []);
  const clearToast = useCallback(() => setToast(null), []);
  const { toggle, restore } = p;
  // read inside the handler, so the cards (memo) keep a stable onToggle
  const sumRef = useRef({ caught: 0, caughtGlowing: 0 });
  const onToggle = useCallback((id: string, field: ProgressField) => {
    const prev = toggle(id, field);
    const fish = FISH_BY_ID.get(id)!;
    const s = STRINGS[lang];
    let text = s.toast(fishName(fish, lang), field, !prev[field]);
    // caught / glowing: the toast shows where the journal stands now
    if (field === 'caught' || field === 'caughtGlowing') {
      const n = sumRef.current[field] + (prev[field] ? -1 : 1);
      text += ` · ${s.toastTally(field, n, FISH.length)}`;
    }
    showToast(text, () => restore(id, prev));
  }, [toggle, restore, showToast, lang]);
  // Guides › Fosilie: one piece, undo restores the whole fish entry
  const { toggleFossil } = p;
  const onFossil = useCallback((id: string, piece: FossilPiece) => {
    const prev = toggleFossil(id, piece);
    const on = !prev.fossils?.includes(piece);
    const n = (prev.fossils?.length ?? 0) + (on ? 1 : -1);
    showToast(STRINGS[lang].gd.toastPiece(fishName(FISH_BY_ID.get(id)!, lang), piece, on, n), () => restore(id, prev));
  }, [toggleFossil, restore, showToast, lang]);
  const { toggleItem, restoreItem } = p;
  const onToggleItem = useCallback((id: string) => {
    const prev = toggleItem(id);
    showToast(STRINGS[lang].toastOwned(itemName(ITEM_BY_ID.get(id)!, lang), !prev.owned), () => restoreItem(id, prev));
  }, [toggleItem, restoreItem, showToast, lang]);

  // ---- Synchronizovat: the private journal on the server, the same in every browser of one Discord account
  const timers = useTimers();
  const session = useSession();
  const sync = useSync({
    session, usable: !p.status.blocked, progress: p.progress, readProgress: p.read, applyProgress: p.apply,
    timers: timers.state, readTimers: timers.read, applyTimers: timers.merge,
  });
  // a login that was part of the sync and failed says so in the dialog it started from
  const [syncOpen, setSyncOpen] = useState(session.cameToSync && session.authError !== null);
  const { read: readJournal } = p;
  const syncToast = useCallback((result: SyncResult) => {
    const s = STRINGS[lang].sync;
    const c = totals(readJournal(), FISH_IDS);
    showToast(result === 'ok' ? s.done(c.caught, c.caughtGlowing, c.unlocked) : s.failed);
  }, [readJournal, showToast, lang]);
  const syncNow = async () => {
    const result = await sync.sync();
    if (result === 'ok') setSyncOpen(false);
    syncToast(result);
  };
  const { autoStarted } = sync;
  const autoTold = useRef(false);
  useEffect(() => {
    if (!autoStarted || autoTold.current) return;
    autoTold.current = true;
    syncToast(autoStarted);
  }, [autoStarted, syncToast]);
  const syncPanel = sync.enabled ? (
    <SyncPanel
      sync={sync} session={session} onSync={() => void syncNow()}
      onRemove={() => { if (window.confirm(t.sync.removeConfirm)) void sync.remove().then(ok => showToast(ok ? t.sync.removed : t.sync.failed)); }}
    />
  ) : null;

  // ---- Hráči: the public register
  const breeders = useBreeders({ session, mode: sync.register, progress: p.progress, backyard: BACKYARD_IDS, known: FISH_IDS });
  // Hráči online: the tab exists only for the admin. Until the login is checked nobody else gets past "loading".
  const onlineAccess = breeders.me ? (breeders.me.admin ? 'ok' : null) : !breeders.token ? null : breeders.meState === 'error' ? 'error' : 'checking';
  if (tab === 'online' && !onlineAccess) setTab('fish');
  // Ryby › Backyard › Chovatel: one player's backyard fish (register loaded on demand)
  const { ensureList, entries: breederEntries } = breeders;
  useEffect(() => { if (filters.area === 'backyard') ensureList(); }, [filters.area, ensureList]);
  const breederFish = useMemo(() => {
    if (filters.area !== 'backyard' || filters.breeder === null || !breederEntries) return null;
    return new Set(breederEntries.find(e => e.no === filters.breeder)?.fish ?? []);
  }, [filters.area, filters.breeder, breederEntries]);
  const breederOptions = useMemo(() => (breederEntries
    ? [...breederEntries].sort((a, b) => a.nick.localeCompare(b.nick, lang))
      .map(e => ({ no: e.no, nick: e.nick, count: e.fish.filter(id => BACKYARD_IDS.has(id)).length }))
    : null), [breederEntries, lang]);
  const backyardSorted = useMemo(
    () => [...BACKYARD_FISH].sort((a, b) => fishName(a, lang).localeCompare(fishName(b, lang), lang)), [lang]);

  // ---- Most do hry: catches from the Fishao client's log, only ever checked, never unchecked
  // set by the switch: the next status says whether linking worked, unless news from the game (with its undo) came first
  const gameJustOn = useRef(false);
  const { addGameCatches } = p;
  const onGameCatches = useCallback((list: BridgeCatch[]) => {
    const { catches, unknown } = toGameCatches(list, ID_BY_NET);
    if (unknown.length) console.warn('Fishdex: fish from the game not in the data', unknown);
    const changed = addGameCatches(catches);
    if (!changed.length) return;
    gameJustOn.current = false;
    const s = STRINGS[lang];
    const undo = () => { for (const c of changed) restore(c.id, c.prev); };
    if (changed.length > 1) return showToast(s.game.toastMany(changed.length), undo);
    const [c] = changed;
    const field = c.glowing ? 'caughtGlowing' : 'caught';
    const text = `${s.toast(fishName(FISH_BY_ID.get(c.id)!, lang), field, true)} · ${s.toastTally(field, sumRef.current[field] + 1, FISH.length)}`;
    showToast(s.game.toastFrom(text), undo);
  }, [addGameCatches, restore, showToast, lang]);
  // the game's album (normal and glowing) and the backyard pond: checks only what the game added since last time
  const { addGameSync } = p;
  const onGameSync = useCallback((sync: GameSync) => {
    const ids = (list: number[]) => list.flatMap(n => { const id = ID_BY_NET.get(n); return id ? [id] : []; });
    const changed = addGameSync({
      caught: ids(sync.caught), glowing: ids(sync.glowing), bred: ids(sync.pond).filter(id => BACKYARD_IDS.has(id)),
      unlocked: ids(sync.raft).filter(id => LOG_IDS.raft.has(id)),
    });
    if (!changed.length) return;
    gameJustOn.current = false;
    showToast(STRINGS[lang].game.toastMany(changed.length), () => { for (const c of changed) restore(c.id, c.prev); });
  }, [addGameSync, restore, showToast, lang]);
  const game = useGameBridge(prefs.game, onGameCatches, onGameSync);
  // right after switching it on: say whether it worked
  useEffect(() => {
    if (!gameJustOn.current || game.status === 'off' || game.status === 'connecting') return;
    gameJustOn.current = false;
    if (game.status === 'connected') showToast(t.game.toastOn);
    else if (game.status === 'down') showToast(t.game.toastDown);
  }, [game.status, showToast, t]);
  const toggleGame = () => {
    gameJustOn.current = !prefs.game;
    setPrefs({ game: !prefs.game });
  };
  // what I hold in the game and what it pays today (Trh strip, cards, detail, the window over the game)
  const overlay = useOverlay(prefs.game, t.game.inv.overlayTitle);
  const invTradePct = prefs.trade.on ? prefs.trade.pct : null;
  const { show: showOverlay, close: closeOverlay, open: overlayOpen, supported: overlaySupported } = overlay;
  // today's prices: fetched while the Trh tab, a fish detail or something else showing the inventory needs them
  const market = useMarket(tab === 'market' || openId !== null || importOpen || overlay.win !== null);
  const inv = useMemo(() => inventoryView(game.status, game.inventory, game.last, FISH_BY_NET, invTradePct, {
    supported: overlaySupported, open: overlayOpen, show: () => void showOverlay(), close: closeOverlay,
  }, market.data), [market.data, game.status, game.inventory, game.last, invTradePct, overlaySupported, overlayOpen, showOverlay, closeOverlay]);
  const heldIds = useMemo(() => (inv.rows ? new Set(inv.held.keys()) : null), [inv]);

  // "Načíst ze hry": the log the player picked; shown first, written only on a click
  const { update: updateGame } = game;
  const inspectLog = (log: GameLog) => ({
    news: logNews(log, p.progress, LOG_IDS),
    held: log.inventory && inventorySummary(inventoryRows(log.inventory, FISH_BY_NET, invTradePct, market.data)),
    newer: isNewerInventory(log, game.inventory),
  });
  const applyLog = (log: GameLog) => {
    const { total } = logNews(log, p.progress, LOG_IDS);
    const { catches, sync: album } = logEntries(log, LOG_IDS);
    const changed = [...addGameCatches(catches), ...addGameSync(album)];
    updateGame(s => afterImport(s, log));
    setImportOpen(false);
    if (!changed.length) return showToast(t.game.imp.doneInventory);
    // a fish can be in both lists: going backwards ends at its state before the import
    showToast(t.game.toastMany(total), () => { for (const c of changed.toReversed()) restore(c.id, c.prev); });
  };
  const forgetInventory = () => {
    updateGame(s => ({ ...s, inventory: null }));
    changeMFilters({ inv: false });
    showToast(t.game.inv.forgotten);
  };

  const { set: setTimer } = timers;
  const changeTimer = useCallback((id: TimerId, at: number | null, text: (name: string) => string) => {
    const prev = setTimer(id, at);
    showToast(text(STRINGS[lang].timers[id].name), () => setTimer(id, prev));
  }, [setTimer, showToast, lang]);

  const sum = totals(p.progress, FISH_IDS);
  useEffect(() => { sumRef.current = sum; });
  const visible = useMemo(() => sortFish(applyFilters(fish, filters, p.progress, INDEX, breederFish), sort, lang), [fish, filters, p.progress, sort, lang, breederFish]);
  // best bait on the cards: in the picked area / spot / zone, otherwise wherever the chance is highest. Only fish that bite
  // for me count; the key keeps the odds (and the cards) as they are while no lock changes
  const lockedList = useMemo(() => lockedFish(FISH, p.progress).join(), [p.progress]);
  const odds = useMemo(() => baitOdds(FISH, AREAS, new Set(lockedList.split(','))), [lockedList]);
  const best = useMemo(
    () => new Map([...odds].map(([id, o]) => [id, bestBait(o, { area: filters.area, spot: filters.spot, zone: filters.zone })])),
    [odds, filters.area, filters.spot, filters.zone]);
  const bestInYard = useMemo(() => new Map([...odds].map(([id, o]) => [id, bestBait(o, { area: 'backyard', spot: '', zone: null })])), [odds]);
  // counts next to filter options follow the other active filters
  const facets = useMemo(() => countFacets(fish, filters, p.progress, INDEX, breederFish), [fish, filters, p.progress, breederFish]);
  // the overview is the whole journal, no filters
  const overall = useMemo(() => countFacets(FISH, EMPTY_FILTERS, p.progress, INDEX), [p.progress]);

  const fVisible = useMemo(
    () => sortFurniture(applyFurnitureFilters(FURNITURE, ffilters, p.progress, FINDEX), fsort), [ffilters, p.progress, fsort]);
  const fFacets = useMemo(() => furnitureFacets(FURNITURE, ffilters, p.progress, FINDEX), [ffilters, p.progress]);
  // section headers and the masthead show whole collections, not the filtered view
  const fOverall = useMemo(() => furnitureFacets(FURNITURE, EMPTY_FURNITURE_FILTERS, p.progress, FINDEX), [p.progress]);
  const setsDone = COLLECTIONS.filter(c => {
    const s = c.kind === 'set' && fOverall.collections.get(c.id);
    return s && s.owned === s.total;
  }).length;

  const onImport = (how: 'merge' | 'replace', preview: ImportPreview) => {
    if (how === 'merge') p.importMerge(preview.progress);
    else p.importReplace(preview.progress);
    setPrefs({ hintAckAt: sum.caught });
    showToast(how === 'merge' ? t.merged(preview.count) : t.replaced(preview.count));
  };

  const onQuickExport = () => {
    const file = downloadProgress(p.progress);
    setPrefs({ hintAckAt: sum.caught });
    showToast(t.exported(file));
  };

  /** '' = all, an area id, or '<area>:<Spot>' (sets the area too). `toggle`: the picked zone again = back to its whole area. */
  const selectArea = (value: string, toggle = false) => {
    setFilters(f => ({ ...f, ...locationPatch(value, f, toggle) }));
    setView('grid');
    if (view !== 'grid') window.scrollTo({ top: 0 });
  };
  const toggleArea = (value: string) => selectArea(value, true);

  const switchTab = (next: Tab) => {
    // the tab itself leads back to the list of players
    setVs(null);
    if (next === tab) return;
    setTab(next);
    setView('grid');
    setSheetOpen(false);
    window.scrollTo({ top: 0 });
  };
  const selectCollection = (id: string) => {
    changeFFilters({ collection: id });
    window.scrollTo({ top: 0 });
  };
  /** Guides › Sety z továrny: the set in the Furniture tab. */
  const openSet = (id: string) => {
    setFFilters({ ...EMPTY_FURNITURE_FILTERS, collection: id });
    setTab('furniture');
    window.scrollTo({ top: 0 });
  };
  const gTotals = useMemo(() => guidesTotals(FISH, FURNITURE, p.progress), [p.progress]);

  const compareWith = (no: number | null) => {
    setVs(no);
    setVsWhat(null);
    setVsArea('');
    window.scrollTo({ top: 0 });
  };
  /** Both sides counted with the journal's own rules (areas, spots); my side is the local progress. */
  const compare = (bred: readonly string[], catches: Catches | null, what: What, place: string) => {
    const theirs = journalOf(bred.filter(id => BACKYARD_IDS.has(id)), catches);
    const base = what === 'bred' ? BACKYARD_FISH : FISH;
    const pool = place && what !== 'bred' ? applyFilters(base, { ...EMPTY_FILTERS, ...locationPatch(place) }, p.progress, INDEX) : base;
    const rarestFirst = sortFish(pool, 'rarity', lang).reverse();
    const theirFacets = countFacets(FISH, EMPTY_FILTERS, theirs, INDEX);
    return {
      split: split(rarestFirst, p.progress, theirs, what),
      all: split(base, p.progress, theirs, what),
      areas: what === 'bred' ? [] : areaScores(AREAS, overall, theirFacets, what),
    };
  };

  const notice = !p.persistent ? 'off' : p.status.blocked ? 'blocked' : p.status.recovered ? 'recovered' : null;
  const hint = p.persistent && !p.status.blocked && !sync.on && shouldShowHint(sum.caught, prefs);
  const openFish = openId ? fishById.get(openId) ?? null : null;
  // "Jen v plusu" compares with the trading price, so it needs the switch on
  const mTradePct = prefs.trade.on ? prefs.trade.pct : null;
  // the minute (ticking only while "Jen co teď bere" is on) and the UTC day: tiles count only fish in season
  const mNow = useNow(tab === 'market' && mFilters.now);
  const mDay = mmdd(mNow);
  const mRows = useMemo(() => (tab === 'market' ? marketRows(FISH, market.data, mFilters, p.progress, lang, INDEX, mTradePct, mNow, heldIds) : []),
    [tab, market.data, mFilters, p.progress, lang, mTradePct, mNow, heldIds]);
  const mFacets = useMemo(() => (tab === 'market' ? marketFacets(FISH, market.data, mFilters, p.progress, INDEX, mTradePct, mNow, heldIds) : null),
    [tab, market.data, mFilters, p.progress, mTradePct, mNow, heldIds]);
  // "Kam dnes na ryby": today's prices, fish in season this UTC day, "Jen co můžu chytit" like the cards
  const mBest = useMemo(
    () => (tab === 'market' && market.data ? profits(FISH, AREAS, market.data, mDay, p.progress, mFilters.catchable) : null),
    [tab, market.data, p.progress, mFilters.catchable, mDay],
  );
  const openBackyard = !!openFish && BACKYARD_IDS.has(openFish.id) && breeders.enabled;
  useEffect(() => { if (openBackyard) ensureList(); }, [openBackyard, ensureList]);
  /** From the register or a fish detail: the journal grid with one player's backyard. */
  const showBreeder = (no: number) => {
    setFilters(f => ({ ...EMPTY_FILTERS, bred: f.bred, unlocked: f.unlocked, area: 'backyard', breeder: no }));
    setOpenId(null);
    setView('grid');
    setTab('fish');
    setSheetOpen(false);
    window.scrollTo({ top: 0 });
  };

  return (
    <I18nProvider lang={lang}>
      <MotionConfig reducedMotion="user">
        <a className={styles.skip} href="#ryby">{{ fish: t.skip, current: t.skipCurrent, market: t.skipMarket, furniture: t.skipFurniture, guides: t.skipGuides, timers: t.skipTimers, breeders: t.skipBreeders, online: t.skipOnline }[tab]}</a>
        <div className={styles.page} data-view={tab === 'fish' ? view : tab === 'furniture' || tab === 'market' || tab === 'guides' ? 'grid' : 'wide'}>
          <Masthead
            total={FISH.length} caught={sum.caught} glow={sum.caughtGlowing} dark={dark}
            onLang={l => setPrefs({ lang: l })}
            onTheme={() => setPrefs({ theme: dark ? 'light' : 'dark' })}
            onBackup={() => setBackupOpen(true)}
            tab={tab} onTab={switchTab} tabs={onlineAccess === 'ok' ? TABS : PUBLIC_TABS}
            furniture={{ owned: ownedCount(p.progress, FURNITURE_IDS), total: FURNITURE.length, setsDone, sets: SET_COUNT }}
            zone={prefs.zone} onZone={z => setPrefs({ zone: z })} zoneAt={openedAt}
            overview={tab === 'fish' && view === 'progress'} mobile={mobile}
            game={game.status} onGame={toggleGame} onGameImport={() => setImportOpen(true)}
            sync={sync.enabled ? sync.status : null} onSync={() => { if (sync.on) void syncNow(); else setSyncOpen(true); }}
            onOverview={() => {
              setView(v => (v === 'progress' ? 'grid' : 'progress'));
              setSheetOpen(false);
              window.scrollTo({ top: 0 });
            }}
          />
          {notice ? <StorageNotice kind={notice} onBackup={() => setBackupOpen(true)} />
            : game.status === 'down' && <BridgeNotice onUnlink={toggleGame} onImport={() => setImportOpen(true)} />}

          {/* phone: no column for the index; the filters above the cards pick the collection */}
          {tab === 'furniture' && !mobile && (
            <FurnitureIndex collections={COLLECTIONS} facets={fFacets} selected={ffilters.collection} onSelect={selectCollection} />
          )}
          {/* phone: the index would land under all 615 cards; the overview (tally) carries it there */}
          {tab === 'fish' && view === 'grid' && !mobile && (
            <AreaIndex areas={AREAS} facets={facets} area={filters.area} spot={filters.zone ? `${filters.area}:Zone ${filters.zone}` : filters.spot} onSelect={toggleArea} />
          )}
          {tab === 'guides' && !mobile && (
            <GuidesIndex totals={gTotals} selected={gFilters.sec} onSelect={sec => changeGFilters({ sec })} />
          )}
          {tab === 'market' && mFacets && !mobile && (
            <AreaIndex
              areas={AREAS} facets={mFacets} area={mFilters.place.split(':')[0]} spot={mFilters.place.includes(':') ? mFilters.place : ''}
              onSelect={place => changeMFilters({ place })} countOnly title={t.mkt.indexTitle} sticky foldZones
            />
          )}

          <main className={styles.log} id="ryby" tabIndex={-1}>
            <p id={CARD_HELP_ID} className="visually-hidden">{t.cardHelp}</p>
            <p id={ITEM_HELP_ID} className="visually-hidden">{t.itemHelp}</p>
            {tab === 'breeders' && vs !== null && breeders.enabled ? (
              <CompareView
                key={vs} no={vs} b={breeders} compare={compare} what={vsWhat} place={vsArea} areaName={areaName} mobile={mobile}
                onWhat={setVsWhat} onPlace={setVsArea} onBack={() => compareWith(null)} onOpen={setOpenId}
              />
            ) : tab === 'breeders' ? (
              <BreedersView onCompare={compareWith} total={FISH.length} syncPanel={syncPanel}
                b={breeders} backyard={backyardSorted} onToast={text => showToast(text)} mobile={mobile}
                renderFish={ids => (
                  <FishGrid
                    fish={sortFish(fish.filter(f => ids.includes(f.id)), sort, lang)} progress={p.progress} query="" best={bestInYard} areaName={areaName}
                    onToggle={onToggle} onOpen={setOpenId} onReset={() => {}}
                  />
                )}
              />
            ) : tab === 'online' && onlineAccess ? (
              <OnlineView
                token={breeders.token} access={onlineAccess} onRetryAccess={breeders.retryMe} range={oRange} onRange={setORange}
                zone={prefs.zone} zoneName={zoneName} mobile={mobile} dark={dark}
              />
            ) : tab === 'current' ? (
              <CurrentView
                fish={FISH} areas={CURRENT_AREAS} progress={p.progress} offset={offset} zoneName={zoneName}
                picked={curAreas} hideCaught={curHide} catchable={curOwn}
                onPicked={setCurAreas} onHideCaught={setCurHide} onCatchable={setCurOwn} onOpen={setOpenId}
              />
            ) : tab === 'market' ? (
              <MarketView
                rows={mRows} total={FISH.length} areas={AREAS} facets={mFacets!} market={market} best={mBest} filters={mFilters}
                trade={prefs.trade} bestOpen={prefs.bestOpen} mobile={mobile} areaName={areaName}
                inv={inv} invOpen={prefs.invOpen} onInvOpen={invOpen => setPrefs({ invOpen })} onImport={() => setImportOpen(true)} onForget={forgetInventory}
                onFilters={changeMFilters} onTrade={trade => setPrefs({ trade })} onBestOpen={bestOpen => setPrefs({ bestOpen })} onOpen={setOpenId}
              />
            ) : tab === 'guides' ? (
              <GuidesView
                fish={FISH} furniture={FURNITURE} rewards={FRUIT_REWARDS} progress={p.progress} filters={gFilters} totals={gTotals}
                mobile={mobile} onFilters={changeGFilters} onToggle={onToggle} onFossil={onFossil} onOpen={setOpenId} onOpenSet={openSet}
              />
            ) : tab === 'timers' ? (
              <TimersView
                timers={timers.state}
                onCollect={id => changeTimer(id, Date.now(), t.toastTimerStarted)}
                onEdit={(id, at) => changeTimer(id, at, t.toastTimerEdited)}
                onClear={id => changeTimer(id, null, t.toastTimerCleared)}
              />
            ) : tab === 'furniture' ? (
              <>
                <h2 className="visually-hidden">{t.filters}</h2>
                <FurnitureFilters
                  filters={ffilters} facets={fFacets} collections={COLLECTIONS} shown={fVisible.length} total={FURNITURE.length}
                  mobile={mobile} sheetOpen={sheetOpen} onSheet={setSheetOpen} onChange={changeFFilters}
                  sort={fsort} onSort={setFSort} priceBounds={PRICE_BOUNDS}
                />
                <FurnitureView
                  collections={COLLECTIONS} items={fVisible} all={FURNITURE} totals={fOverall.collections} progress={p.progress}
                  query={ffilters.q} onToggle={onToggleItem} onReset={() => setFFilters(EMPTY_FURNITURE_FILTERS)}
                />
                <p className={styles.source}>{t.fSource}</p>
              </>
            ) : view === 'progress' ? (
              <Overview
                areas={AREAS} facets={overall} onArea={value => selectArea(value)} onBack={() => setView('grid')}
              />
            ) : (
              <>
                <h2 className="visually-hidden">{t.filters}</h2>
                <Filters
                  filters={filters} facets={facets} areas={AREAS} shown={visible.length} total={FISH.length}
                  sort={sort} onSort={setSort} breeders={breederOptions}
                  mobile={mobile} sheetOpen={sheetOpen} onSheet={setSheetOpen} onChange={changeFilters}
                />
                {hint && (
                  <BackupHint
                    onExport={() => setBackupOpen(true)}
                    onLater={() => setPrefs({ hintAckAt: sum.caught })}
                    onDismiss={() => setPrefs({ hintDismissed: true })}
                  />
                )}
                {isZonedArea(filters.area) && (
                  <ZoneMap
                    key={filters.area} area={filters.area} facets={facets} zone={filters.zone} only={filters.zoneOnly}
                    onToggle={toggleArea} onAll={() => selectArea(filters.area)} onOnly={zoneOnly => changeFilters({ zoneOnly })}
                  />
                )}
                <FishGrid
                  fish={visible} progress={p.progress} query={filters.q} best={best} areaName={areaName}
                  onToggle={onToggle} onOpen={setOpenId} onReset={() => setFilters(EMPTY_FILTERS)}
                />
              </>
            )}
          </main>
          <Footer />
        </div>
        <ExportButton onExport={onQuickExport} />

        <FishDetail
          fish={openFish} state={openId ? p.state(openId) : { caught: false, caughtGlowing: false }}
          areaName={areaName} zoneName={zoneName} onToggle={onToggle} onClose={() => setOpenId(null)}
          odds={openId ? odds.get(openId) ?? null : null}
          breeders={openBackyard ? {
            list: breederEntries ? breederEntries.filter(e => e.fish.includes(openFish!.id)).sort((a, b) => b.fish.length - a.fish.length || a.no - b.no) : null,
            onPick: showBreeder,
          } : undefined}
          market={openFish ? { today: todayOf(openFish, market.data), tradePct: prefs.trade.on ? prefs.trade.pct : null } : undefined}
          held={openFish ? inv.held.get(openFish.id) ?? null : null}
        />
        {overlay.win && <GameOverlay win={overlay.win} inv={inv} />}
        <BackupDialog
          open={backupOpen} progress={p.progress} synced={sync.on} onClose={() => setBackupOpen(false)}
          onExported={() => setPrefs({ hintAckAt: sum.caught })} onImport={onImport}
        />
        <Modal open={importOpen} onClose={() => setImportOpen(false)} title={t.game.imp.title} size="small">
          <GameImport inspect={inspectLog} nameOf={id => fishName(FISH_BY_ID.get(id)!, lang)} onApply={applyLog} />
        </Modal>
        <Modal open={syncOpen} onClose={() => setSyncOpen(false)} title={t.sync.title} size="small">{syncPanel}</Modal>
        <Toast toast={toast} onDone={clearToast} />
      </MotionConfig>
    </I18nProvider>
  );
}
