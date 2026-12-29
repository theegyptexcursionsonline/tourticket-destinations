/**
 * A brand's own hero photo of 2.6 MB went ahead of the page's code on a slow phone, so its menus
 * stayed dead for 30 seconds. What a page shows from this repository must be light.
 */
import fs from 'node:fs';
import path from 'node:path';
import loader from '@/lib/cloudinaryLoader';

const root = path.join(process.cwd(), 'public');
const pictures = (folder: string): string[] =>
  fs.readdirSync(path.join(root, folder), { withFileTypes: true }).flatMap((entry) => {
    const file = `${folder}/${entry.name}`;
    return entry.isDirectory() ? pictures(file) : /\.(png|jpe?g|webp)$/.test(entry.name) ? [file] : [];
  });

// The two shared pictures stand on home pages too: about.png (0.5 MB) and bg.png (1.4 MB).
it.each([...pictures('/tenants'), '/about.png', '/bg.png'])('%s reaches the page at half a megabyte or less', (src) => {
  const shown = loader({ src, width: 640 });
  expect(fs.statSync(path.join(root, shown)).size).toBeLessThanOrEqual(500_000);
});

it('the small picture in the browser tab is small', () => {
  expect(fs.statSync(path.join(root, 'favicon.ico')).size).toBeLessThan(50_000);
});

it('leaves other pictures as they are', () => {
  expect(loader({ src: '/hero2.jpg', width: 640 })).toBe('/hero2.jpg');
});

it('puts our own picture where an outside photo is gone', () => {
  expect(loader({ src: 'https://images.unsplash.com/photo-1565108941489-e2d8f69f15d8?w=1200&q=80', width: 640 })).toBe('/hero1.webp');
  expect(loader({ src: 'https://images.unsplash.com/photo-1544551763-46a013bb70d5?w=800', width: 640 })).not.toBe('/hero1.webp');
});
