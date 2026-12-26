import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// axe checks the colours it sees; this checks the tokens, so hover colours and
// states that no page shows during the scan are covered too.
const css = readFileSync('src/index.css', 'utf8');

/** The hex masters written next to each token, by theme. */
function tokens(selector: string) {
  const start = css.indexOf(`${selector} {`);
  const block = css.slice(start, css.indexOf('\n}', start));
  return new Map(
    [...block.matchAll(/--([\w-]+):[^;]+;\s*\/\* (#[0-9A-F]{6}) \*\//g)].map(
      ([, name, hex]) => [name, hex],
    ),
  );
}

function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map(i => {
    const channel = parseInt(hex.slice(i, i + 2), 16) / 255;
    return channel <= 0.04045
      ? channel / 12.92
      : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string) {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

// [colour, the surfaces it is used on]
const TEXT: [string, string[]][] = [
  ['foreground', ['background', 'card', 'muted', 'accent', 'link-soft']],
  ['muted-foreground', ['background', 'card', 'muted', 'link-soft']],
  ['link', ['background', 'card', 'link-soft']],
  ['primary-foreground', ['primary', 'primary-hover']],
  ['status-foreground', ['success', 'warning', 'info', 'skipped']],
  ['status-foreground', ['destructive', 'branch-false']],
  ['destructive', ['background', 'card', 'muted']],
  ['success', ['background', 'card']],
  ['warning', ['card']],
  ['m-ink', ['m-lime', 'm-blue', 'm-pink', 'm-yellow', 'm-orange']],
  ['m-ink', ['m-violet', 'm-grey', 'm-paper']],
  ['m-paper', ['m-ink']],
  ['m-grey', ['m-ink']],
  ['m-lime', ['m-ink']],
  ['m-pink', ['m-ink']],
];
// Edges and icons that identify a control or a state (WCAG 1.4.11).
const NON_TEXT: [string, string[]][] = [
  ['input', ['background', 'card']],
  ['ink-strong', ['background', 'card']],
  ['link', ['card']],
  ['destructive', ['background', 'card']],
  ['warning', ['background', 'card']],
  ['info', ['background', 'card']],
  ['success', ['background', 'card']],
];

const flatten = (pairs: [string, string[]][], minimum: number) =>
  pairs.flatMap(([colour, surfaces]) =>
    surfaces.map(surface => ({ colour, surface, minimum })),
  );

describe.each([
  ['light', ':root'],
  ['dark', '.dark'],
])('contrast of the %s theme', (_, selector) => {
  const theme = tokens(selector);
  it.each([...flatten(TEXT, 4.5), ...flatten(NON_TEXT, 3)])(
    '$colour on $surface is at least $minimum',
    ({ colour, surface, minimum }) => {
      const ratio = contrast(theme.get(colour)!, theme.get(surface)!);
      expect(ratio).toBeGreaterThanOrEqual(minimum);
    },
  );
});

it('computes the WCAG contrast ratio', () => {
  expect(contrast('#000000', '#FFFFFF')).toBeCloseTo(21);
  // Lime on white, the pair the design system forbids.
  expect(contrast('#C6F432', '#FFFFFF')).toBeLessThan(1.5);
});
