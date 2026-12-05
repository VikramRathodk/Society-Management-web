import { NavigationError } from '@angular/router';

import { reloadOnStaleBundle } from './stale-bundle';

describe('reloadOnStaleBundle', () => {
  const stale = (url: string) =>
    new NavigationError(1, url, new TypeError('Failed to fetch dynamically imported module: https://x/chunk-ABC.js'));
  let store: Record<string, string>;
  const storage = { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => (store[k] = v) };

  beforeEach(() => (store = {}));

  it('loads the page fresh when its script is gone after a deploy', () => {
    const go = vi.fn();
    reloadOnStaleBundle(stale('/register-society'), storage, go, 1_000);
    expect(go).toHaveBeenCalledWith('/register-society');
  });

  it('tries only once, so a real failure is not a reload loop', () => {
    const go = vi.fn();
    reloadOnStaleBundle(stale('/register-society'), storage, go, 1_000);
    reloadOnStaleBundle(stale('/register-society'), storage, go, 5_000);
    expect(go).toHaveBeenCalledTimes(1);
    // Much later (another deploy), it may reload again.
    reloadOnStaleBundle(stale('/register-society'), storage, go, 60_000);
    expect(go).toHaveBeenCalledTimes(2);
  });

  it('leaves other navigation errors alone', () => {
    const go = vi.fn();
    reloadOnStaleBundle(new NavigationError(1, '/x', new Error('Cannot match any routes')), storage, go, 1_000);
    expect(go).not.toHaveBeenCalled();
  });
});
