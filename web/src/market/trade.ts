// Trading price between players: a share of the highest market price we expect for the fish
// (top of our estimate `Fish.price.max`, shiny = 3×), so it does not move with today's market.
// Trh tab, fish detail, prefs.
import type { Fish } from '../data/types';
import { SHINY } from './estimate';

/** This share of a price, whole fishbucks. */
export const tradePrice = (fishbucks: number, pct: number) => Math.round((fishbucks * pct) / 100);

export type Trade = { price: number; shiny: number };

/** Trading price of the fish and of its shiny one, or null when we have no estimate. */
export const tradeOf = (f: Pick<Fish, 'price'>, pct: number): Trade | null =>
  f.price ? { price: tradePrice(f.price.max, pct), shiny: tradePrice(f.price.max * SHINY, pct) } : null;

export const TRADE_DEFAULT = 90;
export const TRADE_MIN = 1;
export const TRADE_MAX = 200;
export const isTradePct = (n: unknown): n is number => Number.isInteger(n) && (n as number) >= TRADE_MIN && (n as number) <= TRADE_MAX;
