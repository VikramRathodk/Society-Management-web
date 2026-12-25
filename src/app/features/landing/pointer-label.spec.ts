import { TestBed } from '@angular/core/testing';

import { PointerLabel } from './pointer-label';

describe('PointerLabel', () => {
  let reduced = false;

  beforeEach(() => {
    reduced = false;
    vi.stubGlobal('matchMedia', () => ({
      get matches() {
        return reduced;
      },
    }));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    document.querySelectorAll('.probe').forEach((e) => e.remove());
  });

  async function render() {
    const fixture = TestBed.createComponent(PointerLabel);
    await fixture.whenStable();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  }

  function move(target: EventTarget, pointerType = 'mouse'): void {
    const event = new MouseEvent('pointermove', { bubbles: true, clientX: 120, clientY: 80 });
    Object.defineProperty(event, 'pointerType', { value: pointerType });
    target.dispatchEvent(event);
  }

  /** An element inside one that carries the label, as the screenshots are. */
  function probe(label?: string): HTMLElement {
    const outer = document.createElement('figure');
    outer.className = 'probe';
    if (label) outer.setAttribute('data-pointer-label', label);
    outer.append(document.createElement('img'));
    document.body.append(outer);
    return outer.firstElementChild as HTMLElement;
  }

  it('shows the label of what the mouse is over, beside the mouse', async () => {
    const { fixture, el } = await render();
    move(probe('Visitor approved'));
    fixture.detectChanges();
    expect(el.classList.contains('shown')).toBe(true);
    expect(el.textContent).toContain('Visitor approved');
    await vi.waitFor(() => expect(el.style.transform).toContain('136px, 96px'));
  });

  it('hides elsewhere and while the page scrolls', async () => {
    const { el } = await render();
    move(probe('Visitor approved'));
    move(probe());
    expect(el.classList.contains('shown')).toBe(false);
    move(probe('Visitor approved'));
    document.dispatchEvent(new Event('scroll'));
    expect(el.classList.contains('shown')).toBe(false);
  });

  it('stays away for touch, for reduced motion and once the page is left', async () => {
    const { fixture, el } = await render();
    const labelled = probe('Visitor approved');
    move(labelled, 'touch');
    expect(el.classList.contains('shown')).toBe(false);
    reduced = true;
    move(labelled);
    expect(el.classList.contains('shown')).toBe(false);
    reduced = false;
    fixture.destroy();
    move(labelled);
    expect(el.classList.contains('shown')).toBe(false);
  });
});
