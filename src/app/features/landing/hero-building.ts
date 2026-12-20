import { ChangeDetectionStrategy, Component } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';

/** One window of the drawing: a flat, lit when its maintenance is paid. */
interface Win {
  x: number;
  y: number;
  paid: boolean;
  /** Order in which the windows light up as the page opens. */
  order: number;
}

/** A wing of the building: where it stands, how tall, and its windows. */
interface Wing {
  name: string;
  x: number;
  top: number;
  windows: Win[];
}

const PER_FLOOR = 4;
const WING_WIDTH = 168;
/** The side wall that gives each tower its depth. */
const DEPTH = 26;
/** Top of the stilt (parking) level; floors stack above it. */
const STILT_TOP = 372;
const FLOOR_HEIGHT = 38;
/** Flats (by position, wing A first) still to pay in the sample month. */
const UNPAID = new Set([3, 9, 14, 21, 26, 33, 38, 45, 50]);

function wing(name: string, x: number, floors: number, offset: number): Wing {
  const windows: Win[] = [];
  for (let floor = 1; floor <= floors; floor++) {
    const top = STILT_TOP - FLOOR_HEIGHT * floor;
    for (let i = 0; i < PER_FLOOR; i++) {
      const index = offset + (floor - 1) * PER_FLOOR + i;
      windows.push({
        x: x + 14 + i * 38,
        y: top + 10,
        paid: !UNPAID.has(index),
        // Both wings light up together, floor by floor from the bottom.
        order: (floor - 1) * PER_FLOOR * 2 + i + (offset ? PER_FLOOR : 0),
      });
    }
  }
  return { name, x, top: STILT_TOP - FLOOR_HEIGHT * floors, windows };
}

/**
 * The landing hero's picture: a housing society at dusk (two wings on stilts, the gate, water tanks on the
 * roof) where every lit window is a flat that has paid this month's maintenance, with three small cards
 * from the app over it. A sample society, said so in the caption; the windows light up in turn and the
 * cards rise in when motion is allowed.
 */
@Component({
  selector: 'app-hero-building',
  imports: [MatIconModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <figure class="art">
      <div class="scene">
        <svg
          viewBox="0 0 560 430"
          role="img"
          [attr.aria-label]="
            'A housing society at dusk with two wings, A and B. ' +
            paid +
            ' of ' +
            total +
            ' windows are lit: the flats that have paid this month.'
          "
        >
          <defs>
            <linearGradient id="hb-sky" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stop-color="#0b1a36" />
              <stop offset="0.6" stop-color="#1c3768" />
              <stop offset="1" stop-color="#3a4f86" />
            </linearGradient>
            <radialGradient id="hb-horizon" cx="0.5" cy="1" r="0.75">
              <stop offset="0" stop-color="#f6b26b" stop-opacity="0.45" />
              <stop offset="1" stop-color="#f6b26b" stop-opacity="0" />
            </radialGradient>
            <linearGradient id="hb-front" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stop-color="#34528c" />
              <stop offset="1" stop-color="#26406f" />
            </linearGradient>
            <linearGradient id="hb-side" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0" stop-color="#1b305a" />
              <stop offset="1" stop-color="#15274a" />
            </linearGradient>
            <filter id="hb-glow" x="-60%" y="-60%" width="220%" height="220%">
              <feGaussianBlur stdDeviation="5" />
            </filter>
          </defs>

          <!-- Sky, the last light on the horizon, the moon and a few stars. -->
          <rect width="560" height="430" fill="url(#hb-sky)" />
          <rect width="560" height="430" fill="url(#hb-horizon)" />
          <circle cx="470" cy="70" r="40" class="moon-halo" />
          <circle cx="470" cy="70" r="22" class="moon" />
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

          @for (w of wings; track w.name) {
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
              @for (win of w.windows; track win.order) {
                <rect
                  [attr.x]="win.x"
                  [attr.y]="win.y"
                  width="26"
                  height="20"
                  rx="2"
                  class="pane"
                />
                @if (win.paid) {
                  <g class="lit" [style.--d]="win.order * 22 + 'ms'">
                    <rect
                      [attr.x]="win.x - 2"
                      [attr.y]="win.y - 2"
                      width="30"
                      height="24"
                      rx="4"
                      class="glow"
                      filter="url(#hb-glow)"
                    />
                    <rect
                      [attr.x]="win.x"
                      [attr.y]="win.y"
                      width="26"
                      height="20"
                      rx="2"
                      class="light"
                    />
                    <rect
                      [attr.x]="win.x"
                      [attr.y]="win.y + 13"
                      width="26"
                      height="7"
                      rx="1"
                      class="sill-light"
                    />
                  </g>
                }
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
          <rect x="246" y="344" width="68" height="16" rx="3" class="board" />
          <text x="280" y="355.5" class="board-text">GREEN VALLEY</text>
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

          <!-- Ground. -->
          <rect y="418" width="560" height="12" class="ground" />
        </svg>

        <!-- Three cards from the app, over the scene. -->
        <div class="card card-dues" aria-hidden="true">
          <span class="card-label">December maintenance</span>
          <strong>{{ paid }} of {{ total }} flats paid</strong>
          <span class="bar"><span [style.width.%]="(paid / total) * 100"></span></span>
          <span class="card-sub">₹1,56,400 collected</span>
        </div>
        <div class="card card-gate" aria-hidden="true">
          <span class="icon gate"><mat-icon>door_front</mat-icon></span>
          <span class="card-text">
            <strong>Delivery at the gate</strong>
            <span class="card-sub">For B-304 · Approved</span>
          </span>
        </div>
        <div class="card card-receipt" aria-hidden="true">
          <span class="icon paid"><mat-icon>check</mat-icon></span>
          <span class="card-text">
            <strong>A-102 paid ₹3,400</strong>
            <span class="card-sub">By UPI · Receipt sent</span>
          </span>
        </div>
      </div>
      <figcaption>A sample society. Each lit window is a flat that has paid this month.</figcaption>
    </figure>
  `,
  styles: `
    :host {
      display: block;
    }

    .art {
      margin: 0;
    }

    .scene {
      position: relative;
      border-radius: 20px;
      box-shadow:
        0 2px 4px rgb(15 23 42 / 0.08),
        0 40px 80px -32px rgb(15 23 42 / 0.55);
    }

    svg {
      display: block;
      width: 100%;
      height: auto;
      border-radius: 20px;
    }

    .moon {
      fill: #fdf3d6;
    }

    .moon-halo {
      fill: #fdf3d6;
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
      fill: #ffcf6e;
    }

    .sill-light {
      fill: #f7b548;
    }

    .glow {
      fill: #ffbe4d;
      opacity: 0.55;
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

    .post,
    .board {
      fill: #0b1a36;
    }

    .board-text {
      fill: #ffcf6e;
      font: 600 7.5px var(--landing-text, sans-serif);
      letter-spacing: 0.08em;
      text-anchor: middle;
    }

    .cabin {
      fill: #26406f;
    }

    .lamp-pool {
      fill: #ffcf6e;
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

    /* Cards from the app. */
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
      top: -26px;
      left: -28px;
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

    .card-gate {
      top: 44%;
      right: -30px;
    }

    .card-receipt {
      bottom: 30px;
      left: -20px;
    }

    .card-text {
      display: flex;
      flex-direction: column;
    }

    .icon {
      display: grid;
      place-items: center;
      width: 32px;
      height: 32px;
      border-radius: 10px;

      mat-icon {
        width: 18px;
        height: 18px;
        font-size: 18px;
      }
    }

    .icon.gate {
      background: #e0e9ff;
      color: #1d4ed8;
    }

    .icon.paid {
      background: #dcfce7;
      color: #15803d;
    }

    figcaption {
      margin-top: 14px;
      color: var(--mat-sys-on-surface-variant);
      font: var(--mat-sys-body-small);
      text-align: center;
    }

    /* The lights come on one flat after another and the cards rise in, once, when motion is allowed. */
    @media (prefers-reduced-motion: no-preference) {
      .lit {
        animation: light-up 500ms ease-out both;
        animation-delay: calc(200ms + var(--d, 0ms));
      }

      .card {
        animation: rise 600ms cubic-bezier(0.2, 0.8, 0.2, 1) both;
      }

      .card-dues {
        animation-delay: 500ms;
      }

      .card-gate {
        animation-delay: 900ms;
      }

      .card-receipt {
        animation-delay: 1300ms;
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

    /* Where the page is narrower than the cards' overhang, they tuck inside the picture. */
    @media (max-width: 1199.98px) {
      .card-dues,
      .card-receipt {
        left: 14px;
      }

      .card-dues {
        top: 14px;
      }

      .card-gate {
        right: 14px;
      }
    }

    @media (max-width: 599.98px) {
      .card {
        scale: 0.82;
      }

      .card-dues {
        top: 8px;
        left: 6px;
        transform-origin: top left;
      }

      .card-gate {
        display: none;
      }

      .card-receipt {
        bottom: 10px;
        left: 6px;
        transform-origin: bottom left;
      }
    }
  `,
})
export class HeroBuilding {
  protected readonly wingWidth = WING_WIDTH;
  protected readonly stiltTop = STILT_TOP;
  protected readonly wings = [wing('A', 72, 7, 0), wing('B', 316, 6, 7 * PER_FLOOR)];
  protected readonly total = 13 * PER_FLOOR;
  protected readonly paid = this.total - UNPAID.size;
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
  ];
  /** [x, top, width] of the buildings far behind. */
  protected readonly skyline = [
    [0, 250, 50],
    [44, 280, 36],
    [196, 230, 40],
    [236, 270, 34],
    [500, 240, 60],
    [470, 290, 40],
  ];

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
