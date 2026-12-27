const ACRONYMS = new Set(['api', 'ci', 'id', 'pr', 'url']);

/** Turns a key from `/about.json` into an English label (`new_issue` -> "New issue", `webhook_url` -> "Webhook URL"). */
export function humanizeKey(key: string): string {
  const words = key.split(/[_\s]+/).filter(Boolean);
  const label = words
    .map(word => (ACRONYMS.has(word) ? word.toUpperCase() : word))
    .join(' ');
  return label.charAt(0).toUpperCase() + label.slice(1);
}
