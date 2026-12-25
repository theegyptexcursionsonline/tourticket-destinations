/** @jest-environment node */
// What a visitor who is not signed in is told: nothing made up, and nothing from inside the server.
import fs from 'node:fs';
import path from 'node:path';

const read = (file: string) => fs.readFileSync(path.join(process.cwd(), file), 'utf8');
const PUBLIC_READS = ['tours/list', 'destinations', 'tours/[tourId]/availability', 'attractions-interests', 'interests', 'interests/[slug]', 'attraction-pages/[slug]', 'search/live', 'search/tours', 'user/bookings'];

it('the newsletter address says it is unavailable instead of "Successfully subscribed!"', async () => {
  const { POST } = await import('@/app/api/subscribe/route');
  const answer = await POST();
  expect(answer.status).toBe(503);
  await expect(answer.json()).resolves.toMatchObject({ success: false });
});

it.each(['components/Footer.tsx', 'components/ComingSoonPage.tsx', 'app/[locale]/coming-soon/page.tsx'])('%s shows the sign-up form only when a newsletter exists', (file) => {
  expect(read(file)).toContain('newsletterEnabled()');
});

it.each(PUBLIC_READS)('a failure of /api/%s keeps the server’s own words to itself', (route) => {
  const answers = read(`app/api/${route}/route.ts`).split('NextResponse.json(').slice(1).map((part) => part.split(/status:|\}\);/)[0]);
  const leaking = answers.filter((answer) => /(details|error|message): [^\n]*(error|Error\))\.message/.test(answer) && !answer.includes("NODE_ENV === 'development'"));
  // A closed-booking reason is written for guests; everything else is not.
  expect(leaking.filter((answer) => !/^\{ success: false, error: error\.message \}/.test(answer.trim()))).toEqual([]);
});

it('no figure shown to guests is drawn at random', () => {
  expect(read('app/api/interests/[slug]/route.ts')).not.toContain('Math.random');
});

it('offers are those of the visited brand, whatever brand the request names', () => {
  expect(read('app/api/offers/batch/route.ts')).toContain('const tenantId = await getTenantFromRequest();');
  expect(read('app/api/offers/batch/route.ts')).not.toMatch(/\{[^}]*tenantId[^}]*\} = body/);
  expect(read('app/api/offers/tour/[tourId]/route.ts')).toContain('buildStrictTenantQuery({ _id: tourId, ...PUBLIC_CONTENT_FILTER }, requestTenantId)');
});
