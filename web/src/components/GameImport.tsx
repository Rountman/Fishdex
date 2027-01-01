import { useRef, useState } from 'react';
import { BRIDGE_OS } from '../game/bridge';
import { readLogFiles, type GameLog, type LogError, type LogNews } from '../game/log';
import { stamp } from '../game/view';
import { useI18n } from '../i18n/context';
import { fmtNum } from '../i18n/format';
import type { InvSummary } from '../market/inventory';
import { UploadIcon } from './icons';
import styles from './GameImport.module.css';

/** What the log would change, worked out by the app before anything is written. */
export type LogPreview = {
  news: LogNews;
  /** The fish held according to this log at the best prices we know; null = the log does not list the inventory. */
  held: InvSummary | null;
  /** false = an inventory newer than this log is already here and stays. */
  newer: boolean;
};

type Props = {
  inspect: (log: GameLog) => LogPreview;
  nameOf: (id: string) => string;
  onApply: (log: GameLog) => void;
};

type Step = { kind: 'start' } | { kind: 'reading' } | { kind: 'error'; reason: LogError } | { kind: 'preview'; log: GameLog };

/** The Windows file dialog understands this in its "file name" field. */
const WIN_FOLDER = '%APPDATA%\\net.fishao.game\\Local Store';
const MAC_FOLDER = '~/Library/Application Support/net.fishao.game/Local Store';

/** "Načíst ze hry": the player picks packets.log, sees what is new and only then it goes into the journal. */
export function GameImport({ inspect, nameOf, onApply }: Props) {
  const { lang, t } = useI18n();
  const v = t.game.imp;
  const [step, setStep] = useState<Step>({ kind: 'start' });
  const [over, setOver] = useState(false);
  const [copied, setCopied] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const folder = BRIDGE_OS === 'mac' ? MAC_FOLDER : WIN_FOLDER;

  const read = async (files: FileList | null | undefined) => {
    if (!files?.length) return;
    const list = [...files];
    setStep({ kind: 'reading' });
    const res = await readLogFiles(list);
    setStep(res.ok ? { kind: 'preview', log: res.log } : { kind: 'error', reason: res.reason });
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(folder);
      setCopied(true);
    } catch { /* the path is on screen and can be selected */ }
  };

  const input = (
    <input ref={file} type="file" accept=".log,.txt" multiple hidden data-testid="game-log"
      onChange={e => { void read(e.target.files); e.target.value = ''; }} />
  );

  if (step.kind === 'preview') {
    const { news, held, newer } = inspect(step.log);
    const groups = (['caught', 'glowing', 'bred', 'unlocked'] as const).filter(k => news[k].length);
    const takesInventory = held !== null && newer;
    return (
      <div className={styles.part}>
        <p className={styles.soft}>{v.period(stamp(step.log.from, lang), stamp(step.log.to, lang))}</p>
        <section>
          <h3>{v.journal}</h3>
          {news.total === 0 ? <p>{v.nothingNew}</p> : <>
            <p className={styles.count}>{v.entries(news.total)}</p>
            {groups.map(k => (
              <details key={k} className={styles.group}>
                <summary>{v.groups[k](news[k].length)}</summary>
                <p>{news[k].map(nameOf).sort((a, b) => a.localeCompare(b, lang)).join(', ')}</p>
              </details>
            ))}
            <p className={styles.soft}>{v.onlyAdds}</p>
          </>}
        </section>
        <section>
          <h3>{t.game.inv.title}</h3>
          <p>
            {held === null ? v.noInventory
              : !newer ? v.olderInventory
              : <><strong>{t.game.inv.fish(held.count)}</strong> · {v.worth(`${fmtNum(held.total, lang)} FB`)}</>}
          </p>
        </section>
        <div className={styles.actions}>
          {(news.total > 0 || takesInventory) && (
            <button type="button" className="btn" onClick={() => onApply(step.log)}>{news.total > 0 ? v.apply : v.applyInventory}</button>
          )}
          <button type="button" className="link" onClick={() => file.current?.click()}>{v.otherFile}</button>
          {input}
        </div>
      </div>
    );
  }

  return (
    <div className={styles.part}>
      <p>{v.lead}</p>
      <ol className={styles.steps}>
        <li>{v.close}</li>
        <li>
          {BRIDGE_OS === 'mac' ? v.pathMac : v.path}
          <span className={styles.path}>
            <code>{folder}</code>
            <button type="button" className="link" onClick={() => void copy()}>{copied ? v.copied : v.copy}</button>
          </span>
        </li>
        <li>{v.choose}</li>
      </ol>
      {step.kind === 'error' && <p className={styles.error} role="alert"><strong>{v.errors[step.reason]}</strong></p>}
      <button
        type="button" className={styles.pick} data-over={over || undefined} disabled={step.kind === 'reading'}
        onClick={() => file.current?.click()}
        onDragOver={e => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
        onDrop={e => { e.preventDefault(); setOver(false); void read(e.dataTransfer.files); }}
      >
        <UploadIcon />
        <span aria-live="polite"><strong>{step.kind === 'reading' ? v.reading : v.pick}</strong><span>{v.pickHint}</span></span>
      </button>
      {input}
      <p className={styles.soft}>{v.blocked}</p>
      <p className={styles.soft}>{v.privacy}</p>
      <p className={styles.soft}>{v.operator}</p>
    </div>
  );
}
