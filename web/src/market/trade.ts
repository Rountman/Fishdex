// Trading price between players: a share of today's market price (Trh tab, fish detail, prefs).

/** This share of the market price, whole fishbucks. */
export const tradePrice = (fishbucks: number, pct: number) => Math.round((fishbucks * pct) / 100);

export const TRADE_DEFAULT = 90;
export const TRADE_MIN = 1;
export const TRADE_MAX = 200;
export const isTradePct = (n: unknown): n is number => Number.isInteger(n) && (n as number) >= TRADE_MIN && (n as number) <= TRADE_MAX;
