// Renders static/icon.svg into the PNG sizes browsers need. Run: node scripts/gen-icons.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import sharp from 'sharp';

const svg = readFileSync('static/icon.svg');

// Maskable icons are cropped to a circle/squircle by the OS: keep the artwork inside the safe
// zone (the inner 80%) on a full-bleed background.
const maskable = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <rect width="512" height="512" fill="#171717"/>
  <g transform="translate(256 256) scale(0.7) translate(-256 -256)">
    <circle cx="256" cy="256" r="150" fill="none" stroke="#fafafa" stroke-width="28"/>
    <circle cx="256" cy="256" r="84" fill="none" stroke="#60a5fa" stroke-width="28"/>
    <circle cx="256" cy="256" r="26" fill="#fafafa"/>
  </g></svg>`);

const jobs = [
	['static/icon-192.png', svg, 192],
	['static/icon-512.png', svg, 512],
	['static/icon-maskable-512.png', maskable, 512],
	['static/apple-touch-icon.png', maskable, 180]
];
for (const [out, src, size] of jobs) {
	writeFileSync(out, await sharp(src, { density: 384 }).resize(size, size).png().toBuffer());
	console.log('wrote', out);
}
