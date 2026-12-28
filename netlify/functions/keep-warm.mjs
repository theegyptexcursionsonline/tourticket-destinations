import { logNodeRuntime } from '../lib/node-runtime.mjs';

// Scheduled keep-warm ping. After a quiet time the next visitor pays for a new server: its code,
// its database connections and the page's own code. Every five minutes this asks for the
// housekeeping address, which opens the database, and then for a page guests use.
//
// One after the other, and each scheduled job in its own minute: asked at the same moment they
// would start several servers, and visitors would be spread over all of them.
const HOUSEKEEPING = 'https://dashboard.egypt-excursionsonline.com/api/cron/housekeeping';
const PAGE = 'https://elgounaexcursions.com/snorkeling-boat-trip-el-gouna';

const ask = async (url, headers = {}) => {
  const started = Date.now();
  try {
    const response = await fetch(url, { headers: { 'user-agent': 'eeo-keep-warm/1.0', ...headers }, redirect: 'error' });
    await response.text?.();
    return `${url} -> ${response.status} in ${Date.now() - started}ms`;
  } catch (error) {
    return `ping failed: ${url} ${error?.name || 'error'}`;
  }
};

const keepWarm = async () => {
  logNodeRuntime('keep-warm');
  const secret = process.env.CRON_SECRET?.trim();
  if (secret) console.log(await ask(HOUSEKEEPING, { authorization: `Bearer ${secret}` }));
  // Without it new indexes are not created: say so instead of passing it over.
  else console.error('[keep-warm] CRON_SECRET is not set: housekeeping skipped');
  console.log(await ask(PAGE));
  return new Response('ok');
};

export default keepWarm;

export const config = {
  schedule: '*/5 * * * *',
};
