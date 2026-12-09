import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

function luminance(hex) {
  const rgb = hex.match(/\w\w/g).map(pair => parseInt(pair, 16) / 255)
    .map(channel => channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);
  return rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722;
}

test('normal text palette pairs meet WCAG 4.5:1', async () => {
  const css = await readFile(new URL('../accessibility.css', import.meta.url), 'utf8');
  const values = Object.fromEntries([...css.matchAll(/--st-([\w-]+): #(\w{6});/g)].map(([, key, hex]) => [key, hex]));
  const pairs = [
    ['text', 'background'], ['text', 'surface'], ['secondary', 'background'], ['secondary', 'surface'],
    ['active-text', 'active'], ['active-text', 'surface'], ['active-text', 'background'],
    ['secondary', 'active'], ['pending-text', 'pending-bg'], ['paid-text', 'paid-bg'], ['disputed-text', 'disputed-bg'],
  ];
  for (const [foreground, background] of pairs) {
    const levels = [luminance(values[foreground]), luminance(values[background])].sort((a, b) => a - b);
    const contrast = (levels[1] + 0.05) / (levels[0] + 0.05);
    assert.ok(contrast >= 4.5, `${foreground}/${background}: ${contrast.toFixed(2)}`);
  }
});
