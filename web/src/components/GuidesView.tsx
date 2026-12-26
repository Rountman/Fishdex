import { useMemo } from 'react';
import { AREAS, COLLECTIONS, fishImage, fruitImage, furnitureImage } from '../data';
import { FOSSIL_PIECES, type Fish, type FossilPiece, type FruitReward, type FurnitureItem } from '../data/types';
import {
  FOSSIL_STATES, fossilCounts, fossilFish, fossilState, fruitCounts, fruitFish, fruitRows, piecesFound, PIECES_PER_FISH,
  SECTIONS, setFish, byRarity, type GuidesFilters, type GuidesTotals,
} from '../guides/guides';
import { biggest, estimate, MINUTES, MORAY_LUCK_STEP, MORAY_SPECIES, MORAY_STEPS, PLAN, potionsOf, tournamentFish, TOURNAMENTS, type Tournament } from '../guides/tournaments';
import { useI18n } from '../i18n/context';
import { FRUITS, type Bait, type Fruit } from '../i18n/dictionaries';
import { baitLabel, fishName, fmtNum, fruitLabel, itemName } from '../i18n/format';
import type { Progress, ProgressField } from '../progress/schema';
import { BaitIcon } from './BaitIcon';
import { UnlockIcon } from './icons';
import { Stars } from './Stars';
import styles from './GuidesView.module.css';

type Props = {
  fish: readonly Fish[];
  furniture: readonly FurnitureItem[];
  rewards: readonly FruitReward[];
  progress: Progress;
  filters: GuidesFilters;
  totals: GuidesTotals;
  mobile: boolean;
  onFilters: (patch: Partial<GuidesFilters>) => void;
  onToggle: (id: string, field: ProgressField) => void;
  onFossil: (id: string, piece: FossilPiece) => void;
  onOpen: (id: string) => void;
  onOpenSet: (set: string) => void;
};

const FRUIT_LIST = Object.keys(FRUITS) as Fruit[];
const setLabel = (id: string, lang: 'cs' | 'en') => {
  const c = COLLECTIONS.find(x => x.id === id);
  return c ? itemName(c, lang) : id;
};

function FruitName({ f }: { f: Fruit }) {
  const { lang } = useI18n();
  const l = fruitLabel(f, lang);
  return (
    <span className={styles.fruit}>
      <img src={fruitImage(f)} alt="" width={24} height={24} loading="lazy" />
      <span className={l.untranslated ? 'untranslated' : undefined}>{l.text}</span>
    </span>
  );
}

function Combo({ fruits }: { fruits: readonly Fruit[] }) {
  const { lang, t } = useI18n();
  return (
    <ol className={styles.combo} aria-label={t.gd.comboAria(fruits.map(f => fruitLabel(f, lang).text))}>
      {fruits.map((f, i) => (
        <li key={i} aria-hidden="true">{i > 0 && <span className={styles.plus}>+</span>}<FruitName f={f} /></li>
      ))}
    </ol>
  );
}

/** Done / total with a thin bar, as on the slips of the other tabs. */
function Tally({ done, total, label }: { done: number; total: number; label: string }) {
  return (
    <span className={styles.tallyPart}>
      <span><b>{done}</b><span className="of">/{total}</span></span> {label}
      <span className={`bar ${styles.tallyBar}`} aria-hidden="true"><span style={{ width: `${total ? done / total * 100 : 0}%` }} /></span>
    </span>
  );
}

function Slip({ kicker, title, note, children }: { kicker: string; title: string; note: string; children: React.ReactNode }) {
  return (
    <div className={styles.slip}>
      <p className={styles.k}>{kicker}</p>
      <h2 className={styles.title}>{title}</h2>
      <p className={`note ${styles.note}`}>{note}</p>
      <p className={styles.tally}>{children}</p>
    </div>
  );
}

function Fruits({ fish, rewards, progress, filters, onFilters, onToggle, onOpen }: Props) {
  const { lang, t } = useI18n();
  const g = t.gd;
  const all = useMemo(() => fruitFish(fish), [fish]);
  const rows = useMemo(() => fruitRows(all, rewards, filters, progress, lang), [all, rewards, filters, progress, lang]);
  const counts = useMemo(() => fruitCounts(all, filters, progress), [all, filters, progress]);
  const unlocked = new Set(all.filter(r => progress.fish[r.fish.id]?.unlocked).map(r => r.fish.id)).size;
  const total = new Set(all.map(r => r.fish.id)).size;
  return (
    <>
      <Slip kicker={g.fruitsKicker} title={g.fruitsTitle} note={g.fruitsNote}><Tally done={unlocked} total={total} label={g.fishUnlocked} /></Slip>
      <div className={styles.controls}>
        <div className={styles.fruitPick} role="group" aria-label={g.containsAria}>
          <span className={styles.lbl} aria-hidden="true">{g.contains}</span>
          <button type="button" className="chip" aria-pressed={!filters.fruit} onClick={() => onFilters({ fruit: '' })}>{g.all}</button>
          {FRUIT_LIST.map(f => (
            <button key={f} type="button" className={`chip ${styles.fruitChip}`} aria-pressed={filters.fruit === f}
              data-empty={!counts.get(f)} onClick={() => onFilters({ fruit: filters.fruit === f ? '' : f })}>
              <FruitName f={f} /><span className={styles.chipCount}>{counts.get(f) ?? 0}</span>
            </button>
          ))}
        </div>
        <button type="button" className="toggle" aria-pressed={filters.hide} onClick={() => onFilters({ hide: !filters.hide })}>
          <span className="box" aria-hidden="true" />{g.hideUnlocked}
        </button>
      </div>

      <section aria-labelledby="g-fruit-fish">
        <h3 className={styles.group} id="g-fruit-fish">{g.groupFish} <small>{rows.fish.length}</small></h3>
        {rows.fish.length ? (
          <ul className={styles.rows}>
            {rows.fish.map(({ fish: f, fruits }) => {
              const s = progress.fish[f.id];
              const name = fishName(f, lang);
              return (
                <li key={`${f.id}:${fruits.join()}`} className={styles.row} data-caught={!!s?.caught}>
                  <Combo fruits={fruits} />
                  <span className={styles.arrow} aria-hidden="true">→</span>
                  <button type="button" className={styles.res} onClick={() => onOpen(f.id)}>
                    <span className={styles.thumb}><img src={fishImage(f.id)} alt="" loading="lazy" /></span>
                    <span className={styles.rtext}>
                      <span className={styles.rname}>{name}<span className="visually-hidden">, {t.openFor(name)}</span></span>
                      <Stars r={f.rarity} />
                    </span>
                    {s?.caught && <span className={`stamp ${styles.stamp}`} aria-hidden="true">{t.stamp}</span>}
                  </button>
                  <button type="button" className="icon-btn icon-btn--unlocked" aria-pressed={!!s?.unlocked}
                    aria-label={t.unlockedAria(name, 'palm-island')} onClick={() => onToggle(f.id, 'unlocked')}><UnlockIcon /></button>
                </li>
              );
            })}
          </ul>
        ) : <p className={styles.empty}>{filters.hide ? g.emptyFruitHidden : g.emptyFruit}</p>}
      </section>

      <section aria-labelledby="g-fruit-other">
        <h3 className={styles.group} id="g-fruit-other">{g.groupOther} <small>{rows.other.length}</small></h3>
        {rows.other.length ? (
          <ul className={styles.rows}>
            {rows.other.map(r => (
              <li key={r.fruits.join()} className={`${styles.row} ${styles.other}`}>
                <Combo fruits={r.fruits} />
                <span className={styles.arrow} aria-hidden="true">→</span>
                <span className={styles.res}>
                  <span className={styles.rtext}><span className={styles.kind}>{g.reward[r.kind]}</span><span className={styles.rname}>{g.rewardText(r)}</span></span>
                </span>
              </li>
            ))}
          </ul>
        ) : <p className={styles.empty}>{g.emptyOther}</p>}
      </section>
      <p className={styles.src}>{g.fruitsSource}</p>
    </>
  );
}

function Fossils({ fish, progress, filters, onFilters, onFossil, onOpen }: Props) {
  const { lang, t } = useI18n();
  const g = t.gd;
  const all = useMemo(() => fossilFish(fish), [fish]);
  const counts = fossilCounts(all, progress);
  const found = piecesFound(all, progress);
  const list = useMemo(
    () => all.filter(f => filters.fossil === 'all' || fossilState(f, progress) === filters.fossil).sort(byRarity(lang)),
    [all, filters.fossil, progress, lang],
  );
  return (
    <>
      <Slip kicker={g.fossilsKicker} title={g.fossilsTitle} note={g.fossilsNote(all.length)}>
        <Tally done={counts.done} total={all.length} label={g.fishUnlocked} />
        <Tally done={found} total={all.length * PIECES_PER_FISH} label={g.piecesLabel} />
      </Slip>
      <div className={styles.controls}>
        <div className={`${styles.seg} ${styles.segState}`} role="group" aria-label={g.fossilStateAria}>
          {FOSSIL_STATES.map(k => (
            <button key={k} type="button" aria-pressed={filters.fossil === k} onClick={() => onFilters({ fossil: k })}>
              {g.fossilStates[k]} <small>{counts[k]}</small>
            </button>
          ))}
        </div>
      </div>
      {list.length ? (
        <ul className={styles.grid}>
          {list.map(f => {
            const s = progress.fish[f.id];
            const have = new Set(s?.fossils ?? []);
            const done = have.size === PIECES_PER_FISH;
            const name = fishName(f, lang);
            return (
              <li key={f.id} className={styles.card} data-done={done}>
                <button type="button" className={styles.art} onClick={() => onOpen(f.id)} aria-label={t.openFor(name)}>
                  <img src={fishImage(f.id)} alt="" loading="lazy" />
                  {done && <span className={`stamp ${styles.cardStamp}`} aria-hidden="true">{g.stampUnlocked}</span>}
                </button>
                <h3 className={styles.name}>{name}</h3>
                <p className={styles.meta}>
                  <Stars r={f.rarity} />
                  <span>{done ? (s?.caught ? g.fossilCaught : g.fossilNotCaught) : `${have.size}/${PIECES_PER_FISH}`}</span>
                </p>
                <div className={styles.pieces} role="group" aria-label={g.piecesAria(name)}>
                  {FOSSIL_PIECES.map(p => (
                    <button key={p} type="button" aria-pressed={have.has(p)} aria-label={g.pieceAria(p)} onClick={() => onFossil(f.id, p)}>{p}</button>
                  ))}
                </div>
              </li>
            );
          })}
        </ul>
      ) : <p className={styles.empty}>{g.emptyFossil[filters.fossil]}</p>}
      <p className={styles.src}>{g.fossilsSource}</p>
    </>
  );
}

function Sets({ fish, furniture, progress, onOpen, onOpenSet }: Props) {
  const { lang, t } = useI18n();
  const g = t.gd;
  const rows = useMemo(() => setFish(fish, furniture, progress, lang), [fish, furniture, progress, lang]);
  return (
    <>
      <Slip kicker={g.setsKicker} title={g.setsTitle} note={g.setsNote(rows.length)}>
        <Tally done={rows.filter(r => r.done).length} total={rows.length} label={g.setsDoneLabel} />
      </Slip>
      <ul className={styles.sets}>
        {rows.map(r => {
          const s = progress.fish[r.fish.id];
          const name = fishName(r.fish, lang);
          return (
            <li key={r.fish.id} className={styles.setRow} data-done={r.done}>
              <div className={styles.setInfo}>
                <h3 className={styles.setName}>{setLabel(r.set, lang)}</h3>
                <p className={styles.setCount}>
                  <span><b>{r.owned}</b><span className="of">/{r.items.length}</span> {g.items(r.items.length)}</span>
                  {r.done ? <span className={styles.okay}>{g.setDone}</span> : <span className={styles.miss}>{g.setMissing(r.items.length - r.owned)}</span>}
                </p>
                <span className={`bar ${styles.setBar}`} aria-hidden="true"><span style={{ width: `${r.owned / r.items.length * 100}%` }} /></span>
                <ul className={styles.items}>
                  {r.items.map(i => {
                    const own = !!progress.furniture[i.id]?.owned;
                    const n = itemName(i, lang);
                    return (
                      <li key={i.id} data-own={own} title={own ? n : g.itemMissing(n)}>
                        <img src={furnitureImage(i.id)} alt={own ? n : g.itemMissing(n)} loading="lazy" />
                      </li>
                    );
                  })}
                </ul>
                <button type="button" className="link" onClick={() => onOpenSet(r.set)}>{g.openSet}</button>
              </div>
              <span className={styles.arrow} aria-hidden="true">→</span>
              <button type="button" className={styles.setFish} data-locked={!r.done} onClick={() => onOpen(r.fish.id)}>
                <span className={styles.art}>
                  <img src={fishImage(r.fish.id)} alt="" loading="lazy" />
                  {s?.caught && <span className={`stamp ${styles.cardStamp}`} aria-hidden="true">{t.stamp}</span>}
                </span>
                <span className={styles.name}>{name}<span className="visually-hidden">, {t.openFor(name)}</span></span>
                <span className={styles.meta}><Stars r={r.fish.rarity} /><span>{r.done ? g.bites : g.locked}</span></span>
              </button>
            </li>
          );
        })}
      </ul>
      <p className={styles.src}>{g.setsSource}</p>
    </>
  );
}

function BaitName({ bait }: { bait: Bait }) {
  const { lang } = useI18n();
  const l = baitLabel(bait, lang);
  return <span className={styles.bait}><BaitIcon bait={bait} /><span className={l.untranslated ? 'untranslated' : undefined}>{l.text}</span></span>;
}

/** What the plan brings, then the same with other potions: [plan, ...others]. */
function useEstimate(fish: readonly Fish[]) {
  const { lang, t } = useI18n();
  return useMemo(() => {
    const round = (n: number) => fmtNum(Math.round(n / 50) * 50, lang);
    const min = (n: number) => n.toLocaleString(lang, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
    return (id: Tournament): string[] => {
      const e = t.gd.cup.est;
      const area = AREAS.find(a => a.id === id)!;
      const [bait] = PLAN[id].baits;
      if (id === 'moray-tournament') return [e.species(MORAY_SPECIES.luck, tournamentFish(fish).filter(f => f.areas.includes(id)).length), e.noLuck(String(MORAY_SPECIES.plain))];
      if (id === 'race-magic-15-tournament') {
        return [e.race(min(estimate(fish, area, bait, [], 'fast'))), e.withLuck(min(estimate(fish, area, bait, ['luck1'], 'fast'))), e.noWatch(min(estimate(fish, area, bait, [], 'plain')))];
      }
      const unit = id === 'lake-run-tournament' ? e.cm : e.exp;
      return [unit(round(estimate(fish, area, bait, PLAN[id].luck, 'fast'))), e.noLuck(round(estimate(fish, area, bait, [], 'fast')))];
    };
  }, [fish, lang, t]);
}

function Tournaments({ fish, progress, onOpen }: Props) {
  const { lang, t } = useI18n();
  const g = t.gd.cup;
  const all = useMemo(() => tournamentFish(fish), [fish]);
  const est = useEstimate(fish);
  const caught = (f: Fish) => !!progress.fish[f.id]?.caught;
  return (
    <>
      <Slip kicker={g.kicker} title={g.title} note={g.note}><Tally done={all.filter(caught).length} total={all.length} label={g.fishCaught} /></Slip>
      {/* explicit roles: on mobile the rows become blocks, which would drop the table semantics */}
      <table className={styles.cup} role="table" aria-label={g.title}>
        <thead role="rowgroup">
          <tr role="row">{g.cols.map(c => <th key={c} scope="col" role="columnheader">{c}</th>)}</tr>
        </thead>
        <tbody role="rowgroup">
          {TOURNAMENTS.map(id => {
            const [best, ...others] = est(id);
            const { holds, over } = biggest(fish, AREAS.find(a => a.id === id)!);
            const { luck, optional, strength } = PLAN[id];
            const mine = all.filter(f => f.areas.includes(id));
            return (
              <tr key={id} role="row">
                <th scope="row" role="rowheader">
                  <span className={styles.cupName}>{g.names[id]}</span>
                  <span className={styles.cupGoal}>{g.goal[id]}</span>
                  <span className={styles.cupSub}>{g.caughtOf(mine.filter(caught).length, mine.length)}</span>
                </th>
                <td role="cell" data-label={g.cols[1]} className={styles.cupTime}>{(id === 'race-magic-15-tournament' ? g.minutesMax : g.minutes)(MINUTES[id])}</td>
                <td role="cell" data-label={g.cols[2]}>
                  <span className={styles.baits}>{PLAN[id].baits.map(b => <BaitName key={b} bait={b} />)}</span>
                  <span className={styles.cupSub}>{g.baitNote[id]}</span>
                </td>
                <td role="cell" data-label={g.cols[3]}>
                  <ul className={styles.potions}>
                    {potionsOf(id).map(p => <li key={p.potion}>{p.count}× {g.potions[p.potion]}</li>)}
                    {optional && <li className={styles.cupSub}>{g.optional(g.potions[optional])}</li>}
                  </ul>
                  {luck.length > 1 && <span className={styles.cupSub}>{g.luckTwice}</span>}
                </td>
                <td role="cell" data-label={g.cols[4]}>
                  <span className={styles.cupStrength}>{g.strength(fmtNum(strength, lang))}</span>
                  <span className={styles.cupSub}>
                    {g.holds(fishName(holds, lang), fmtNum(holds.size!.max, lang))}
                    {over && <> {g.over(fishName(over.fish, lang), fmtNum(over.fish.size!.max, lang), over.baits.map(b => baitLabel(b, lang).text))}</>}
                  </span>
                </td>
                <td role="cell" data-label={g.cols[5]}><span className={styles.cupEst}>{best}</span>{others.map(o => <span key={o} className={styles.cupSub}>{o}</span>)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>

      <section aria-labelledby="g-moray">
        <h3 className={styles.group} id="g-moray">{g.morayTitle}</h3>
        <ol className={styles.steps}>
          {MORAY_STEPS.map((s, i) => (
            <li key={i}>
              <span className={styles.stepNo} aria-hidden="true">{i + 1}</span>
              <span className={styles.stepZone}>{t.zoneName(s.zone)} <small>{g.zones[s.zone]}</small></span>
              <BaitName bait={s.bait} />
              <span className={styles.stepFish}>
                {s.fish.map(id => {
                  const f = fish.find(x => x.id === id)!;
                  return <button key={id} type="button" className="link" onClick={() => onOpen(id)}>{fishName(f, lang)}</button>;
                })}
                <span className={styles.cupSub}>
                  {i === MORAY_LUCK_STEP && <><b>{g.stepLuck}</b> </>}
                  {s.max ? g.stepMax(s.max) : i === MORAY_STEPS.length - 1 ? g.stepLast : g.stepAll}
                </span>
              </span>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="g-cup-notes">
        <h3 className={styles.group} id="g-cup-notes">{g.notesTitle}</h3>
        <ul className={styles.notes}>{g.notes.map(n => <li key={n}>{n}</li>)}</ul>
      </section>
      <section aria-labelledby="g-cup-from">
        <h3 className={styles.group} id="g-cup-from">{g.fromTitle}</h3>
        <dl className={styles.from}>{g.from.map(([what, text]) => <div key={what}><dt>{what}</dt><dd>{text}</dd></div>)}</dl>
      </section>
    </>
  );
}

/** Záložka Guides: fruit combos, fossils (pieces A–E ticked here), the fish for a whole factory furniture set, tournaments. */
export function GuidesView(props: Props) {
  const { t } = useI18n();
  const { filters, totals, mobile, onFilters } = props;
  return (
    <div className={styles.view}>
      {mobile && (
        <div className={`${styles.seg} ${styles.segSections}`} role="group" aria-label={t.gd.sectionAria}>
          {SECTIONS.map(s => (
            <button key={s} type="button" aria-pressed={filters.sec === s} onClick={() => onFilters({ sec: s })}>
              {t.gd.sections[s]} <small>{totals[s].done}/{totals[s].total}</small>
            </button>
          ))}
        </div>
      )}
      {filters.sec === 'fruits' ? <Fruits {...props} /> : filters.sec === 'fossils' ? <Fossils {...props} /> : filters.sec === 'sets' ? <Sets {...props} /> : <Tournaments {...props} />}
    </div>
  );
}
