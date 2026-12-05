import { NavigationError } from '@angular/router';

/** What browsers say when a lazily loaded page's script can't be fetched (Chrome/Edge, Safari, Firefox). */
const STALE_BUNDLE = /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module/i;

const KEY = 'stale-bundle-reload';

/**
 * A tab opened before a deploy still asks for the previous build's page scripts, which are gone, so
 * opening a page fails and nothing happens. Load that page fresh instead, once: if it fails again
 * straight after, the error is real and is left to the router.
 */
export function reloadOnStaleBundle(
  error: NavigationError,
  storage: Pick<Storage, 'getItem' | 'setItem'> = sessionStorage,
  go: (url: string) => void = (url) => location.assign(url),
  now = Date.now(),
): void {
  if (!STALE_BUNDLE.test(String((error.error as Error | undefined)?.message ?? error.error))) return;
  const last = JSON.parse(storage.getItem(KEY) ?? 'null') as { url: string; at: number } | null;
  if (last?.url === error.url && now - last.at < 10_000) return;
  storage.setItem(KEY, JSON.stringify({ url: error.url, at: now }));
  go(error.url);
}
