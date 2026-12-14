// Cloudflare Worker entry: wires the real D1 binding, secrets and fetch into the app.
import { createApp, type Db } from './app';
import { refreshMarket } from './market';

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
  // Fish Market prices from fishao.net; a failure keeps the last snapshot. Switched off in wrangler.toml
  // while fishao.net blocks Workers (HTTP 403): the admin's userscript sends the prices every hour instead.
  scheduled(_event, env, ctx) {
    ctx.waitUntil(
      refreshMarket(env.DB as unknown as Db, (input, init) => fetch(input, init), Date.now())
        .then(r => console.log(`market: ${r}`))
        .catch(e => console.error(`market: ${e instanceof Error ? e.message : String(e)}`)),
    );
  },
} satisfies ExportedHandler<Env>;
