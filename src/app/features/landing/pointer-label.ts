import { Component, DestroyRef, ElementRef, afterNextRender, inject, signal } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';

/** How far the tag closes on the mouse each 60 Hz frame (0–1): lower trails more. */
const EASE = 0.25;
/** Gap between the mouse and the tag, and the width kept free for it at the right edge. */
const GAP = 16;
const ROOM = 190;

/**
 * A small tag that glides beside the mouse over anything with a `data-pointer-label`, saying what that part
 * of the app gets done ("Visitor approved"). Decoration only: the real cursor stays, and touch and
 * reduced-motion visitors never see it. It moves by transform, and only while there is a distance to close.
 */
@Component({
  selector: 'app-pointer-label',
  imports: [MatIconModule],
  template: '<mat-icon>check_circle</mat-icon>{{ text() }}',
  styles: `
    :host {
      position: fixed;
      top: 0;
      left: 0;
      z-index: 30;
      display: flex;
      align-items: center;
      gap: 6px;
      padding: 6px 12px 6px 8px;
      border-radius: 10px;
      background: #13294b;
      box-shadow: 0 10px 24px -8px rgb(15 23 42 / 0.55);
      color: #fff;
      font: 600 0.875rem / 1.4 var(--landing-text, sans-serif);
      white-space: nowrap;
      opacity: 0;
      pointer-events: none;
      transition: opacity 160ms ease;
    }
    :host(.shown) {
      opacity: 1;
    }
    mat-icon {
      width: 18px;
      height: 18px;
      color: #4ade80;
      font-size: 18px;
    }
    @media (prefers-reduced-motion: reduce), print {
      :host {
        display: none;
      }
    }
  `,
  host: { 'aria-hidden': 'true' },
})
export class PointerLabel {
  protected readonly text = signal('');
  private readonly el = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly target = { x: 0, y: 0 };
  private readonly at = { x: 0, y: 0 };
  private frame = 0;
  private last = 0;

  constructor() {
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      if (typeof matchMedia !== 'function' || typeof requestAnimationFrame !== 'function') return;
      const reduced = matchMedia('(prefers-reduced-motion: reduce)');
      const listeners = new AbortController();
      const options = { passive: true, signal: listeners.signal };
      const hide = () => this.el.classList.remove('shown');

      document.addEventListener(
        'pointermove',
        (e) => {
          const over =
            e.target instanceof Element ? e.target.closest('[data-pointer-label]') : null;
          const label = over?.getAttribute('data-pointer-label');
          if (!label || e.pointerType !== 'mouse' || reduced.matches) return hide();
          this.text.set(label);
          // Near the right edge the tag sits on the mouse's other side.
          const left = e.clientX + GAP + ROOM > innerWidth;
          this.target.x = left ? e.clientX - GAP - ROOM : e.clientX + GAP;
          this.target.y = e.clientY + GAP;
          if (!this.el.classList.contains('shown')) {
            // Appears beside the mouse instead of flying in from where it last was.
            Object.assign(this.at, this.target);
            this.el.classList.add('shown');
          }
          this.run();
        },
        options,
      );
      // Scrolling moves the page under a still mouse, so the tag may no longer be true.
      document.addEventListener('scroll', hide, { ...options, capture: true });
      document.documentElement.addEventListener('pointerleave', hide, options);
      destroyRef.onDestroy(() => {
        listeners.abort();
        cancelAnimationFrame(this.frame);
      });
    });
  }

  private run(): void {
    if (this.frame) return;
    this.last = performance.now();
    this.frame = requestAnimationFrame(this.step);
  }

  private readonly step = (now: number): void => {
    // The same glide on 60 Hz and 144 Hz screens.
    const ease = 1 - Math.pow(1 - EASE, Math.max(now - this.last, 1) / (1000 / 60));
    this.last = now;
    const dx = this.target.x - this.at.x;
    const dy = this.target.y - this.at.y;
    const arrived = Math.abs(dx) < 0.1 && Math.abs(dy) < 0.1;
    this.at.x = arrived ? this.target.x : this.at.x + dx * ease;
    this.at.y = arrived ? this.target.y : this.at.y + dy * ease;
    this.el.style.transform = `translate3d(${this.at.x}px, ${this.at.y}px, 0)`;
    this.frame = arrived ? 0 : requestAnimationFrame(this.step);
  };
}
