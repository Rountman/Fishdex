import { describe, expect, it } from 'vitest';
import { SCHEMA_VERSION, type Progress } from '../progress/schema';
import type { Catches, Entry, Me } from './api';
import { authAnswer, bredIds, breederCounts, catchesIn, LOGIN_TTL, planCatches, planSync, readAuthFragment, sortEntries } from './local';

const T0 = new Date('2026-11-19T10:00:00Z');
const BACKYARD = new Set(['ayu', 'discus', 'fire-eel']);
const doc = (fish: Progress['fish']): Progress => ({ version: SCHEMA_VERSION, updatedAt: T0.toISOString(), fish, furniture: {} });
const me = (fish: string[] | null, extra: Partial<Me> = {}): Me => ({
  id: '42', admin: false, banned: false, avatar: null,
  entry: fish && { no: 1, nick: 'Kapr', avatar: null, fish, updatedAt: 0, hidden: null }, ...extra,
});
const entry = (no: number, nick: string, fish: string[]): Entry => ({ no, nick, avatar: null, fish, updatedAt: no });

describe('bredIds', () => {
  it('takes backyard fish marked bred, sorted', () => {
    const p = doc({
      'fire-eel': { caught: true, caughtGlowing: false, bred: true },
      ayu: { caught: false, caughtGlowing: false, bred: true },
      discus: { caught: true, caughtGlowing: false },
      'gone-fish': { caught: false, caughtGlowing: false, bred: true }, // no longer a backyard fish
    });
    expect(bredIds(p, BACKYARD)).toEqual(['ayu', 'fire-eel']);
  });
});

describe('planSync', () => {
  it('does nothing until something is published', () => {
    expect(planSync(null, null, ['ayu'])).toEqual({ kind: 'off' });
    expect(planSync(me(null), null, ['ayu'])).toEqual({ kind: 'off' });
    expect(planSync(me(['ayu'], { banned: true }), null, [])).toEqual({ kind: 'off' });
  });

  it('is in sync when the lists match, whatever this browser remembers', () => {
    expect(planSync(me(['ayu']), null, ['ayu'])).toEqual({ kind: 'synced' });
  });

  it('sends local changes when the register still has what this browser sent', () => {
    expect(planSync(me(['ayu']), { owner: '42', sent: ['ayu'] }, ['ayu', 'discus'])).toEqual({ kind: 'send', fish: ['ayu', 'discus'] });
    expect(planSync(me(['ayu']), { owner: '42', sent: ['ayu'] }, [])).toEqual({ kind: 'send', fish: [] });
  });

  it('without the sync never overwrites what this browser did not send itself', () => {
    const conflict = { kind: 'conflict' };
    expect(planSync(me(['ayu']), null, [])).toEqual(conflict);                              // new device, empty journal
    expect(planSync(me(['ayu']), { owner: '42', sent: ['discus'] }, [])).toEqual(conflict); // edited on another device
    expect(planSync(me(['ayu']), { owner: '7', sent: ['ayu'] }, [])).toEqual(conflict);     // another Discord account
  });

  it('follows a synced journal, and waits while it is being synced', () => {
    expect(planSync(me(['ayu']), null, ['discus'], 'follow')).toEqual({ kind: 'send', fish: ['discus'] });
    expect(planSync(me(['ayu']), null, ['ayu'], 'hold')).toEqual({ kind: 'synced' });
    expect(planSync(me(['ayu']), { owner: '42', sent: ['ayu'] }, ['discus'], 'hold')).toEqual({ kind: 'wait' });
    expect(planSync(me(null), null, ['discus'], 'follow')).toEqual({ kind: 'off' }); // the sync alone publishes nothing
  });
});

describe('published catches', () => {
  const c = (caught: string[], glowing: string[] = []): Catches => ({ caught, glowing });
  const pub = (catches: Catches | null): Me => {
    const m = me(['ayu']);
    return { ...m, entry: { ...m.entry!, catches } };
  };

  it('takes caught and glowing fish the data knows, sorted', () => {
    const p = doc({
      discus: { caught: true, caughtGlowing: true }, ayu: { caught: true, caughtGlowing: false },
      'fire-eel': { caught: false, caughtGlowing: true, bred: true }, 'gone-fish': { caught: true, caughtGlowing: true },
    });
    expect(catchesIn(p, BACKYARD)).toEqual(c(['ayu', 'discus'], ['discus', 'fire-eel']));
  });

  it('never leave this browser unless the player publishes them', () => {
    expect(planCatches(null, null, c(['ayu']))).toEqual({ kind: 'off' });
    expect(planCatches(me(null), null, c(['ayu']))).toEqual({ kind: 'off' });
    expect(planCatches(pub(null), { owner: '42', catches: c([]) }, c(['ayu']))).toEqual({ kind: 'off' });
    expect(planCatches(me(['ayu']), { owner: '42', sent: ['ayu'] }, c(['ayu']))).toEqual({ kind: 'off' }); // older API
    expect(planCatches({ ...pub(c([])), banned: true }, null, c(['ayu']))).toEqual({ kind: 'off' });
  });

  it('are sent only over what this browser sent before, otherwise ask', () => {
    expect(planCatches(pub(c(['ayu'])), null, c(['ayu']))).toEqual({ kind: 'synced' });
    expect(planCatches(pub(c(['ayu'])), { owner: '42', catches: c(['ayu']) }, c(['ayu'], ['ayu']))).toEqual({ kind: 'send', catches: c(['ayu'], ['ayu']) });
    const conflict = { kind: 'conflict' };
    expect(planCatches(pub(c(['ayu'])), null, c([]))).toEqual(conflict);
    expect(planCatches(pub(c(['ayu'])), { owner: '42', sent: ['ayu'] }, c([]))).toEqual(conflict); // only the backyard was synced here
    expect(planCatches(pub(c(['ayu'])), { owner: '7', catches: c(['ayu']) }, c([]))).toEqual(conflict);
  });

  it('follow a synced journal, but only once published', () => {
    expect(planCatches(pub(c(['ayu'])), null, c([]), 'follow')).toEqual({ kind: 'send', catches: c([]) });
    expect(planCatches(pub(c(['ayu'])), null, c([]), 'hold')).toEqual({ kind: 'wait' });
    expect(planCatches(pub(null), null, c(['ayu']), 'follow')).toEqual({ kind: 'off' });
  });

  it('a synced catches list does not settle a backyard conflict', () => {
    expect(planSync(pub(c([])), { owner: '42', catches: c([]) }, []).kind).toBe('conflict');
  });
});

describe('readAuthFragment', () => {
  it('reads the session or the error left by the login redirect', () => {
    const token = 'A'.repeat(43);
    expect(readAuthFragment(`#session=${token}`)).toEqual({ session: token });
    expect(readAuthFragment('#auth_error=denied')).toEqual({ error: 'denied' });
    expect(readAuthFragment('#auth_error=whatever')).toEqual({ error: 'failed' });
    expect(readAuthFragment('#session=<script>')).toBeNull();
    expect(readAuthFragment('')).toBeNull();
  });
});

describe('authAnswer', () => {
  const token = 'A'.repeat(43);
  const NOW = 1_000_000_000;
  const url = (query: string, hash = `#session=${token}`) => new URL(`https://rountman.github.io/Fishdex/?tab=breeders${query}${hash}`);
  const pending = { nonce: 'n1', at: NOW - 1000 };

  it('takes the session that answers the login started here', () => {
    expect(authAnswer(url('&login=n1'), pending, NOW)).toEqual({ session: token });
  });
  it('refuses a session from a link somebody sent', () => {
    expect(authAnswer(url(''), null, NOW)).toEqual({ error: 'failed' });
    expect(authAnswer(url('&login=theirs'), null, NOW)).toEqual({ error: 'failed' });
    expect(authAnswer(url('&login=theirs'), pending, NOW)).toEqual({ error: 'failed' });
    expect(authAnswer(url(''), pending, NOW)).toEqual({ error: 'failed' });
  });
  it('refuses a login started too long ago', () => {
    expect(authAnswer(url('&login=n1'), { ...pending, at: NOW - LOGIN_TTL - 1 }, NOW)).toEqual({ error: 'failed' });
  });
  it('passes errors on and ignores other fragments', () => {
    expect(authAnswer(url('', '#auth_error=denied'), null, NOW)).toEqual({ error: 'denied' });
    expect(authAnswer(url('', '#ryby'), pending, NOW)).toBeNull();
  });
});

describe('register', () => {
  const list = [entry(1, 'KaprKrál', ['ayu', 'discus']), entry(2, 'Štika', ['ayu']), entry(3, 'zubáč', ['ayu', 'discus', 'fire-eel']), entry(4, 'Lin', ['discus'])];

  it('lists most fish first, then by entry number', () => {
    expect(sortEntries(list).map(e => e.no)).toEqual([3, 1, 2, 4]);
  });

  it('puts players with published catches first, most caught on top', () => {
    const some = [list[0], { ...list[1], counts: { caught: 0, glowing: 0 } }, list[2], { ...list[3], counts: { caught: 90, glowing: 3 } }];
    expect(sortEntries(some).map(e => e.no)).toEqual([4, 2, 3, 1]);
  });

  it('counts breeders per fish', () => {
    expect(Object.fromEntries(breederCounts(list))).toEqual({ ayu: 3, discus: 3, 'fire-eel': 1 });
  });
});
