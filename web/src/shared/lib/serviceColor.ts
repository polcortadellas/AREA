/**
 * One Memphis bright per service, the same in both themes, always with m-ink on
 * it. Used by service tiles, step header bands, spine dots and service cards.
 */
const SERVICE_FILL: Partial<Record<string, string>> = {
  discord: 'bg-m-blue',
  dummy: 'bg-m-orange',
  email: 'bg-m-pink',
  github: 'bg-m-violet',
  google: 'bg-m-yellow',
  openweather: 'bg-m-blue',
  spotify: 'bg-m-lime',
  timer: 'bg-m-yellow',
};

/** Background class for a service's colour; grey for an unknown service. */
export function serviceFillClass(service: string) {
  return SERVICE_FILL[service] ?? 'bg-m-grey';
}

export type StepTone = 'trigger' | 'true' | 'false' | 'neutral' | 'condition';

/** Trigger lime, condition yellow, a reaction takes its service's colour. */
export function stepFillClass(tone: StepTone, service?: string) {
  if (tone === 'trigger') return 'bg-m-lime';
  if (tone === 'condition') return 'bg-m-yellow';
  return service ? serviceFillClass(service) : 'bg-m-grey';
}
