import { animate, inView } from 'motion';

/**
 * The landing page's motion, built on Motion (motion.dev). One orchestrated moment and nothing scattered:
 * - The old-way/new-way switch is the only thing that moves on its own: it flips to "With Sahvasa" once,
 *   shortly after it comes into view.
 * - Everything else moves only in answer to the visitor: prices count on Monthly/Yearly (`countPrices`),
 *   FAQ answers slide open (CSS).
 * Content is visible without it: starting states are set here, only when motion is allowed, so a slow script
 * or reduced motion leaves the page fully readable. Returns a function that stops everything.
 */
export function startLandingMotion(root: HTMLElement, showSahvasaWay: () => void): () => void {
  const stops: (() => void)[] = [];

  // The old-way/new-way switch flips itself once, a moment after the section comes into view, so the
  // visitor sees the old way give way to Sahvasa's. They can flip it back and forth after that.
  const section = root.querySelector<HTMLElement>('.ba-section');
  if (section) {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const stop = inView(
      section,
      () => {
        timer = setTimeout(() => {
          showSahvasaWay();
          stop();
        }, 1400);
        return () => clearTimeout(timer);
      },
      { amount: 0.5 },
    );
    stops.push(stop, () => clearTimeout(timer));
  }

  return () => stops.forEach((stop) => stop());
}

/**
 * Monthly ↔ yearly: each price counts from its old value to its new one instead of snapping. `from` and
 * `to` are plan id → amount; the formatted text ends exactly as Angular renders it. Returns a stop function
 * so a quick second toggle cancels the first count.
 */
export function countPrices(
  root: HTMLElement,
  from: Map<number, number>,
  to: Map<number, number>,
  format: (amount: number) => string,
): () => void {
  const runs = Array.from(root.querySelectorAll<HTMLElement>('.price-num[data-plan]'))
    .map((el) => {
      const id = Number(el.dataset['plan']);
      const a = from.get(id);
      const b = to.get(id);
      if (a == null || b == null || a === b || a === 0 || b === 0) return null;
      return animate(a, b, {
        duration: 0.5,
        ease: [0.22, 1, 0.36, 1],
        onUpdate: (v) => (el.textContent = format(Math.round(v))),
        onComplete: () => (el.textContent = format(b)),
      });
    })
    .filter((r) => r !== null);
  return () => runs.forEach((r) => r.stop());
}
