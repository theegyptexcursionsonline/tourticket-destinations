import { execFileSync } from 'node:child_process';

function runKeepWarm({ secret, rejectOne = false }: { secret?: string; rejectOne?: boolean }) {
  const env = { ...process.env };
  delete env.CRON_SECRET;
  if (secret) env.CRON_SECRET = secret;
  const source = `
    const requests = [];
    const events = [];
    let open = 0;
    let most = 0;
    console.log = console.error = (line) => events.push(String(line));
    globalThis.fetch = async (url, init) => {
      most = Math.max(most, ++open);
      requests.push({ url, userAgent: init.headers['user-agent'], authorized: init.headers.authorization === 'Bearer test-only-secret' });
      await new Promise((resolve) => setTimeout(resolve, 5));
      open -= 1;
      if (${JSON.stringify(rejectOne)} && requests.length === 1) throw new Error('test failure');
      return new Response('', { status: 200 });
    };
    const mod = await import('./netlify/functions/keep-warm.mjs');
    const response = await mod.default();
    process.stdout.write(JSON.stringify({ status: response.status, body: await response.text(), requests, events, most, schedule: mod.config.schedule }));
  `;
  return JSON.parse(execFileSync(process.execPath, ['--input-type=module', '--eval', source], { cwd: process.cwd(), env, encoding: 'utf8' }));
}

const HOUSEKEEPING = 'https://dashboard.egypt-excursionsonline.com/api/cron/housekeeping';
const PAGE = 'https://elgounaexcursions.com/snorkeling-boat-trip-el-gouna';

it.each([false, true])('asks for housekeeping and then for a page, one after the other, and survives a failure (%s)', (rejectOne) => {
  const result = runKeepWarm({ secret: 'test-only-secret', rejectOne });
  expect(result.events[0]).toBe('[node-runtime] ' + JSON.stringify({ function: 'keep-warm', node: process.version }));
  expect(result).toMatchObject({ status: 200, body: 'ok', schedule: '*/5 * * * *', most: 1 });
  // The secret goes to our own housekeeping address only.
  expect(result.requests).toEqual([
    { url: HOUSEKEEPING, userAgent: 'eeo-keep-warm/1.0', authorized: true },
    { url: PAGE, userAgent: 'eeo-keep-warm/1.0', authorized: false },
  ]);
  expect(result.events.some((event: string) => event.startsWith('ping failed:'))).toBe(rejectOne);
  expect(result.events.join()).not.toContain('test-only-secret');
});

it('says that housekeeping is skipped when there is no secret, and still warms the page', () => {
  const result = runKeepWarm({});
  expect(result.requests.map((request: { url: string }) => request.url)).toEqual([PAGE]);
  expect(result.events.join()).toContain('housekeeping skipped');
});
