import { memphis, serviceColor, themes, type Colors } from './theme';

/** WCAG 2.1 contrast ratio of two #RRGGBB colours. */
function contrast(a: string, b: string) {
  const luminance = (hex: string) => {
    const [r, g, b2] = [1, 3, 5].map(start => {
      const value = parseInt(hex.slice(start, start + 2), 16) / 255;
      return value <= 0.04045
        ? value / 12.92
        : ((value + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b2;
  };
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

type Pair = [keyof Colors, keyof Colors];
const on = (
  backgrounds: Array<keyof Colors>,
  foregrounds: Array<keyof Colors>,
): Pair[] => foregrounds.flatMap(fg => backgrounds.map((bg): Pair => [fg, bg]));

const TEXT: Pair[] = [
  ...on(['background', 'surface', 'surfaceMuted'], ['text', 'textMuted']),
  ...on(['background', 'surface'], ['danger', 'success', 'warning', 'link']),
  // The dashed "Skipped" badge has no fill of its own.
  ...on(['background', 'surface'], ['skipped']),
  ...on(['success', 'warning', 'danger', 'info', 'skipped'], ['onStatus']),
  ['onPrimary', 'primary'],
];
// Borders and icons that identify a control or a state (1.4.11).
const NON_TEXT: Pair[] = on(
  ['background', 'surface'],
  ['border', 'inkStrong', 'primaryEdge', 'danger', 'warning', 'info'],
);

describe.each(['light', 'dark'] as const)('%s theme', name => {
  const colors = themes[name];

  it.each(TEXT)('%s on %s is readable text (4.5:1)', (fg, bg) => {
    expect(contrast(colors[fg], colors[bg])).toBeGreaterThanOrEqual(4.5);
  });

  it.each(NON_TEXT)('%s stands out on %s (3:1)', (fg, bg) => {
    expect(contrast(colors[fg], colors[bg])).toBeGreaterThanOrEqual(3);
  });
});

it.each([...Object.values(serviceColor), memphis.paper])(
  'ink is readable on the band %s',
  band => {
    expect(contrast(memphis.ink, band)).toBeGreaterThanOrEqual(4.5);
  },
);

it('rejects lime as a text colour on white', () => {
  expect(contrast(themes.light.primary, themes.light.background)).toBeLessThan(
    3,
  );
});
