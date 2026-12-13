import { Route } from '@angular/router';

import { routes } from './app.routes';
import { PERMISSION_CODES } from './core/auth/permissions';

/** Every route with its full path, children included. */
function flatten(list: Route[], parent = ''): { path: string; route: Route }[] {
  return list.flatMap((route) => {
    const path = [parent, route.path].filter(Boolean).join('/');
    return [{ path, route }, ...flatten(route.children ?? [], path)];
  });
}

describe('app routes', () => {
  // Route data isn't typed, so the compiler can't catch a wrong code here; a typo would send everyone to
  // the forbidden page.
  it('only guard pages with permission codes the backend knows', () => {
    const known = new Set<string>(PERMISSION_CODES);
    const unknown = flatten(routes)
      .map(({ path, route }) => ({ path, code: route.data?.['permission'] as unknown }))
      .filter(({ code }) => code !== undefined && (typeof code !== 'string' || !known.has(code)));
    expect(unknown).toEqual([]);
  });

  it('finds the guarded pages it checks', () => {
    const guarded = flatten(routes).filter(({ route }) => route.data?.['permission']);
    expect(guarded.length).toBeGreaterThan(40);
  });
});
