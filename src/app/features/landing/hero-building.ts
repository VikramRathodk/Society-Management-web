import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';

import { motionAllowed } from '../../shared/ui';
import type { SocietyScene } from './society-scene';

/** One window of the drawing: a flat, lit when its maintenance is paid. */
interface Win {
  /** e.g. "B-304". */
  flat: string;
  x: number;
  y: number;
  /** Floor from 1, and place along it from 0. */
  floor: number;
  col: number;
  /** Its middle, for the tag. */
  cx: number;
  paid: boolean;
  /** Order in which the windows light up as the page opens. */
  order: number;
}

/** A wing of the building: where it stands, how tall, and its windows (all one size). */
interface Wing {
  name: string;
  perFloor: number;
  x: number;
  top: number;
  /** Window size, and the cell each window sits in. */
  winW: number;
  winH: number;
  cellW: number;
  cellH: number;
  windows: Win[];
}

const WING_WIDTH = 168;
/** The side wall that gives each tower its depth. */
const DEPTH = 26;
/** Top of the stilt (parking) level; floors stack above it, up to seven at full height. */
const STILT_TOP = 372;
const FLOOR_HEIGHT = 38;
const MAX_HEIGHT = 7 * FLOOR_HEIGHT;
/** Flats (by position, wing A first) still to pay in the sample month; the pattern repeats past 52. */
const SAMPLE_FLATS = 52;
const UNPAID = new Set([3, 9, 14, 21, 26, 33, 38, 45, 50]);
/** Flat counts a visitor may try, and the most windows drawn: past that they are too small to see. */
const MIN_FLATS = 4;
const MAX_FLATS = 2000;
const MAX_WINDOWS = 200;
/** The example monthly bill (₹). */
const BILL = 3400;
/** How long flats stay lit once the pointer leaves; longer after a tap, which "leaves" as the finger lifts. */
const RESET_MS = 1500;
const RESET_TOUCH_MS = 5000;
/** Left alone, the picture pays a few bills by itself: how many, how far apart, and how long each tag stays. */
const SHOW_FLATS = 4;
const SHOW_EVERY_MS = 3000;
const SHOW_TAG_MS = 1900;

/** Flats on a floor, and so how high a floor is, for a wing of this many: smaller windows as it grows. */
function grid(flats: number): { perFloor: number; cellW: number; cellH: number } {
  for (const perFloor of [4, 5, 6, 8]) {
    const cellW = 140 / (perFloor - 1 + 26 / 38);
    const floors = Math.ceil(flats / perFloor);
    if (floors * cellW <= MAX_HEIGHT + 1 || perFloor === 8) {
      return { perFloor, cellW, cellH: Math.min(cellW, MAX_HEIGHT / floors) };
    }
  }
  throw new Error('unreachable');
}

function drawWings(flats: number): Wing[] {
  // The sample society has seven floors in A and six in B; any other is split evenly.
  const inA = flats === SAMPLE_FLATS ? 28 : Math.ceil(flats / 2);
  const size = grid(inA);
  const wing = (name: string, x: number, count: number, offset: number): Wing => {
    const { perFloor, cellW, cellH } = size;
    const winW = (cellW * 26) / 38;
    const winH = (cellH * 20) / 38;
    const windows = Array.from({ length: count }, (_, n): Win => {
      const floor = Math.floor(n / perFloor) + 1;
      const i = n % perFloor;
      const left = x + 14 + i * cellW;
      return {
        flat: `${name}-${floor}0${i + 1}`,
        floor,
        col: i,
        x: left,
        y: STILT_TOP - cellH * floor + (cellH * 10) / 38,
        cx: left + winW / 2,
        paid: !UNPAID.has((offset + n) % SAMPLE_FLATS),
        // Both wings light up together, floor by floor from the bottom.
        order: (floor - 1) * perFloor * 2 + i + (offset ? perFloor : 0),
      };
    });
    const top = STILT_TOP - cellH * Math.ceil(count / perFloor);
    return { name, perFloor, x, top, winW, winH, cellW, cellH, windows };
  };
  return [wing('A', 72, inA, 0), wing('B', 316, flats - inA, inA)];
}

/** 3D needs WebGL 2 on a real graphics chip, and isn't worth the download to someone saving data. */
function canShowSolid(): boolean {
  const saving = (navigator as { connection?: { saveData?: boolean } }).connection?.saveData;
  if (saving || typeof WebGL2RenderingContext === 'undefined') return false;
  if (typeof IntersectionObserver === 'undefined' || typeof ResizeObserver === 'undefined')
    return false;
  const probe = document.createElement('canvas');
  const gl = probe.getContext('webgl2', { failIfMajorPerformanceCaveat: true });
  gl?.getExtension('WEBGL_lose_context')?.loseContext();
  return !!gl;
}

/** The society's name as the gate board shows it: capitals, on two short lines at most. */
function boardLines(name: string): string[] {
  const max = 15;
  const lines = [''];
  for (const word of name.toUpperCase().split(/\s+/)) {
    const last = lines[lines.length - 1];
    if (!last) lines[lines.length - 1] = word;
    else if ((last + ' ' + word).length <= max) lines[lines.length - 1] = last + ' ' + word;
    else lines.push(word);
  }
  const shown = lines.slice(0, 2);
  if (lines.length > 2) shown[1] += '…';
  return shown.map((l) => (l.length > max ? l.slice(0, max - 1) + '…' : l));
}

/**
 * The landing hero's picture: a housing society at dusk (two wings on stilts, the gate, water tanks on the
 * roof) where every lit window is a flat that has paid this month's maintenance, with the dues card from the
 * app over it. The hero gives it the sky; its ground and skyline run on to the hero's edges. A sample
 * society, said so in the caption; the windows light up in turn and the card rises in when motion is allowed.
 *
 * Pointing at (or tapping) a dark flat pays its bill: it lights up with a tag, and the dues card counts it,
 * until the pointer has left the picture for a moment. The mouse also carries the watchman's torch, a soft
 * light over the night scene.
 *
 * Where the browser can, the same society is shown in 3D instead (society-scene.ts, loaded after the page);
 * this drawing then only keeps its place and its description for screen readers.
 *
 * "See your society" redraws it all for the visitor's own name and number of flats, with example figures.
 */
@Component({
  selector: 'app-hero-building',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <figure class="art">
      <!-- The light round the mouse, anywhere in the hero. -->
      <div #glow class="glow" aria-hidden="true"></div>
      <!-- Fills the hero, behind the words. -->
      <canvas #world class="world" [class.shown]="view() === 'solid'" aria-hidden="true"></canvas>
      <div #scene class="scene" (pointerenter)="stay()" (pointerleave)="leave($event)">
        @if (view() !== 'flat') {
          <!-- The 3D society's own picture, in the same place, until it is up. -->
          <picture>
            <source media="(max-width: 699.98px)" srcset="/landing/society-small.webp" />
            <img class="poster" src="/landing/society.webp" alt="" fetchpriority="high" />
          </picture>
        }
        <svg
          [class.stand-in]="view() !== 'flat'"
          viewBox="0 0 560 430"
          role="img"
          [attr.aria-label]="
            'A housing society at dusk with two wings, A and B. ' +
            paid() +
            ' of ' +
            total() +
            ' windows are lit: the flats that have paid this month.'
          "
        >
          <defs>
            <linearGradient id="hb-front" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stop-color="#34528c" />
              <stop offset="1" stop-color="#26406f" />
            </linearGradient>
            <linearGradient id="hb-side" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0" stop-color="#1b305a" />
              <stop offset="1" stop-color="#15274a" />
            </linearGradient>
            <radialGradient id="hb-torch">
              <stop offset="0" stop-color="#ffe3c4" stop-opacity="0.6" />
              <stop offset="0.45" stop-color="#ffc98a" stop-opacity="0.28" />
              <stop offset="1" stop-color="#ffc98a" stop-opacity="0" />
            </radialGradient>
            <filter id="hb-glow" x="-60%" y="-60%" width="220%" height="220%">
              <feGaussianBlur stdDeviation="5" />
            </filter>
          </defs>

          <!-- The moon and stars; the sky itself is the hero's background (landing.scss). -->
          <circle cx="291" cy="52" r="40" class="moon-halo" />
          <circle cx="291" cy="52" r="22" class="moon" />
          @for (s of stars; track $index) {
            <circle [attr.cx]="s[0]" [attr.cy]="s[1]" [attr.r]="s[2]" class="star" />
          }

          <!-- The city behind, for depth. -->
          @for (b of skyline; track $index) {
            <rect
              [attr.x]="b[0]"
              [attr.y]="b[1]"
              [attr.width]="b[2]"
              [attr.height]="430 - b[1]"
              class="far"
            />
          }

          <!-- The ground, running past the drawing to both edges of the hero and down to its end. -->
          <rect x="-3000" y="418" width="6560" height="1000" class="ground" />

          @for (w of wings(); track w.name) {
            <g>
              <!-- Side wall, then the front, so the tower has depth. -->
              <polygon [attr.points]="sidePoints(w)" fill="url(#hb-side)" />
              <rect
                [attr.x]="w.x"
                [attr.y]="w.top"
                [attr.width]="wingWidth"
                [attr.height]="stiltTop - w.top"
                fill="url(#hb-front)"
              />
              <!-- Roof: parapet, water tank and the wing's letter. -->
              <polygon [attr.points]="roofPoints(w)" class="roof" />
              <rect
                [attr.x]="w.x + 104"
                [attr.y]="w.top - 34"
                width="36"
                height="20"
                rx="3"
                class="tank"
              />
              <rect
                [attr.x]="w.x + 101"
                [attr.y]="w.top - 38"
                width="42"
                height="6"
                rx="2"
                class="tank-lid"
              />
              <circle [attr.cx]="w.x + 26" [attr.cy]="w.top - 24" r="11" class="badge" />
              <text [attr.x]="w.x + 26" [attr.y]="w.top - 20" class="badge-text">{{ w.name }}</text>

              <!-- Windows: every flat dark, then the warm light of the ones that have paid. -->
              @for (win of w.windows; track win) {
                <rect
                  [attr.x]="win.x"
                  [attr.y]="win.y"
                  [attr.width]="w.winW"
                  [attr.height]="w.winH"
                  rx="2"
                  class="pane"
                />
                <g
                  [class]="win.paid ? 'lit' : 'late'"
                  [class.on]="paidNow().has(win.flat)"
                  [style.--d]="win.order * lightStep() + 'ms'"
                >
                  <rect
                    [attr.x]="win.x - 2"
                    [attr.y]="win.y - 2"
                    [attr.width]="w.winW + 4"
                    [attr.height]="w.winH + 4"
                    rx="4"
                    class="glow"
                    [attr.filter]="dense() ? null : 'url(#hb-glow)'"
                  />
                  <rect
                    [attr.x]="win.x"
                    [attr.y]="win.y"
                    [attr.width]="w.winW"
                    [attr.height]="w.winH"
                    rx="2"
                    class="light"
                  />
                  <rect
                    [attr.x]="win.x"
                    [attr.y]="win.y + w.winH * 0.65"
                    [attr.width]="w.winW"
                    [attr.height]="w.winH * 0.35"
                    rx="1"
                    class="sill-light"
                  />
                </g>
              }
              <!-- What the pointer meets: the whole cell, so a flat is easy to hit. -->
              @for (win of w.windows; track win) {
                <rect
                  [attr.x]="win.x - (w.cellW - w.winW) / 2"
                  [attr.y]="win.y - (w.cellH - w.winH) / 2"
                  [attr.width]="w.cellW"
                  [attr.height]="w.cellH"
                  class="hit"
                  (pointerenter)="point(win)"
                  (pointerleave)="unpoint($event)"
                />
              }

              <!-- Stilt parking: slab and pillars. -->
              <rect
                [attr.x]="w.x - 4"
                [attr.y]="stiltTop"
                [attr.width]="wingWidth + 8"
                height="6"
                class="slab"
              />
              <rect
                [attr.x]="w.x"
                [attr.y]="stiltTop + 6"
                [attr.width]="wingWidth"
                height="40"
                class="stilt"
              />
              @for (p of pillars; track p) {
                <rect
                  [attr.x]="w.x + p"
                  [attr.y]="stiltTop + 6"
                  width="8"
                  height="40"
                  class="pillar"
                />
              }
            </g>
          }

          <!-- The gate between the wings, with its lamp and the guard's cabin. -->
          <ellipse cx="280" cy="418" rx="70" ry="10" class="lamp-pool" />
          <rect x="257" y="356" width="7" height="62" rx="2" class="post" />
          <rect x="296" y="356" width="7" height="62" rx="2" class="post" />
          <rect
            x="238"
            [attr.y]="360 - board().length * 10 - 6"
            width="84"
            [attr.height]="board().length * 10 + 6"
            rx="3"
            class="board"
          />
          @for (line of board(); track $index) {
            <text x="280" [attr.y]="355.5 - (board().length - 1 - $index) * 10" class="board-text">
              {{ line }}
            </text>
          }
          <rect x="268" y="392" width="24" height="26" rx="3" class="cabin" />
          <rect x="272" y="397" width="16" height="9" rx="1.5" class="light" />

          <!-- Trees in front. -->
          @for (t of trees; track t.x) {
            <rect
              [attr.x]="t.x - 2"
              [attr.y]="418 - t.trunk"
              width="4"
              [attr.height]="t.trunk"
              class="trunk"
            />
            <circle
              [attr.cx]="t.x"
              [attr.cy]="418 - t.trunk - t.r + 6"
              [attr.r]="t.r"
              class="leaves"
            />
          }

          <!-- The watchman's torch, carried by the mouse. -->
          <circle #torch r="95" class="torch" fill="url(#hb-torch)" />
        </svg>

        <!-- A card from the app, in the sky over wing B. -->
        <div class="card card-dues" aria-hidden="true">
          <span class="card-label">{{
            mine() ? name() + ' · December' : 'December maintenance'
          }}</span>
          <strong>{{ paidCount() }} of {{ total() }} flats paid</strong>
          <span class="bar"><span [style.width.%]="(paidCount() / total()) * 100"></span></span>
          <span class="card-sub">₹{{ collected() }} collected</span>
        </div>
        @if (pointed(); as win) {
          <div
            class="tag"
            aria-hidden="true"
            [style.left.%]="tagPlace().x"
            [style.top.%]="tagPlace().y"
          >
            {{ win.flat }} paid{{ win.paid ? '' : ' ₹3,400' }}
          </div>
        }
      </div>
      <figcaption aria-live="polite">
        @if (mine()) {
          {{ name() }}, {{ total() }} flats. Example figures at ₹3,400 a flat.
          @if (drawn() < total()) {
            {{ drawn() }} of the flats are drawn.
          }
        } @else {
          A sample society. Who hasn’t paid? Look for the dark windows.
        }
      </figcaption>
      <div class="yours" role="group" aria-label="See your society in the picture">
        <label>
          See your society
          <input
            #nameBox
            type="text"
            maxlength="60"
            autocomplete="off"
            placeholder="Society name"
            (input)="typedName.set(nameBox.value)"
          />
        </label>
        <label>
          Flats
          <input
            #flatsBox
            type="text"
            inputmode="numeric"
            maxlength="4"
            autocomplete="off"
            placeholder="e.g. 80"
            [attr.aria-invalid]="flatsWrong()"
            aria-describedby="hb-flats-error"
            (input)="setFlats(flatsBox.value)"
          />
        </label>
        @if (flatsWrong()) {
          <p class="flats-error" id="hb-flats-error">
            Enter {{ minFlats }} to {{ maxFlats }} flats.
          </p>
        }
      </div>
    </figure>
  `,
  styles: `
    :host {
      display: block;
    }

    .art {
      margin: 0;
      /* Sky for the card. */
      padding-top: 44px;
    }

    .scene {
      position: relative;
    }

    svg {
      display: block;
      width: 100%;
      height: auto;
      /* The ground, skyline, stars and torch run on past the drawing; the hero clips them. */
      overflow: visible;
    }

    /* The 3D society is up, or on its way: the drawing keeps the room and the description only. */
    .stand-in {
      opacity: 0;
      pointer-events: none;
    }

    /* Under the canvas. In shares of the drawing's box, which the 3D society is fitted to as well, so the two
       line up at every size. The edges fade into the hero's own sky on screens wider than the picture. */
    .poster {
      position: absolute;
      top: -57.97%;
      left: -185.03%;
      z-index: -2;
      width: 354.66%;
      max-width: none;
      height: auto;
      pointer-events: none;
      mask:
        linear-gradient(90deg, transparent, #000 5%, #000 95%, transparent),
        linear-gradient(transparent, #000 12%);
      mask-composite: intersect;

      @media (max-width: 699.98px) {
        /* A touch larger than exact, to reach the sides of the narrowest phones. */
        top: -220.97%;
        left: -5.75%;
        width: 111.5%;
        mask: linear-gradient(transparent, #000 12%);
      }
    }

    /* Over the shade behind the words, under the words themselves. */
    .glow {
      position: absolute;
      top: -340px;
      left: -340px;
      z-index: 0;
      width: 680px;
      height: 680px;
      background: radial-gradient(
        closest-side,
        rgb(255 184 112 / 0.3),
        rgb(255 170 92 / 0.13) 38%,
        rgb(255 160 80 / 0.04) 70%,
        transparent
      );
      opacity: 0;
      pointer-events: none;
      transition: opacity 400ms ease;
    }

    .glow.shown {
      opacity: 1;
    }

    /* Placed against the hero, the nearest positioned box around it. */
    .world {
      position: absolute;
      inset: 0;
      z-index: -1;
      width: 100%;
      height: 100%;
      opacity: 0;
      pointer-events: none;
      transition: opacity 700ms ease;
    }

    .world.shown {
      opacity: 1;
    }

    .moon {
      fill: #f4f1ea;
    }

    .moon-halo {
      fill: #f4f1ea;
      opacity: 0.08;
    }

    .star {
      fill: #fff;
      opacity: 0.55;
    }

    .far {
      fill: #2a4477;
      opacity: 0.55;
    }

    .far,
    .star,
    .ground {
      pointer-events: none;
    }

    .roof {
      fill: #4a68a3;
    }

    .tank {
      fill: #3f5c96;
    }

    .tank-lid {
      fill: #5674b0;
    }

    .badge {
      fill: #fff;
    }

    .badge-text {
      fill: #13294b;
      font: 700 12px var(--app-font-display, sans-serif);
      text-anchor: middle;
    }

    .pane {
      fill: #1a2e55;
    }

    .light {
      fill: #f59e0b;
    }

    .sill-light {
      fill: #f59e0b;
    }

    .glow {
      fill: #f9ac3a;
      opacity: 0.55;
    }

    /* A flat still to pay: dark until the visitor lights it. */
    .late {
      opacity: 0;
    }

    .late.on {
      opacity: 1;
    }

    .hit {
      fill: transparent;
    }

    .torch {
      opacity: 0;
      pointer-events: none;
      transition: opacity 250ms ease;
    }

    .torch.shown {
      opacity: 1;
    }

    @media (prefers-reduced-motion: reduce) {
      .torch {
        display: none;
      }
    }

    .slab {
      fill: #4a68a3;
    }

    .stilt {
      fill: #142645;
    }

    .pillar {
      fill: #2b4677;
    }

    .post {
      fill: #0b1a36;
    }

    .board {
      fill: #74402c;
    }

    .board-text {
      fill: #fff;
      font: 600 7.5px var(--landing-text, sans-serif);
      letter-spacing: 0.08em;
      text-anchor: middle;
    }

    .cabin {
      fill: #26406f;
    }

    .lamp-pool {
      fill: #f59e0b;
      opacity: 0.14;
    }

    .trunk {
      fill: #0e1d38;
    }

    .leaves {
      fill: #173a3a;
    }

    .ground {
      fill: #0e1d38;
    }

    /* The card from the app. */
    .card {
      position: absolute;
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 10px 14px;
      border-radius: 14px;
      background: #fff;
      color: #0f172a;
      box-shadow:
        0 1px 2px rgb(15 23 42 / 0.1),
        0 18px 40px -14px rgb(15 23 42 / 0.5);
      font: var(--mat-sys-body-small);
      white-space: nowrap;

      strong {
        display: block;
        font: 600 0.875rem / 1.3 var(--landing-text, sans-serif);
      }
    }

    .card-label,
    .card-sub {
      color: #64748b;
      font-size: 0.75rem;
    }

    .card-dues {
      top: -44px;
      right: 0;
      flex-direction: column;
      align-items: flex-start;
      gap: 4px;
      min-width: 190px;
      padding: 12px 16px;
    }

    .bar {
      display: block;
      width: 100%;
      height: 6px;
      margin: 4px 0 2px;
      border-radius: 3px;
      background: #e2e8f0;

      span {
        display: block;
        height: 100%;
        border-radius: 3px;
        background: #16a34a;
      }
    }

    .card-dues .card-label {
      max-width: 210px;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .tag {
      position: absolute;
      z-index: 1;
      padding: 4px 10px;
      border-radius: 8px;
      background: #15803d;
      box-shadow: 0 6px 16px -4px rgb(15 23 42 / 0.6);
      color: #fff;
      font: 600 0.8125rem / 1.4 var(--landing-text, sans-serif);
      white-space: nowrap;
      pointer-events: none;
      translate: -50% -100%;
    }

    /* On the ground, over the drawing's long ground strip. */
    figcaption,
    .yours {
      position: relative;
    }

    figcaption {
      margin-top: 10px;
      color: #c3cfe6;
      font: var(--mat-sys-body-small);
      text-align: center;
    }

    /* See your society: two boxes that redraw the picture. */
    .yours {
      display: grid;
      grid-template-columns: minmax(0, 1fr) 112px;
      gap: 4px 12px;
      margin-top: 14px;
    }

    .yours label {
      display: grid;
      gap: 4px;
      color: #fff;
      font: 500 0.875rem / 1.4 var(--landing-text, sans-serif);
    }

    .yours input {
      box-sizing: border-box;
      width: 100%;
      height: 44px;
      padding: 0 12px;
      border: 1px solid #7f93bb;
      border-radius: 8px;
      background: #13294b;
      color: inherit;
      /* 16px, so phones don't zoom in on focus. */
      font: 400 1rem / 1.4 var(--landing-text, sans-serif);

      &::placeholder {
        color: #b3c1dd;
        opacity: 1;
      }

      &:focus-visible {
        border-color: #f59e0b;
        outline: 2px solid #f59e0b;
        outline-offset: 0;
      }

      &[aria-invalid='true'] {
        border-color: #ffb4ab;
      }
    }

    .flats-error {
      grid-column: 1 / -1;
      margin: 0;
      color: #ffb4ab;
      font: var(--mat-sys-body-small);
      text-align: end;
    }

    /* The lights come on one flat after another and the card rises in, once, when motion is allowed. */
    @media (prefers-reduced-motion: no-preference) {
      .lit {
        animation: light-up 500ms ease-out both;
        animation-delay: calc(200ms + var(--d, 0ms));
      }

      /* On quickly under the pointer, off slowly together. */
      .late {
        transition: opacity 700ms ease-out;
      }

      .late.on {
        transition-duration: 180ms;
      }

      .bar span {
        transition: width 300ms ease-out;
      }

      .card {
        animation: rise 600ms cubic-bezier(0.2, 0.8, 0.2, 1) both;
      }

      .card-dues {
        animation-delay: 500ms;
      }
    }

    @media (prefers-reduced-motion: no-preference) {
      .tag {
        animation: rise 260ms ease-out both;
      }
    }

    @keyframes light-up {
      from {
        opacity: 0;
      }
    }

    @keyframes rise {
      from {
        opacity: 0;
        translate: 0 12px;
      }
    }

    @media (max-width: 599.98px) {
      .card {
        scale: 0.82;
        transform-origin: top right;
      }
    }
  `,
})
export class HeroBuilding {
  protected readonly wingWidth = WING_WIDTH;
  protected readonly stiltTop = STILT_TOP;
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  protected readonly minFlats = MIN_FLATS;
  protected readonly maxFlats = MAX_FLATS;
  /** What the visitor typed about their own society. It stays on this page: nothing is stored or sent. */
  protected readonly typedName = signal('');
  protected readonly typedFlats = signal('');
  private readonly flats = computed(() => {
    const n = Number(this.typedFlats());
    return Number.isInteger(n) && n >= MIN_FLATS && n <= MAX_FLATS ? n : null;
  });
  protected readonly flatsWrong = computed(() => !!this.typedFlats() && this.flats() === null);
  /** The picture is the visitor's society once they have given a name or a flat count. */
  protected readonly mine = computed(() => !!this.typedName().trim() || this.flats() !== null);
  protected readonly name = computed(() =>
    this.mine() ? this.typedName().trim() || 'Your society' : 'Green Valley',
  );
  protected readonly board = computed(() => boardLines(this.name()));

  protected readonly total = computed(() => this.flats() ?? SAMPLE_FLATS);
  /** Very large societies are drawn with fewer windows than flats. */
  protected readonly drawn = computed(() => Math.min(this.total(), MAX_WINDOWS));
  protected readonly dense = computed(() => this.drawn() > 80);
  protected readonly wings = computed(() => drawWings(this.drawn()));
  /** Every society takes about the same time to light up. */
  protected readonly lightStep = computed(() => Math.min(22, 1200 / this.drawn()));
  /** Paid before the visitor lights any: counted from the windows, scaled up when not all are drawn. */
  protected readonly paid = computed(() => {
    const lit = this.wings()
      .flatMap((w) => w.windows)
      .filter((win) => win.paid).length;
    return Math.round((lit / this.drawn()) * this.total());
  });
  /** The dark flats the visitor has lit. */
  protected readonly paidNow = signal<ReadonlySet<string>>(new Set());
  /** The flat under the pointer, for its tag. */
  protected readonly pointed = signal<Win | null>(null);
  protected readonly paidCount = computed(() => this.paid() + this.paidNow().size);
  protected readonly collected = computed(() => (this.paidCount() * BILL).toLocaleString('en-IN'));
  /** 'wait' while the 3D society loads; 'flat' is the drawing, for browsers that can't show it. */
  protected readonly view = signal<'flat' | 'wait' | 'solid'>(canShowSolid() ? 'wait' : 'flat');
  private society: SocietyScene | null = null;
  protected readonly tagPlace = computed(() => {
    const win = this.pointed();
    const solid = win && this.view() === 'solid' ? this.society?.tagPlace(win.flat) : null;
    return solid ?? { x: ((win?.cx ?? 0) / 560) * 100, y: (((win?.y ?? 0) - 6) / 430) * 100 };
  });
  private readonly world = viewChild.required<ElementRef<HTMLCanvasElement>>('world');
  private readonly scene = viewChild.required<ElementRef<HTMLElement>>('scene');
  private readonly glow = viewChild.required<ElementRef<HTMLElement>>('glow');
  private readonly torch = viewChild.required<ElementRef<SVGCircleElement>>('torch');
  private resetTimer: ReturnType<typeof setTimeout> | undefined;
  private showTimer: ReturnType<typeof setTimeout> | undefined;
  protected readonly pillars = [6, 54, 106, 154];
  protected readonly trees = [
    { x: 40, r: 24, trunk: 20 },
    { x: 534, r: 20, trunk: 18 },
    { x: 226, r: 12, trunk: 10 },
  ];
  /** [x, y, r] */
  protected readonly stars = [
    [40, 40, 1.2],
    [110, 24, 0.9],
    [180, 60, 1],
    [260, 30, 1.3],
    [330, 70, 0.8],
    [390, 22, 1],
    [520, 130, 1.1],
    [60, 120, 0.8],
    // Past the drawing, over the rest of the hero.
    [-60, 60, 1.1],
    [-130, 10, 0.9],
    [-210, 90, 1],
    [-300, 30, 1.3],
    [-390, 110, 0.8],
    [-470, 20, 1],
    [-560, 80, 1.2],
    [-680, 40, 0.9],
    [-800, 100, 1.1],
    [620, 30, 1],
    [690, 110, 1.2],
    [780, 60, 0.9],
    [900, 20, 1.1],
  ];
  /** [x, top, width] of the buildings far behind. */
  protected readonly skyline = [
    [0, 250, 50],
    [44, 280, 36],
    [196, 230, 40],
    [236, 270, 34],
    [500, 240, 60],
    [470, 290, 40],
    // Lower on the left, where the words are.
    [-70, 330, 58],
    [-128, 350, 40],
    [-200, 318, 50],
    [-270, 356, 62],
    [-340, 336, 44],
    [-420, 360, 70],
    [-500, 326, 48],
    [-580, 350, 60],
    [-670, 334, 56],
    [-760, 358, 70],
    [-860, 340, 60],
    [-960, 352, 70],
    [570, 270, 44],
    [622, 300, 56],
    [690, 256, 46],
    [744, 310, 64],
    [820, 280, 50],
    [880, 320, 70],
    [960, 290, 60],
  ];

  constructor() {
    this.destroyRef.onDestroy(() => {
      clearTimeout(this.resetTimer);
      this.endShow();
    });
    // Moved straight on the element, so following the mouse doesn't re-render the page.
    afterNextRender(() => {
      const scene = this.scene().nativeElement;
      const torch = this.torch().nativeElement;
      const passive = { passive: true };
      scene.addEventListener(
        'pointermove',
        (e) => {
          if (e.pointerType !== 'mouse') return;
          const box = scene.getBoundingClientRect();
          const scale = 560 / (box.width || 560);
          torch.setAttribute('cx', String((e.clientX - box.left) * scale));
          torch.setAttribute('cy', String((e.clientY - box.top) * scale));
          torch.classList.add('shown');
        },
        passive,
      );
      scene.addEventListener('pointerleave', () => torch.classList.remove('shown'), passive);
      const glow = this.glow().nativeElement;
      const hero = scene.closest<HTMLElement>('.hero') ?? scene;
      hero.addEventListener(
        'pointermove',
        (e) => {
          if (e.pointerType !== 'mouse') return;
          const box = hero.getBoundingClientRect();
          glow.style.transform = `translate(${e.clientX - box.left}px, ${e.clientY - box.top}px)`;
          glow.classList.add('shown');
        },
        passive,
      );
      hero.addEventListener('pointerleave', () => glow.classList.remove('shown'), passive);
      if (this.view() === 'wait') void this.showSolid(scene);
      else this.startShow();
    });
  }

  /** Loads the 3D society and keeps it in step; if anything fails, the drawing comes back. */
  private async showSolid(scene: HTMLElement): Promise<void> {
    const leaving = new AbortController();
    this.destroyRef.onDestroy(() => {
      leaving.abort();
      this.society?.dispose();
      this.society = null;
    });
    try {
      const { SocietyScene } = await import('./society-scene');
      // The gate board is drawn in the heading font.
      await document.fonts?.load("600 92px 'Anek Latin'").catch(() => null);
      if (leaving.signal.aborted) return;
      const canvas = this.world().nativeElement;
      const society = new SocietyScene(canvas, scene, !motionAllowed(), () => {
        this.view.set('solid');
        this.startShow();
      });
      this.society = society;
      effect(
        () => {
          society.setSociety(this.wings());
          society.setBoard(untracked(this.board));
        },
        { injector: this.injector },
      );
      effect(() => society.setBoard(this.board()), { injector: this.injector });
      effect(() => society.setLit(this.paidNow()), { injector: this.injector });

      const options = { passive: true, signal: leaving.signal };
      const point = (e: PointerEvent) => {
        const flat = society.flatAt(e.clientX, e.clientY);
        if (flat === (this.pointed()?.flat ?? null)) return;
        const win = this.wings()
          .flatMap((w) => w.windows)
          .find((w) => w.flat === flat);
        if (win) this.point(win);
        else this.unpoint(e);
      };
      scene.addEventListener('pointermove', (e) => e.pointerType === 'mouse' && point(e), options);
      scene.addEventListener('pointerdown', (e) => e.pointerType !== 'mouse' && point(e), options);
      scene.addEventListener('pointerleave', (e) => this.unpoint(e), options);
      // The torch reaches the whole hero, not only the towers.
      const hero = (canvas.offsetParent as HTMLElement | null) ?? scene;
      hero.addEventListener(
        'pointermove',
        (e) => e.pointerType === 'mouse' && society.aimTorch(e),
        options,
      );
      hero.addEventListener('pointerleave', () => society.aimTorch(null), options);
      canvas.addEventListener('webglcontextlost', () => this.view.set('flat'), options);
    } catch {
      this.society?.dispose();
      this.society = null;
      this.view.set('flat');
    }
  }

  /** A new flat count is a new building: whatever was lit by hand goes with the old one. */
  protected setFlats(value: string): void {
    clearTimeout(this.resetTimer);
    this.endShow();
    this.pointed.set(null);
    this.paidNow.set(new Set());
    this.typedFlats.set(value.trim());
  }

  protected point(win: Win): void {
    this.pointed.set(win);
    if (!win.paid && !this.paidNow().has(win.flat)) {
      this.paidNow.update((lit) => new Set(lit).add(win.flat));
    }
  }

  /** A tapped flat keeps its tag until the reset: the finger lifting isn't the visitor moving on. */
  protected unpoint(event: PointerEvent): void {
    if (event.pointerType !== 'touch') this.pointed.set(null);
  }

  protected stay(): void {
    clearTimeout(this.resetTimer);
    if (this.showTimer) this.pointed.set(null);
    this.endShow();
  }

  /** A few dark flats pay one after another, then it rests. The visitor's own hand ends it at once. */
  private startShow(): void {
    if (!motionAllowed()) return;
    let left = SHOW_FLATS;
    const next = () => {
      this.showTimer = setTimeout(() => {
        const box = this.scene().nativeElement.getBoundingClientRect();
        // Nobody is looking: wait.
        if (document.hidden || box.bottom < 0 || box.top > innerHeight) return next();
        // Not the lowest floors, where the tag would cover the society's name.
        const dark = this.wings()
          .flatMap((w) => w.windows)
          .filter((w) => !w.paid && w.floor > 2 && !this.paidNow().has(w.flat));
        if (!dark.length) return this.endShow();
        // By turns from both ends, so both wings get some.
        this.point(left % 2 ? dark[0] : dark[dark.length - 1]);
        left--;
        this.showTimer = setTimeout(() => {
          this.pointed.set(null);
          if (left) next();
          else this.endShow();
        }, SHOW_TAG_MS);
      }, SHOW_EVERY_MS - SHOW_TAG_MS);
    };
    next();
  }

  private endShow(): void {
    clearTimeout(this.showTimer);
    this.showTimer = undefined;
  }

  protected leave(event: PointerEvent): void {
    clearTimeout(this.resetTimer);
    this.resetTimer = setTimeout(
      () => {
        this.pointed.set(null);
        this.paidNow.set(new Set());
      },
      event.pointerType === 'touch' ? RESET_TOUCH_MS : RESET_MS,
    );
  }

  /** The tower's side wall, going back and up from its right edge. */
  protected sidePoints(w: Wing): string {
    const r = w.x + WING_WIDTH;
    return `${r},${w.top} ${r + DEPTH},${w.top - 12} ${r + DEPTH},${STILT_TOP - 12} ${r},${STILT_TOP}`;
  }

  /** The roof, seen from just above. */
  protected roofPoints(w: Wing): string {
    const r = w.x + WING_WIDTH;
    return `${w.x},${w.top} ${w.x + DEPTH},${w.top - 12} ${r + DEPTH},${w.top - 12} ${r},${w.top}`;
  }
}
