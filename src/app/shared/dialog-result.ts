/**
 * Whether a dialog closed with a result, for `afterClosed().pipe(filter(closedWithResult))`.
 *
 * Escape and a click outside close a dialog with `undefined`, but a bare `mat-dialog-close` (our Cancel
 * buttons) closes it with `''`. Both mean "cancelled"; checking only for `undefined` treated Cancel as a save.
 */
export function closedWithResult<T>(result: T | undefined): result is T {
  return result !== undefined && (result as unknown) !== '';
}
