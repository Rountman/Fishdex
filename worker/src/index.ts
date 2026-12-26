// Cloudflare Worker entry: wires the real D1 binding, secrets and fetch into the app.
import { createApp, type Db } from './app';
import { MARKET_CRON, refreshMarket } from './market';
import { recordOnline } from './online';

export type Env = {
  DB: D1Database;
  DISCORD_CLIENT_ID: string;
  /** `wrangler secret put DISCORD_CLIENT_SECRET` — never in the repo. */
  DISCORD_CLIENT_SECRET: string;
  /** Comma-separated Discord ids. */
  ADMIN_IDS: string;
  /** Comma-separated origins of the web app. */
  ALLOWED_ORIGINS: string;
  /** `wrangler secret put MARKET_SUBMIT_KEY`: key of the admin's market userscript. */
  MARKET_SUBMIT_KEY?: string;
};

const list = (s: string | undefined) => (s ?? '').split(',').map(x => x.trim()).filter(Boolean);

export default {
  fetch(req: Request, env: Env): Promise<Response> {
    const app = createApp({
      db: env.DB as unknown as Db,
      config: {
        clientId: env.DISCORD_CLIENT_ID,
        clientSecret: env.DISCORD_CLIENT_SECRET ?? '',
        adminIds: new Set(list(env.ADMIN_IDS)),
        allowedOrigins: list(env.ALLOWED_ORIGINS),
        marketKey: env.MARKET_SUBMIT_KEY ?? '',
      },
      fetch: (input, init) => fetch(input, init),
      now: Date.now,
    });
    return app(req);
  },
  // Every hour: how many players are online (admin statistics). The Fish Market fetch has its own cron, switched
  // off in wrangler.toml while the wiki blocks Workers (HTTP 403): the admin's userscript sends the prices instead.
  async scheduled(event, env) {
    const db = env.DB as unknown as Db;
    const fetchFn: typeof fetch = (input, init) => fetch(input, init);
    const job = event.cron === MARKET_CRON ? 'market' : 'online';
    try {
      const r = job === 'market' ? await refreshMarket(db, fetchFn, Date.now()) : await recordOnline(db, fetchFn, event.scheduledTime);
      console.log(`${job}: ${JSON.stringify(r)}`);
    } catch (e) {
      console.error(`${job}: ${e instanceof Error ? e.message : String(e)}`);
    }
  },
} satisfies ExportedHandler<Env>;
