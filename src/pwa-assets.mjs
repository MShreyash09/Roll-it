import { readFileSync } from 'node:fs';

const icons = [192, 512, 180].map(size => ({
  src: `/icon-${size}.png`,
  sizes: `${size}x${size}`,
  type: 'image/png',
}));

const manifest = {
  name: 'Roll it',
  short_name: 'Roll it',
  start_url: '/',
  scope: '/',
  display: 'standalone',
  theme_color: '#143e40',
  background_color: '#f7f7f3',
  icons,
};

export const assets = new Map([
  ['/manifest.webmanifest', {
    type: 'application/manifest+json',
    body: JSON.stringify(manifest),
  }],
  ...icons.map(({ src, type }) => [src, {
    type,
    body: readFileSync(new URL(`./icons${src}`, import.meta.url)),
  }]),
]);
assets.set('/sw.js', { type: 'application/javascript', body: readFileSync(new URL('./sw.js', import.meta.url)) })
