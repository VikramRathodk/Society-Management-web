import { ComponentFixture, TestBed } from '@angular/core/testing';

import { HeroBuilding } from './hero-building';

describe('HeroBuilding', () => {
  let fixture: ComponentFixture<HeroBuilding>;
  let el: HTMLElement;

  beforeEach(() => {
    vi.useFakeTimers();
    fixture = TestBed.createComponent(HeroBuilding);
    fixture.detectChanges();
    el = fixture.nativeElement;
  });

  afterEach(() => vi.useRealTimers());

  function send(target: Element, type: string, pointerType = 'mouse'): void {
    const event = new MouseEvent(type);
    Object.defineProperty(event, 'pointerType', { value: pointerType });
    target.dispatchEvent(event);
    fixture.detectChanges();
  }

  /** The cells in drawing order: wing A from the first floor, then wing B. Flat 4 (A-104) hasn't paid. */
  const cell = (i: number) => el.querySelectorAll('.hit')[i];
  const dues = () => el.querySelector('.card-dues')!.textContent;
  const tag = () => el.querySelector('.tag')?.textContent?.trim();
  const scene = () => el.querySelector('.scene')!;

  it('lights a dark flat under the pointer, once, and counts it', () => {
    expect(el.querySelectorAll('.hit')).toHaveLength(52);
    expect(dues()).toContain('43 of 52 flats paid');
    expect(dues()).toContain('₹1,46,200 collected');

    send(cell(3), 'pointerenter');
    send(cell(3), 'pointerleave');
    send(cell(3), 'pointerenter');
    expect(tag()).toBe('A-104 paid ₹3,400');
    expect(el.querySelectorAll('.late.on')).toHaveLength(1);
    expect(dues()).toContain('44 of 52 flats paid');
    expect(dues()).toContain('₹1,49,600 collected');
  });

  it('only names a flat that has already paid', () => {
    send(cell(0), 'pointerenter');
    expect(tag()).toBe('A-101 paid');
    expect(dues()).toContain('43 of 52');
    send(cell(0), 'pointerleave');
    expect(tag()).toBeUndefined();
  });

  it('goes dark again a moment after the pointer leaves, unless it comes back', () => {
    send(cell(3), 'pointerenter');
    send(scene(), 'pointerleave');
    vi.advanceTimersByTime(1000);
    send(scene(), 'pointerenter');
    vi.advanceTimersByTime(5000);
    fixture.detectChanges();
    expect(dues()).toContain('44 of 52');

    send(scene(), 'pointerleave');
    vi.advanceTimersByTime(1500);
    fixture.detectChanges();
    expect(dues()).toContain('43 of 52');
    expect(el.querySelector('.late.on')).toBeNull();
  });

  function type(box: number, value: string): void {
    const input = el.querySelectorAll<HTMLInputElement>('.yours input')[box];
    input.value = value;
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  }
  const board = () => [...el.querySelectorAll('.board-text')].map((t) => t.textContent!.trim());
  const caption = () => el.querySelector('figcaption')!.textContent;

  it('redraws for the visitor’s own society', () => {
    send(cell(3), 'pointerenter');
    type(0, 'Shree Ganesh Krupa CHS');
    type(1, '120');
    expect(board()).toEqual(['SHREE GANESH', 'KRUPA CHS']);
    expect(el.querySelectorAll('.hit')).toHaveLength(120);
    expect(el.querySelector('.late.on')).toBeNull();
    const paid = el.querySelectorAll('.lit').length;
    expect(dues()).toContain('Shree Ganesh Krupa CHS');
    expect(dues()).toContain(`${paid} of 120 flats paid`);
    expect(dues()).toContain((paid * 3400).toLocaleString('en-IN'));
    expect(caption()).toContain('Example figures');

    type(0, '');
    type(1, '');
    expect(board()).toEqual(['GREEN VALLEY']);
    expect(el.querySelectorAll('.hit')).toHaveLength(52);
  });

  it.each([4, 5, 57, 81, 121, 200])('fits %i flats inside the towers, each its own flat', (n) => {
    type(1, String(n));
    const cells = [...el.querySelectorAll('.hit')];
    expect(cells).toHaveLength(n);
    const num = (c: Element, a: string) => Number(c.getAttribute(a));
    expect(Math.min(...cells.map((c) => num(c, 'y')))).toBeGreaterThan(100);
    const names = new Set<string>();
    for (const c of cells) {
      send(c, 'pointerenter');
      names.add(tag()!.split(' ')[0]);
    }
    expect(names.size).toBe(n);
  });

  it('draws 200 windows for a bigger society and says so', () => {
    type(1, '450');
    expect(el.querySelectorAll('.hit')).toHaveLength(200);
    expect(dues()).toContain('of 450 flats paid');
    expect(caption()).toContain('200 of the flats are drawn');
  });

  it('keeps the sample and explains when the flat count can’t be used', () => {
    type(1, '3');
    expect(el.querySelector('.flats-error')?.textContent).toContain('4 to 2000');
    expect(el.querySelectorAll('.hit')).toHaveLength(52);
    type(1, 'abc');
    expect(el.querySelector('.flats-error')).not.toBeNull();
  });

  it('carries the torch with the mouse only, and puts it out on leaving', () => {
    const torch = el.querySelector('.torch')!;
    send(scene(), 'pointermove', 'touch');
    expect(torch.classList.contains('shown')).toBe(false);
    send(scene(), 'pointermove');
    expect(torch.classList.contains('shown')).toBe(true);
    send(scene(), 'pointerleave');
    expect(torch.classList.contains('shown')).toBe(false);
  });

  it('glows round the mouse, not under a finger', () => {
    const glow = el.querySelector('.glow')!;
    send(scene(), 'pointermove', 'touch');
    expect(glow.classList.contains('shown')).toBe(false);
    send(scene(), 'pointermove');
    expect(glow.classList.contains('shown')).toBe(true);
    send(scene(), 'pointerleave');
    expect(glow.classList.contains('shown')).toBe(false);
  });

  describe('left alone, with motion allowed', () => {
    beforeEach(() => {
      vi.stubGlobal('matchMedia', () => ({ matches: false }));
      fixture = TestBed.createComponent(HeroBuilding);
      fixture.detectChanges();
      el = fixture.nativeElement;
    });

    afterEach(() => vi.unstubAllGlobals());

    const pass = (ms: number) => {
      vi.advanceTimersByTime(ms);
      fixture.detectChanges();
    };

    it('lets four dark flats pay, one at a time, then rests', () => {
      pass(1100);
      expect(tag()).toMatch(/^B-\d+ paid ₹3,400$/);
      expect(dues()).toContain('44 of 52');
      pass(1900);
      expect(tag()).toBeUndefined();
      pass(1100);
      expect(tag()).toMatch(/^A-/);
      pass(60000);
      expect(tag()).toBeUndefined();
      expect(dues()).toContain('47 of 52');
    });

    it('stops as soon as the visitor takes over', () => {
      pass(1100);
      send(scene(), 'pointerenter');
      expect(tag()).toBeUndefined();
      pass(60000);
      expect(dues()).toContain('44 of 52');
    });
  });

  it('keeps a tapped flat lit and tagged after the finger lifts', () => {
    send(cell(3), 'pointerenter', 'touch');
    send(cell(3), 'pointerleave', 'touch');
    send(scene(), 'pointerleave', 'touch');
    vi.advanceTimersByTime(3000);
    fixture.detectChanges();
    expect(tag()).toBe('A-104 paid ₹3,400');
    vi.advanceTimersByTime(2000);
    fixture.detectChanges();
    expect(tag()).toBeUndefined();
    expect(dues()).toContain('43 of 52');
  });
});
