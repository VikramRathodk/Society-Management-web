import {
  ACESFilmicToneMapping,
  AdditiveBlending,
  BoxGeometry,
  BufferGeometry,
  CanvasTexture,
  Color,
  CylinderGeometry,
  DataTexture,
  DirectionalLight,
  DoubleSide,
  EquirectangularReflectionMapping,
  ExtrudeGeometry,
  Fog,
  Group,
  HalfFloatType,
  HemisphereLight,
  InstancedMesh,
  Material,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  NearestFilter,
  PCFShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  PointLight,
  Quaternion,
  Raycaster,
  RedFormat,
  RepeatWrapping,
  Scene,
  ShaderMaterial,
  Shape,
  SphereGeometry,
  SRGBColorSpace,
  Texture,
  Vector2,
  Vector3,
  WebGLRenderer,
  WebGLRenderTarget,
} from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';

/** One flat of the scene, placed by floor (from 1) and by position along the front (from 0). */
export interface SceneFlat {
  flat: string;
  floor: number;
  col: number;
  paid: boolean;
  /** Order in which the lights come on. */
  order: number;
}

export interface SceneWing {
  name: string;
  perFloor: number;
  windows: SceneFlat[];
}

// Metres.
const CELL = 4;
const FLOOR = 3.05;
const STILT = 3.6;
const DEPTH = 11;
const GAP = 10;
/** The compound wall and gate stand this far in front of the towers. */
const GATE_Z = 13;
/** The name panel over the gate. */
const BOARD = { width: 11.5, height: 3 };
const EYE = 5.2;
/** The camera stands to the right, so each tower shows its side. */
const AZIMUTH = 0.36;
const HORIZON = '#3a405c';

type Paint = (c: CanvasRenderingContext2D, w: number, h: number) => void;

function paint(w: number, h: number, draw: Paint, repeat = false): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  draw(canvas.getContext('2d')!, w, h);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  if (repeat) texture.wrapS = texture.wrapT = RepeatWrapping;
  return texture;
}

/** The same "random" numbers every time, so the society doesn't change between visits. */
function dice(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

/** Painted plaster: fine grain, soft blotches and the faint rain streaks every such building has. */
const plaster: Paint = (c, w, h) => {
  const r = dice(7);
  c.fillStyle = '#d9d2c6';
  c.fillRect(0, 0, w, h);
  for (let i = 0; i < 90; i++) {
    const x = r() * w;
    const y = r() * h;
    const size = 20 + r() * 90;
    const g = c.createRadialGradient(x, y, 0, x, y, size);
    const tone = r() > 0.5 ? '255,250,240' : '110,100,90';
    g.addColorStop(0, `rgba(${tone},0.07)`);
    g.addColorStop(1, `rgba(${tone},0)`);
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
  }
  for (let i = 0; i < 46; i++) {
    const y = r() * h;
    const g = c.createLinearGradient(0, y, 0, y + 60 + r() * 160);
    g.addColorStop(0, 'rgba(70,64,60,0.13)');
    g.addColorStop(1, 'rgba(70,64,60,0)');
    c.fillStyle = g;
    c.fillRect(r() * w, y, 1 + r() * 5, 220);
  }
  for (let i = 0; i < 9000; i++) {
    c.fillStyle = r() > 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.05)';
    c.fillRect(r() * w, r() * h, 1, 1);
  }
};

/** Interlocking pavers, worn unevenly. */
const pavers: Paint = (c, w, h) => {
  const r = dice(11);
  c.fillStyle = '#4b4d55';
  c.fillRect(0, 0, w, h);
  for (let y = 0; y < 32; y++) {
    for (let x = -1; x < 16; x++) {
      const v = 70 + r() * 12;
      c.fillStyle = `rgb(${v},${v + 1},${v + 6})`;
      c.fillRect(x * 32 + (y % 2) * 16 + 1, y * 16 + 1, 30, 14);
    }
  }
};

/** A room seen through its window at night: a lit wall and ceiling, some furniture, drawn-back curtains. */
function room(kind: number): Paint {
  const looks = [
    { wall: '#ffc890', far: '#d98f45', curtain: '#a4502f' },
    { wall: '#ffdfc0', far: '#e0a968', curtain: '#c9b190' },
    { wall: '#fff1dc', far: '#d8b98f', curtain: '#5d7385' },
    { wall: '#ffbf80', far: '#c77c37', curtain: '#7c5a3a' },
  ];
  const look = looks[kind];
  return (c, w, h) => {
    const r = dice(kind * 31 + 5);
    const g = c.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, look.wall);
    g.addColorStop(0.55, look.wall);
    g.addColorStop(1, look.far);
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
    // The ceiling light, and what it falls on.
    const lamp = c.createRadialGradient(w * 0.52, h * 0.16, 0, w * 0.52, h * 0.16, w * 0.6);
    lamp.addColorStop(0, 'rgba(255,255,244,0.95)');
    lamp.addColorStop(0.16, 'rgba(255,248,225,0.5)');
    lamp.addColorStop(1, 'rgba(120,60,20,0.28)');
    c.fillStyle = lamp;
    c.fillRect(0, 0, w, h);
    // Furniture and a picture, as soft dark shapes.
    c.filter = 'blur(2px)';
    c.fillStyle = 'rgba(70,38,20,0.6)';
    if (kind % 2) {
      c.fillRect(w * 0.3, h * 0.74, w * 0.46, h * 0.26);
      c.fillRect(w * 0.26, h * 0.66, w * 0.1, h * 0.34);
    } else {
      c.fillRect(w * 0.58, h * 0.42, w * 0.2, h * 0.58);
      c.fillRect(w * 0.26, h * 0.8, w * 0.24, h * 0.2);
    }
    c.fillStyle = 'rgba(90,50,28,0.45)';
    c.fillRect(w * 0.34, h * 0.36, w * 0.16, h * 0.14);
    c.filter = 'none';
    // Curtains, in folds, lit from behind.
    const cover = [0.24, 0.3, 0.2, 0.34][kind];
    for (const side of [0, 1]) {
      for (let i = 0; i < 9; i++) {
        const fw = (w * cover) / 9;
        const x = side ? w - (i + 1) * fw : i * fw;
        c.globalAlpha = 0.86;
        c.fillStyle = look.curtain;
        c.fillRect(x, 0, fw + 1, h);
        c.globalAlpha = 0.18 + r() * 0.26;
        c.fillStyle = i % 2 ? '#fff0d0' : '#1c0f08';
        c.fillRect(x, 0, fw * 0.6, h);
      }
    }
    c.globalAlpha = 1;
  };
}

const halo: Paint = (c, w, h) => {
  const g = c.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.35, 'rgba(255,255,255,0.38)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  c.fillStyle = g;
  c.fillRect(0, 0, w, h);
};

const leaves: Paint = (c, w, h) => {
  const r = dice(3);
  for (let i = 0; i < 70; i++) {
    const a = r() * Math.PI * 2;
    const d = Math.sqrt(r()) * w * 0.42;
    c.save();
    c.translate(w / 2 + Math.cos(a) * d, h / 2 + Math.sin(a) * d);
    c.rotate(r() * Math.PI * 2);
    const v = 0.55 + r() * 0.45;
    c.fillStyle = `rgb(${104 * v},${146 * v},${74 * v})`;
    c.beginPath();
    c.ellipse(0, 0, w * 0.075, w * 0.03, 0, 0, Math.PI * 2);
    c.fill();
    c.restore();
  }
};

/** The city behind: mostly dark, a few windows still lit. */
const city: Paint = (c, w, h) => {
  const r = dice(23);
  // Hazier towards the ground, as distance is.
  const haze = c.createLinearGradient(0, 0, 0, h);
  haze.addColorStop(0, '#1b2238');
  haze.addColorStop(1, '#2f3650');
  c.fillStyle = haze;
  c.fillRect(0, 0, w, h);
  for (let y = 0; y < 24; y++) {
    for (let x = 0; x < 12; x++) {
      const lit = r();
      c.fillStyle = lit > 0.9 ? '#a98556' : lit > 0.86 ? '#6d7aa3' : '#161c30';
      c.fillRect(x * (w / 12) + 3, y * (h / 24) + 3, w / 12 - 7, h / 24 - 6);
    }
  }
};

/** Boxes of one material, gathered and then drawn in a single call. */
class Boxes {
  private readonly matrices: Matrix4[] = [];

  add(x: number, y: number, z: number, w: number, h: number, d: number): void {
    this.matrices.push(
      new Matrix4().compose(new Vector3(x, y, z), new Quaternion(), new Vector3(w, h, d)),
    );
  }

  build(material: Material, shadows = true): InstancedMesh {
    const mesh = new InstancedMesh(new BoxGeometry(1, 1, 1), material, this.matrices.length);
    this.matrices.forEach((m, i) => mesh.setMatrixAt(i, m));
    mesh.castShadow = shadows;
    mesh.receiveShadow = true;
    return mesh;
  }
}

/** A box whose texture keeps one real size on every side. */
function plasteredBox(w: number, h: number, d: number, size = 9): BoxGeometry {
  const g = new BoxGeometry(w, h, d);
  const uv = g.attributes['uv'];
  const sides = [
    [d, h],
    [d, h],
    [w, d],
    [w, d],
    [w, h],
    [w, h],
  ];
  sides.forEach(([u, v], side) => {
    for (let i = side * 4; i < side * 4 + 4; i++) {
      uv.setXY(i, (uv.getX(i) * u) / size, (uv.getY(i) * v) / size);
    }
  });
  return g;
}

/** What follows a flat's light: where it is drawn, and how bright it is now. */
interface Lamp {
  flat: SceneFlat;
  /** Slot in each of the meshes. */
  slot: number;
  kind: number;
  /** How bright this home keeps its lights. */
  strength: number;
  level: number;
  /** When it first comes on, in ms from the start. */
  at: number;
  middle: Vector3;
}

/**
 * The landing hero's society as a real 3D scene: two towers on stilts with balconies, the gate, the compound and
 * the city behind, at night. A lit window is a flat that has paid.
 *
 * Drawing it in full takes a plain laptop about 35 ms, too slow to follow a pointer, so that happens only for a new society or size, and
 * three times over: with every flat dark, with every flat lit, and with the torch on all of it. Each frame then
 * blends the three (light adds up, so the result is exact), flat by flat and around the pointer, which is
 * quick anywhere. And there is a frame only when something changes.
 */
export class SocietyScene {
  private readonly renderer: WebGLRenderer;
  /** The three pictures, and which flat each pixel shows. */
  private readonly dark = new WebGLRenderTarget(1, 1, { type: HalfFloatType, depthBuffer: false });
  private readonly bright = this.dark.clone();
  private readonly torchlit = this.dark.clone();
  private readonly smooth = new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples: 4 });
  private readonly whose = new WebGLRenderTarget(1, 1, {
    minFilter: NearestFilter,
    magFilter: NearestFilter,
  });
  /** Green where the sky shows, blue where leaves are. Small, so its edges are soft. */
  private readonly moves = new WebGLRenderTarget(1, 1);
  private readonly levels = new DataTexture(new Uint8Array(256), 256, 1, RedFormat);
  private readonly copy: ShaderMaterial;
  private readonly blend: ShaderMaterial;
  private readonly quad = new FullScreenQuad();
  /** Pictures still to make before the next frame can show; none while up to date. */
  private toMake: (() => void)[] = [];
  private waiting: ReturnType<typeof setTimeout> | undefined;
  /** The lights start from dark again with the next pictures. */
  private relight = true;
  private readonly bloom: UnrealBloomPass;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(30, 1, 5, 900);
  private readonly sky: ShaderMaterial;
  private readonly torch = new DirectionalLight('#ffe3ad', 0);
  private readonly moon = new DirectionalLight('#a9bfff', 1.5);
  private readonly textures: Texture[] = [];
  private readonly rooms: CanvasTexture[];
  private readonly materials;
  private readonly ray = new Raycaster();

  private society = new Group();
  private lamps: Lamp[] = [];
  private lampOf = new Map<string, Lamp>();
  private lampMeshes: InstancedMesh[] = [];
  private cells: InstancedMesh | null = null;
  private leaves: InstancedMesh | null = null;
  private skyMesh: Mesh | null = null;
  private idle: ReturnType<typeof setTimeout> | undefined;
  private boardTexture: CanvasTexture | null = null;
  private boardMesh: Mesh<PlaneGeometry, MeshBasicMaterial> | null = null;
  /** Lit by the visitor. */
  private extra: ReadonlySet<string> = new Set();

  private readonly target = new Vector3();
  private distance = 80;
  private size = { half: 22, top: 32 };
  private started = 0;
  private lastFrame = 0;
  private frame = 0;
  private visible = true;
  private readonly aim = { x: 0, y: 0, on: 0, wantX: 0, wantY: 0, want: 0 };
  private readonly watch: ResizeObserver;
  private readonly seen: IntersectionObserver;

  /**
   * @param canvas fills the hero
   * @param place the part of it the towers stand in
   * @param still no movement: the lights are on from the start
   * @param ready called once, when the first frame is on the canvas
   */
  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly place: HTMLElement,
    private readonly still: boolean,
    private ready: (() => void) | null,
  ) {
    this.renderer = new WebGLRenderer({
      canvas,
      powerPreference: 'low-power',
      failIfMajorPerformanceCaveat: true,
    });
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;
    // Only a new society moves anything that casts a shadow.
    this.renderer.shadowMap.autoUpdate = false;

    const keep = (t: CanvasTexture) => (this.textures.push(t), t);
    const wall = keep(paint(512, 512, plaster, true));
    const grain = keep(paint(512, 512, plaster, true));
    const floor = keep(paint(512, 512, pavers, true));
    floor.repeat.set(60, 60);
    const glow = keep(paint(128, 128, halo));
    const leaf = keep(paint(256, 256, leaves));
    const far = keep(paint(256, 512, city, true));
    this.rooms = [0, 1, 2, 3].map((k) => keep(paint(256, 256, room(k))));
    this.materials = {
      wall: new MeshStandardMaterial({
        map: wall,
        bumpMap: grain,
        bumpScale: 0.6,
        roughness: 0.92,
      }),
      accent: new MeshStandardMaterial({ map: wall, color: '#b5694a', roughness: 0.9 }),
      trim: new MeshStandardMaterial({ color: '#e6e0d5', roughness: 0.85 }),
      concrete: new MeshStandardMaterial({ map: wall, color: '#9a9ba0', roughness: 0.95 }),
      frame: new MeshStandardMaterial({ color: '#33373f', roughness: 0.45, metalness: 0.6 }),
      steel: new MeshStandardMaterial({ color: '#b9bec8', roughness: 0.3, metalness: 0.9 }),
      glass: new MeshStandardMaterial({
        color: '#9fc0cf',
        roughness: 0.08,
        metalness: 0.2,
        transparent: true,
        opacity: 0.26,
        depthWrite: false,
      }),
      darkGlass: new MeshStandardMaterial({ color: '#0d1424', roughness: 0.12, metalness: 0.5 }),
      tank: new MeshStandardMaterial({ color: '#15171c', roughness: 0.55 }),
      machine: new MeshStandardMaterial({ color: '#d5d7d8', roughness: 0.6 }),
      ground: new MeshStandardMaterial({
        map: floor,
        color: '#9c8f84',
        roughness: 1,
        envMapIntensity: 0.15,
      }),
      bark: new MeshStandardMaterial({ color: '#4d3b2e', roughness: 1 }),
      leaf: new MeshStandardMaterial({
        map: leaf,
        alphaTest: 0.45,
        side: DoubleSide,
        roughness: 0.9,
      }),
      tube: new MeshBasicMaterial({ color: new Color('#eef4ff').multiplyScalar(2.2) }),
      warm: new MeshBasicMaterial({ color: new Color('#ffc68c').multiplyScalar(2.4) }),
      // The logo's orange, deepened because the tone mapping pales bright colours.
      led: new MeshBasicMaterial({ color: new Color('#f57c00').multiplyScalar(1.25) }),
      red: new MeshBasicMaterial({ color: new Color('#ff3b2b').multiplyScalar(2) }),
      halo: new MeshBasicMaterial({
        map: glow,
        color: '#ffffff',
        transparent: true,
        blending: AdditiveBlending,
        depthWrite: false,
      }),
      city: new MeshBasicMaterial({ map: far }),
      /** Paints each flat's number; see whose. */
      number: new MeshBasicMaterial({ fog: false, toneMapped: false }),
      /** For the picture of what moves; see moves. */
      solid: new MeshBasicMaterial({ color: '#000000', fog: false, toneMapped: false }),
      leafMask: new MeshBasicMaterial({
        map: leaf,
        color: new Color(0, 0, 30),
        alphaTest: 0.5,
        side: DoubleSide,
        fog: false,
        toneMapped: false,
      }),
    };

    this.sky = this.makeSky();
    this.scene.fog = new Fog(HORIZON, 130, 420);
    this.scene.environment = this.makeSurroundings();
    this.scene.environmentIntensity = 0.55;
    this.scene.add(new HemisphereLight('#7f97d6', '#4a3a30', 1.0));
    this.moon.castShadow = true;
    this.moon.shadow.mapSize.set(2048, 2048);
    this.moon.shadow.bias = -0.0006;
    this.moon.shadow.normalBias = 0.05;
    this.scene.add(this.moon, this.moon.target, this.torch, this.torch.target, this.society);

    this.bloom = new UnrealBloomPass(new Vector2(1, 1), 0.3, 0.5, 0.95);
    this.copy = makeCopy();
    this.blend = makeBlend();
    Object.assign(this.blend.uniforms, {
      dark: { value: this.dark.texture },
      bright: { value: this.bright.texture },
      torchlit: { value: this.torchlit.texture },
      whose: { value: this.whose.texture },
      levels: { value: this.levels },
      moves: { value: this.moves.texture },
      moonAt: this.sky.uniforms['moonAt'],
      css: this.sky.uniforms['size'],
    });

    this.watch = new ResizeObserver(() => this.remake());
    this.watch.observe(canvas);
    this.watch.observe(place);
    this.seen = new IntersectionObserver(([e]) => {
      this.visible = e.isIntersecting;
      this.redraw();
    });
    this.seen.observe(canvas);
  }

  /** Builds the towers again for these flats; the lights come on from the ground up. */
  setSociety(wings: SceneWing[]): void {
    this.clearSociety();
    this.society = new Group();
    this.scene.add(this.society);
    const width = (w: SceneWing) => w.perFloor * CELL + 1.2;
    const floors = (w: SceneWing) => Math.ceil(w.windows.length / w.perFloor);
    const whole = wings.reduce((sum, w) => sum + width(w), 0) + GAP;
    const tallest = Math.max(...wings.map(floors));
    // Small societies are still seen from as far as the sample one, so small looks small.
    this.size = { half: Math.max(whole, 44) / 2, top: STILT + Math.max(tallest, 7) * FLOOR + 5 };

    let x = -whole / 2;
    const flats: { flat: SceneFlat; x: number; y: number; mirror: number; w: number }[] = [];
    for (const w of wings) {
      this.addTower(w, x + width(w) / 2, width(w), floors(w));
      for (const flat of w.windows) {
        flats.push({
          flat,
          x: x + 0.6 + (flat.col + 0.5) * CELL,
          y: STILT + (flat.floor - 1) * FLOOR,
          mirror: flat.col % 2 ? -1 : 1,
          w: width(w),
        });
      }
      x += width(w) + GAP;
    }
    this.addFlats(flats);
    const gateX = -whole / 2 + width(wings[0]) + GAP / 2;
    this.addCompound(gateX, whole);
    this.addCity();

    this.target.set(0, EYE, 0);
    this.distance = Math.max(this.size.half * 4.4, this.size.top * 3);
    this.moon.position.set(-46, 62, 58);
    const fog = this.scene.fog as Fog;
    fog.near = this.distance + 30;
    fog.far = this.distance + 330;
    const cam = this.moon.shadow.camera;
    const reach = Math.max(this.size.half + 14, this.size.top + 8);
    Object.assign(cam, {
      left: -reach,
      right: reach,
      top: reach,
      bottom: -reach,
      near: 1,
      far: 260,
    });
    cam.updateProjectionMatrix();
    this.renderer.shadowMap.needsUpdate = true;
    this.relight = true;
    this.remake();
  }

  /** The society's name over the gate: white letters on the towers' terracotta. */
  setBoard(lines: string[]): void {
    if (!this.boardMesh) return;
    this.boardTexture?.dispose();
    this.boardTexture = paint(1104, 288, (c, w, h) => {
      // Shaded by the canopy above, warmed by the strip of light below.
      const clay = c.createLinearGradient(0, 0, 0, h);
      clay.addColorStop(0, '#5e3022');
      clay.addColorStop(0.65, '#74402c');
      clay.addColorStop(1, '#925033');
      c.fillStyle = clay;
      c.fillRect(0, 0, w, h);
      // Joints between the cladding tiles.
      c.fillStyle = 'rgba(30, 12, 6, 0.22)';
      for (let y = h / 4; y < h; y += h / 4) c.fillRect(0, y - 1, w, 3);
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      const font = (size: number) => `600 ${size}px 'Anek Latin', sans-serif`;
      // A long name gets smaller letters, never squeezed ones.
      const full = lines.length > 1 ? 104 : 140;
      c.font = font(full);
      const widest = Math.max(...lines.map((line) => c.measureText(line).width));
      const size = Math.min(full, (full * (w - 90)) / widest);
      c.font = font(size);
      const put = () =>
        lines.forEach((line, i) =>
          c.fillText(line, w / 2, h / 2 + (i - (lines.length - 1) / 2) * size * 1.08 + size * 0.06),
        );
      c.fillStyle = '#ffffff';
      c.shadowColor = 'rgba(255, 205, 160, 0.45)';
      c.shadowBlur = 22;
      put();
      c.shadowColor = 'transparent';
      put();
    });
    this.boardMesh.material.map = this.boardTexture;
    this.boardMesh.material.needsUpdate = true;
    this.remake();
  }

  setLit(extra: ReadonlySet<string>): void {
    this.extra = extra;
    this.redraw();
  }

  /** Points the torch at this place in the window, or puts it out. */
  aimTorch(at: { clientX: number; clientY: number } | null): void {
    if (at) {
      const n = this.normal(at.clientX, at.clientY);
      this.aim.wantX = n.x;
      this.aim.wantY = n.y;
      if (!this.aim.on) Object.assign(this.aim, { x: n.x, y: n.y });
    }
    this.aim.want = at ? 1 : 0;
    this.redraw();
  }

  /** The flat drawn at this place in the window. */
  flatAt(clientX: number, clientY: number): string | null {
    if (!this.cells) return null;
    this.ray.setFromCamera(this.normal(clientX, clientY), this.camera);
    const hit = this.ray.intersectObject(this.cells)[0];
    return hit?.instanceId === undefined ? null : this.lamps[hit.instanceId].flat.flat;
  }

  /** Where a flat's tag goes, in % of the place the towers stand in. */
  tagPlace(flat: string): { x: number; y: number } | null {
    const lamp = this.lampOf.get(flat);
    if (!lamp) return null;
    const p = lamp.middle
      .clone()
      .setY(lamp.middle.y + 1.5)
      .project(this.camera);
    const canvas = this.canvas.getBoundingClientRect();
    const place = this.place.getBoundingClientRect();
    const left = canvas.left + ((p.x + 1) / 2) * canvas.width - place.left;
    const top = canvas.top + ((1 - p.y) / 2) * canvas.height - place.top;
    return { x: (left / place.width) * 100, y: (top / place.height) * 100 };
  }

  dispose(): void {
    cancelAnimationFrame(this.frame);
    clearTimeout(this.waiting);
    clearTimeout(this.idle);
    this.watch.disconnect();
    this.seen.disconnect();
    this.clearSociety();
    this.textures.forEach((t) => t.dispose());
    Object.values(this.materials).forEach((m) => m.dispose());
    this.sky.dispose();
    this.scene.environment?.dispose();
    this.moon.dispose();
    this.bloom.dispose();
    [this.dark, this.bright, this.torchlit, this.smooth, this.whose, this.moves].forEach((t) =>
      t.dispose(),
    );
    [this.levels, this.copy, this.blend, this.quad].forEach((t) => t.dispose());
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }

  // ---- Building ----

  private clearSociety(): void {
    this.scene.remove(this.society);
    const shared = new Set<Material>(Object.values(this.materials));
    this.society.traverse((o) => {
      if (!(o instanceof Mesh)) return;
      (o.geometry as BufferGeometry).dispose();
      if (o instanceof InstancedMesh) o.dispose();
      const material = o.material as Material;
      if (!shared.has(material)) material.dispose();
    });
    this.boardTexture?.dispose();
    this.boardTexture = null;
    this.boardMesh = null;
    this.lamps = [];
    this.lampOf.clear();
    this.lampMeshes = [];
    this.cells = null;
  }

  private mesh(
    geometry: BufferGeometry,
    material: Material,
    x: number,
    y: number,
    z: number,
  ): Mesh {
    const m = new Mesh(geometry, material);
    m.position.set(x, y, z);
    m.castShadow = m.receiveShadow = true;
    this.society.add(m);
    return m;
  }

  /** Everything of a tower that isn't a flat's own window or balcony. */
  private addTower(w: SceneWing, cx: number, width: number, floors: number): void {
    const m = this.materials;
    const height = floors * FLOOR;
    const top = STILT + height;
    this.mesh(plasteredBox(width, height, DEPTH), m.wall, cx, STILT + height / 2, -DEPTH / 2);

    const trim = new Boxes();
    const concrete = new Boxes();
    const accent = new Boxes();
    const dark = new Boxes();
    const frame = new Boxes();
    const lit = new Boxes();
    // The line of each floor slab, all the way round.
    for (let f = 0; f <= floors; f++) {
      trim.add(cx, STILT + f * FLOOR, -DEPTH / 2, width + 0.24, 0.26, DEPTH + 0.24);
    }
    // Painted bands up the front, between pairs of flats, and at the corners.
    for (let c = 0; c <= w.perFloor; c += 2) {
      accent.add(cx - width / 2 + 0.6 + c * CELL, STILT + height / 2, 0.16, 0.5, height, 0.5);
    }
    // The side wall: the staircase's tall window, and bathroom windows.
    for (const side of [-1, 1]) {
      const sx = cx + side * (width / 2 + 0.02);
      for (let f = 0; f < floors; f++) {
        const y = STILT + f * FLOOR + 1.6;
        lit.add(sx, y, -DEPTH / 2, 0.08, 1.5, 1.1);
        frame.add(sx, y, -DEPTH / 2, 0.14, 1.6, 0.07);
        for (const z of [-2.4, -8.8]) {
          dark.add(sx, y + 0.1, z, 0.1, 1.1, 1.0);
          trim.add(sx + side * 0.2, y + 0.78, z, 0.5, 0.09, 1.4);
        }
      }
      accent.add(sx, STILT + height / 2, -DEPTH / 2 - 0.95, 0.24, height, 0.35);
      accent.add(sx, STILT + height / 2, -DEPTH / 2 + 0.95, 0.24, height, 0.35);
    }
    // The roof: parapet, stair room, the concrete tank and two black plastic ones.
    const wallAt = (x: number, z: number, ww: number, d: number) =>
      trim.add(x, top + 0.6, z, ww, 1.1, d);
    wallAt(cx, 0, width + 0.2, 0.2);
    wallAt(cx, -DEPTH, width + 0.2, 0.2);
    wallAt(cx - width / 2, -DEPTH / 2, 0.2, DEPTH);
    wallAt(cx + width / 2, -DEPTH / 2, 0.2, DEPTH);
    concrete.add(cx + 1.5, top + 1.5, -DEPTH / 2 - 1, 5, 3, 4.4);
    trim.add(cx + 1.5, top + 3.1, -DEPTH / 2 - 1, 5.6, 0.22, 5);
    for (const dx of [-3.6, -5.5]) {
      if (cx + dx - 1 < cx - width / 2) continue;
      this.mesh(new CylinderGeometry(0.8, 0.85, 1.7, 20), m.tank, cx + dx, top + 1.5, -4);
      this.mesh(new CylinderGeometry(0.28, 0.5, 0.25, 16), m.tank, cx + dx, top + 2.45, -4);
    }
    this.mesh(new CylinderGeometry(0.03, 0.05, 2.6, 6), m.steel, cx + 3, top + 4.4, -5);
    this.mesh(new SphereGeometry(0.11, 10, 8), m.red, cx + 3, top + 5.75, -5).castShadow = false;

    // The stilt level: columns, a dark back wall, tube lights and parked cars.
    concrete.add(cx, STILT / 2, -DEPTH + 0.3, width, STILT, 0.3);
    for (let c = 0; c <= w.perFloor; c++) {
      for (const z of [-0.5, -5.5]) {
        concrete.add(cx - width / 2 + 0.6 + c * CELL, STILT / 2, z, 0.55, STILT, 0.7);
      }
    }
    const paint = ['#8d959f', '#6f1f22', '#e4e4e0', '#27456f', '#3b3d42'];
    for (let c = 0; c < w.perFloor; c++) {
      const x = cx - width / 2 + 0.6 + (c + 0.5) * CELL;
      if (c % 2 === 0) {
        const tube = new Boxes();
        tube.add(x + 1, STILT - 0.28, -3, 1.5, 0.07, 0.1);
        this.society.add(tube.build(m.tube, false));
      }
      if ((c + w.name.charCodeAt(0)) % 4 !== 3) {
        this.addCar(x, -3.4, paint[(c * 2 + w.name.charCodeAt(0)) % paint.length]);
      }
    }
    const bay = new PointLight('#e8efff', 60, 26, 1.8);
    bay.position.set(cx, STILT - 0.7, -2);
    this.society.add(bay);

    this.society.add(trim.build(m.trim), concrete.build(m.concrete), accent.build(m.accent));
    this.society.add(dark.build(m.darkGlass, false), frame.build(m.frame, false));
    this.society.add(
      lit.build(new MeshBasicMaterial({ color: new Color('#cfd8e6').multiplyScalar(0.34) }), false),
    );
    // Which wing it is, on the front of the parapet.
    const letter = paint2D(w.name);
    const plate = this.mesh(
      new PlaneGeometry(1.7, 1.7),
      new MeshBasicMaterial({ map: letter, transparent: true }),
      cx - width / 2 + 2.2,
      top + 1.95,
      0.15,
    );
    plate.castShadow = false;
    plate.addEventListener('removed', () => letter.dispose());
  }

  /** Each flat's balcony, glass door, window, shade and air conditioner, and the light behind them. */
  private addFlats(flats: { flat: SceneFlat; x: number; y: number; mirror: number }[]): void {
    const m = this.materials;
    const frame = new Boxes();
    const slab = new Boxes();
    const rail = new Boxes();
    const glass = new Boxes();
    const units = new Boxes();
    const fans: Matrix4[] = [];
    const pots: Matrix4[] = [];
    const cells = new Boxes();
    const r = dice(41);
    const count = flats.length;
    const plane = () => new PlaneGeometry(1, 1);
    // A mesh per kind of room for the doors and windows, then one for the light that spills on the walls.
    const roomMeshes = this.rooms.map(
      (map) => new InstancedMesh(plane(), new MeshBasicMaterial({ map }), count * 2),
    );
    const spill = new InstancedMesh(plane(), m.halo, count * 2);
    const at = (x: number, y: number, z: number, w: number, h: number) =>
      new Matrix4().compose(new Vector3(x, y, z), new Quaternion(), new Vector3(w, h, 1));
    const nowhere = new Matrix4().makeScale(0, 0, 0);

    flats.forEach(({ flat, x, y, mirror }, i) => {
      const doorX = x - 0.72 * mirror;
      const winX = x + 1.2 * mirror;
      const kind = Math.floor(r() * 4);
      const doorY = y + 0.13 + 1.15;
      const winY = y + 1.68;
      roomMeshes.forEach((mesh, k) => {
        mesh.setMatrixAt(i * 2, k === kind ? at(doorX, doorY, 0.05, 2.1, 2.25) : nowhere);
        mesh.setMatrixAt(i * 2 + 1, k === kind ? at(winX, winY, 0.05, 1.15, 1.3) : nowhere);
      });
      spill.setMatrixAt(i * 2, at(doorX, doorY - 0.1, 0.3, 4.2, 4));
      spill.setMatrixAt(i * 2 + 1, at(winX, winY, 0.12, 2.6, 2.7));

      const opening = (ox: number, oy: number, w: number, h: number) => {
        frame.add(ox, oy + h / 2, 0.08, w + 0.12, 0.08, 0.14);
        frame.add(ox, oy - h / 2, 0.08, w + 0.12, 0.08, 0.14);
        for (const sx of [-w / 2, 0, w / 2]) frame.add(ox + sx, oy, 0.08, 0.07, h, 0.12);
      };
      opening(doorX, doorY, 2.1, 2.25);
      opening(winX, winY, 1.15, 1.3);
      // The window's safety grill and the shade above it.
      for (const gy of [-0.35, 0, 0.35]) frame.add(winX, winY + gy, 0.16, 1.15, 0.025, 0.025);
      slab.add(winX, winY + 0.82, 0.32, 1.6, 0.09, 0.6);
      slab.add(winX, winY - 0.72, 0.12, 1.35, 0.08, 0.22);
      // The balcony: slab, glass front and sides, steel rail.
      slab.add(doorX, y + 0.04, 0.8, 2.55, 0.18, 1.6);
      glass.add(doorX, y + 0.62, 1.54, 2.45, 0.86, 0.03);
      for (const side of [-1, 1]) glass.add(doorX + side * 1.23, y + 0.62, 0.8, 0.03, 0.86, 1.45);
      rail.add(doorX, y + 1.09, 1.54, 2.55, 0.06, 0.07);
      for (const side of [-1, 1]) {
        rail.add(doorX + side * 1.23, y + 1.09, 0.8, 0.06, 0.06, 1.5);
        rail.add(doorX + side * 1.23, y + 0.6, 1.54, 0.05, 1, 0.05);
      }
      if (r() > 0.55) {
        units.add(winX, y + 0.48, 0.34, 0.85, 0.58, 0.34);
        fans.push(
          new Matrix4().compose(
            new Vector3(winX - 0.12, y + 0.48, 0.52),
            new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), Math.PI / 2),
            new Vector3(0.21, 0.02, 0.21),
          ),
        );
      }
      if (r() > 0.6) {
        for (let p = 0; p < 3; p++) {
          const s = 0.2 + r() * 0.16;
          pots.push(
            new Matrix4().compose(
              new Vector3(doorX - 0.9 + p * 0.42, y + 0.35 + s, 1.3),
              new Quaternion(),
              new Vector3(s, s * 1.3, s),
            ),
          );
        }
      }
      cells.add(x, y + FLOOR / 2, 0.75, CELL, FLOOR, 1.5);

      const lamp: Lamp = {
        flat,
        slot: i,
        kind,
        strength: 0.62 + r() * 0.5,
        level: 0,
        at: 300 + flat.order * Math.min(26, 1600 / count),
        middle: new Vector3(x, y + FLOOR / 2, 1),
      };
      this.lamps.push(lamp);
      this.lampOf.set(flat.flat, lamp);
    });

    this.lampMeshes = [...roomMeshes, spill];
    for (const mesh of this.lampMeshes) {
      for (let i = 0; i < count * 2; i++) mesh.setColorAt(i, new Color(0));
      mesh.frustumCulled = false;
      this.society.add(mesh);
    }
    spill.renderOrder = 2;

    const instanced = (g: BufferGeometry, material: Material, list: Matrix4[]) => {
      const mesh = new InstancedMesh(g, material, list.length);
      list.forEach((matrix, i) => mesh.setMatrixAt(i, matrix));
      this.society.add(mesh);
    };
    instanced(new CylinderGeometry(1, 1, 1, 18), m.tank, fans);
    instanced(new SphereGeometry(1, 8, 6), new MeshStandardMaterial({ color: '#3e6b35' }), pots);
    this.society.add(frame.build(m.frame, false), slab.build(m.trim), rail.build(m.steel, false));
    this.society.add(units.build(m.machine));
    const panes = glass.build(m.glass, false);
    panes.renderOrder = 3;
    this.society.add(panes);
    this.cells = cells.build(m.number, false);
    const id = new Color();
    this.lamps.forEach((_, i) => this.cells!.setColorAt(i, id.setRGB((i + 1) / 255, 0, 0)));
    this.cells.visible = false;
    this.society.add(this.cells);
  }

  /** The ground, compound wall, gate with its board, guard's cabin, trees and street lamps. */
  private addCompound(gateX: number, whole: number): void {
    const m = this.materials;
    const ground = this.mesh(new PlaneGeometry(900, 900), m.ground, 0, 0, 0);
    ground.rotation.x = -Math.PI / 2;
    ground.castShadow = false;

    const wall = new Boxes();
    const cap = new Boxes();
    const open = 6.4;
    const run = (from: number, to: number) => {
      wall.add((from + to) / 2, 0.75, GATE_Z, to - from, 1.5, 0.25);
      cap.add((from + to) / 2, 1.55, GATE_Z, to - from, 0.12, 0.42);
      for (let x = from; x <= to; x += 5) {
        wall.add(x, 0.95, GATE_Z, 0.5, 1.9, 0.5);
        cap.add(x, 1.95, GATE_Z, 0.62, 0.12, 0.62);
      }
    };
    run(-160, gateX - open);
    run(gateX + open, 160);

    // The entrance: piers in the towers' plaster with their brick band, a thin canopy across, and the
    // name panel set between them over a strip of light. Then the sliding gate, half open.
    const pier = new Boxes();
    const band = new Boxes();
    for (const side of [-1, 1]) {
      pier.add(gateX + side * open, 4.1, GATE_Z, 1.3, 8.2, 1.3);
      band.add(gateX + side * (open + 0.05), 4.1, GATE_Z + 0.62, 0.42, 8.2, 0.14);
    }
    cap.add(gateX, 8.36, GATE_Z + 0.2, 2 * open + 3, 0.32, 2.6);
    const beam = new Boxes();
    beam.add(gateX, 6.5, GATE_Z, 2 * open - 1.3, 3, 0.5);
    const strip = new Boxes();
    strip.add(gateX, 4.93, GATE_Z + 0.2, 2 * open - 1.3, 0.2, 0.2);
    this.society.add(pier.build(m.wall), band.build(m.accent), strip.build(m.led, false));
    const bars = new Boxes();
    for (let x = 0; x <= 5.4; x += 0.27)
      bars.add(gateX - open + 0.7 + x, 1.15, GATE_Z + 0.4, 0.05, 2, 0.05);
    for (const y of [0.2, 1.15, 2.15])
      bars.add(gateX - open + 3.4, y, GATE_Z + 0.4, 5.5, 0.08, 0.07);
    this.boardMesh = this.mesh(
      new PlaneGeometry(BOARD.width, BOARD.height),
      new MeshBasicMaterial(),
      gateX,
      6.5,
      GATE_Z + 0.27,
    ) as Mesh<PlaneGeometry, MeshBasicMaterial>;
    this.boardMesh.castShadow = false;

    // The guard's cabin, its light on.
    const cabinX = gateX + open + 2.4;
    wall.add(cabinX, 1.35, GATE_Z - 2.4, 2.6, 2.7, 2.4);
    cap.add(cabinX, 2.8, GATE_Z - 2.4, 3.3, 0.18, 3.1);
    const cabin = new Boxes();
    cabin.add(cabinX, 1.75, GATE_Z - 1.18, 1.6, 1, 0.06);
    this.society.add(cabin.build(m.warm, false));

    this.society.add(
      wall.build(m.concrete),
      cap.build(m.trim),
      beam.build(m.frame),
      bars.build(m.steel),
    );

    // What the strip throws on the drive and the piers. No lamp of its own: a glow would cover the name.
    for (const side of [-1, 1]) {
      const light = new PointLight('#ffb067', 38, 18, 1.8);
      light.position.set(gateX + side * 3.4, 4.5, GATE_Z + 1.8);
      this.society.add(light);
    }
    this.streetLamp(-whole / 2 - 9, GATE_Z + 3, true);
    this.streetLamp(whole / 2 + 7, GATE_Z + 3, true);

    const r = dice(77);
    const trees: [number, number, number, boolean][] = [
      [-whole / 2 - 5, 5, 1.15, false],
      [-whole / 2 - 14, 8, 1.3, false],
      [whole / 2 + 5, 6, 1.1, false],
      [whole / 2 + 13, 3, 1.35, false],
      [gateX - 3.6, 6.5, 0.75, true],
      [gateX + 3.9, 3.5, 0.75, true],
    ];
    for (let x = -whole / 2 - 26; x > -150; x -= 11) {
      trees.push([x + r() * 4, 4 + r() * 6, 0.9 + r() * 0.5, r() > 0.6]);
    }
    for (let x = whole / 2 + 24; x < 120; x += 12) trees.push([x + r() * 4, 6, 1.1, r() > 0.6]);
    this.addTrees(trees);
  }

  /** A small light with its glow; only the ones near the towers light what is around them. */
  private lampLight(x: number, y: number, z: number, power: number): void {
    const m = this.materials;
    this.mesh(new SphereGeometry(0.24, 14, 10), m.warm, x, y, z).castShadow = false;
    const glow = this.mesh(
      new PlaneGeometry(5, 5),
      new MeshBasicMaterial({
        map: m.halo.map,
        color: '#b8702f',
        transparent: true,
        blending: AdditiveBlending,
        depthWrite: false,
      }),
      x,
      y,
      z + 0.1,
    );
    glow.castShadow = false;
    glow.rotation.y = AZIMUTH;
    if (!power) return;
    const light = new PointLight('#ffb067', power, 30, 1.9);
    light.position.set(x, y, z + 0.4);
    this.society.add(light);
  }

  private streetLamp(x: number, z: number, lights: boolean): void {
    const m = this.materials;
    this.mesh(new CylinderGeometry(0.07, 0.11, 7, 8), m.frame, x, 3.5, z);
    const arm = new Boxes();
    arm.add(x + 0.7, 7, z, 1.5, 0.08, 0.1);
    this.society.add(arm.build(m.frame));
    this.lampLight(x + 1.4, 6.85, z, lights ? 130 : 0);
  }

  private addTrees(trees: [number, number, number, boolean][]): void {
    const r = dice(99);
    const cards: Matrix4[] = [];
    const tones: Color[] = [];
    for (const [x, z, size, slim] of trees) {
      const height = (slim ? 2 : 3.4) * size;
      this.mesh(
        new CylinderGeometry(0.1 * size, 0.2 * size, height + 1, 8),
        this.materials.bark,
        x,
        (height + 1) / 2,
        z,
      );
      const lobes = slim
        ? [[0, height + 2.6 * size, 0, 0.95 * size, 3.4 * size]]
        : Array.from({ length: 6 }, () => [
            (r() - 0.5) * 3.6 * size,
            height + (1 + r() * 2) * size,
            (r() - 0.5) * 3 * size,
            (1.3 + r() * 0.8) * size,
            (1.0 + r() * 0.6) * size,
          ]);
      for (const [lx, ly, lz, rx, ry] of lobes) {
        for (let i = 0; i < (slim ? 150 : 60); i++) {
          const dir = new Vector3(r() - 0.5, r() - 0.5, r() - 0.5).normalize();
          const reach = 0.6 + r() * 0.4;
          const s = (0.9 + r() * 0.6) * size * (slim ? 0.8 : 1);
          cards.push(
            new Matrix4().compose(
              new Vector3(
                x + lx + dir.x * rx * reach,
                ly + dir.y * ry * reach,
                z + lz + dir.z * rx * reach,
              ),
              new Quaternion().setFromUnitVectors(
                new Vector3(0, 0, 1),
                new Vector3(dir.x + r() - 0.5, dir.y + r() - 0.5, dir.z + r()).normalize(),
              ),
              new Vector3(s, s, s),
            ),
          );
          // Darker inside and underneath, as a crown is.
          tones.push(new Color().setScalar(0.45 + 0.35 * reach + dir.y * 0.25));
        }
      }
    }
    const mesh = new InstancedMesh(new PlaneGeometry(1, 1), this.materials.leaf, cards.length);
    this.leaves = mesh;
    cards.forEach((matrix, i) => {
      mesh.setMatrixAt(i, matrix);
      mesh.setColorAt(i, tones[i]);
    });
    mesh.castShadow = true;
    this.society.add(mesh);
  }

  /** A parked hatchback, nose out. */
  private addCar(x: number, z: number, color: string): void {
    const m = this.materials;
    const side = (points: [number, number][]) => {
      const s = new Shape();
      points.forEach(([px, py], i) => (i ? s.lineTo(px, py) : s.moveTo(px, py)));
      return s;
    };
    const car = new Group();
    const solid = (shape: Shape, width: number, material: Material) => {
      const g = new ExtrudeGeometry(shape, {
        depth: width,
        bevelEnabled: true,
        bevelSize: 0.07,
        bevelThickness: 0.07,
        bevelSegments: 2,
      });
      g.translate(0, 0, -width / 2);
      const mesh = new Mesh(g, material);
      mesh.castShadow = mesh.receiveShadow = true;
      car.add(mesh);
    };
    const body = new MeshStandardMaterial({ color, roughness: 0.28, metalness: 0.45 });
    solid(
      side([
        [-1.85, 0.35],
        [1.85, 0.35],
        [1.9, 0.72],
        [1.0, 0.92],
        [-1.8, 0.96],
      ]),
      1.5,
      body,
    );
    solid(
      side([
        [-1.7, 0.96],
        [0.95, 0.92],
        [0.3, 1.42],
        [-1.4, 1.46],
      ]),
      1.24,
      m.darkGlass,
    );
    for (const wx of [-1.2, 1.2]) {
      for (const wz of [-0.72, 0.72]) {
        const wheel = new Mesh(new CylinderGeometry(0.32, 0.32, 0.22, 16), m.tank);
        wheel.rotation.x = Math.PI / 2;
        wheel.position.set(wx, 0.32, wz);
        car.add(wheel);
      }
    }
    car.position.set(x, 0, z);
    car.rotation.y = -Math.PI / 2;
    this.society.add(car);
  }

  /** Towers far behind, fading into the evening. */
  private addCity(): void {
    const r = dice(5);
    for (let x = -330; x < 300; x += 17 + r() * 15) {
      const w = 14 + r() * 12;
      const h = 22 + r() * 40;
      const g = new BoxGeometry(w, h, 12);
      const uv = g.attributes['uv'];
      const shift = Math.floor(r() * 12) / 12;
      for (let i = 0; i < uv.count; i++)
        uv.setXY(i, uv.getX(i) * (w / 15) + shift, (uv.getY(i) * h) / 44);
      const far = this.mesh(g, this.materials.city, x, h / 2, -150 - r() * 110);
      far.castShadow = far.receiveShadow = false;
    }
  }

  // ---- Sky ----

  private makeSky(): ShaderMaterial {
    const material = new ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      uniforms: {
        size: { value: new Vector2(1, 1) },
        moonAt: { value: new Vector2(0, 0) },
        horizon: { value: 0.3 },
        glowAt: { value: 0.7 },
        low: { value: new Color(HORIZON) },
      },
      vertexShader: `
        varying vec2 at;
        void main() {
          at = uv;
          gl_Position = vec4(position.xy * 2.0, 1.0, 1.0);
        }`,
      fragmentShader: `
        uniform vec2 size;
        uniform vec2 moonAt;
        uniform float horizon;
        uniform float glowAt;
        uniform vec3 low;
        varying vec2 at;
        // Without sin(), whose rounding differs between chips and leaves seams in the clouds.
        float hash(vec2 p) {
          vec3 q = fract(vec3(p.xyx) * 0.1031);
          q += dot(q, q.yzx + 33.33);
          return fract((q.x + q.y) * q.z);
        }
        float noise(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x),
                     mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
        }
        float fbm(vec2 p) {
          float v = 0.0, a = 0.5;
          // Turned at every step, or the noise shows its grid.
          mat2 turn = mat2(0.80, 0.60, -0.60, 0.80);
          for (int i = 0; i < 5; i++) { v += a * noise(p); p = turn * p * 2.03 + 7.1; a *= 0.5; }
          return v;
        }
        void main() {
          vec2 px = at * size;
          float up = clamp((at.y - horizon) / (1.0 - horizon), 0.0, 1.0);
          vec3 high = vec3(0.004, 0.011, 0.040);
          vec3 mid = vec3(0.012, 0.035, 0.120);
          vec3 c = mix(low, mid, smoothstep(0.0, 0.45, up));
          c = mix(c, high, smoothstep(0.35, 1.0, up));
          // The last of the sunset, low behind the towers.
          float across = (at.x - glowAt) * size.x / size.y;
          c += vec3(0.62, 0.25, 0.08) * exp(-across * across * 1.6) * exp(-up * 5.5) * 0.55;
          // Thin cloud, lit from below and by the moon.
          float cloud = smoothstep(0.42, 0.98, fbm(vec2(px.x * 0.0030 + px.y * 0.0016, px.y * 0.0075)));
          float toMoon = distance(px, moonAt);
          c += cloud * (vec3(0.050, 0.050, 0.085) + vec3(0.12, 0.12, 0.13) * exp(-toMoon / 150.0));
          // Stars, fewer near the horizon.
          vec2 cell = floor(px / 46.0);
          float pick = hash(cell);
          vec2 star = (cell + 0.2 + 0.6 * vec2(hash(cell + 3.0), hash(cell + 9.0))) * 46.0;
          float twinkle = step(0.72, pick) * smoothstep(1.5, 0.2, distance(px, star));
          c += vec3(0.75, 0.82, 1.0) * twinkle * smoothstep(0.25, 0.8, up) * (1.0 - cloud);
          // The moon, with its seas and the haze around it.
          float r = 19.0;
          float disc = smoothstep(r + 0.8, r - 0.8, toMoon);
          float seas = 0.72 + 0.42 * fbm((px - moonAt) * 0.11 + 4.0);
          c = mix(c, vec3(1.30, 1.18, 0.95) * seas, disc);
          c += vec3(0.55, 0.60, 0.75) * (exp(-toMoon / 26.0) * 0.30 + exp(-toMoon / 110.0) * 0.12) * (1.0 - disc);
          gl_FragColor = vec4(c, 1.0);
        }`,
    });
    const quad = new Mesh(new PlaneGeometry(1, 1), material);
    quad.frustumCulled = false;
    quad.renderOrder = -10;
    this.scene.add(quad);
    this.skyMesh = quad;
    return material;
  }

  /** What glass and metal reflect: the evening sky above a dark ground. */
  private makeSurroundings(): Texture {
    const map = paint(256, 128, (c, w, h) => {
      const g = c.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, '#101c3c');
      g.addColorStop(0.42, '#3b4d85');
      g.addColorStop(0.5, '#a9744e');
      g.addColorStop(0.52, '#2a2830');
      g.addColorStop(1, '#17161b');
      c.fillStyle = g;
      c.fillRect(0, 0, w, h);
    });
    map.mapping = EquirectangularReflectionMapping;
    const maker = new PMREMGenerator(this.renderer);
    const made = maker.fromEquirectangular(map).texture;
    maker.dispose();
    map.dispose();
    return made;
  }

  // ---- Drawing ----

  private normal(clientX: number, clientY: number): Vector2 {
    const box = this.canvas.getBoundingClientRect();
    return new Vector2(
      ((clientX - box.left) / box.width) * 2 - 1,
      1 - ((clientY - box.top) / box.height) * 2,
    );
  }

  /**
   * Fits the towers into their place and lets the rest of the view fall around them. The camera looks level
   * and the picture is shifted instead, as a photographer of buildings does, so upright lines stay upright.
   */
  private resize(): void {
    const canvas = this.canvas.getBoundingClientRect();
    const place = this.place.getBoundingClientRect();
    if (!canvas.width || !canvas.height || !place.width) return;
    const small = canvas.width < 700;
    const ratio = Math.min(devicePixelRatio, small ? 2 : 1.5);
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(canvas.width, canvas.height, false);
    const [w, h] = [this.canvas.width, this.canvas.height];
    for (const t of [this.dark, this.bright, this.torchlit, this.smooth, this.whose])
      t.setSize(w, h);
    this.moves.setSize(Math.ceil(w / 4), Math.ceil(h / 4));
    this.bloom.setSize(w, h);
    this.blend.uniforms['sway'].value = this.still ? 0 : place.width * 0.0042 * ratio;
    this.blend.uniforms['size'].value.set(w, h);
    this.blend.uniforms['reach'].value = place.width * 0.24 * ratio;

    this.placeCamera();
    const { half, top } = this.size;
    let [l, r, b, t] = [Infinity, -Infinity, Infinity, -Infinity];
    for (const [x, y, z] of [
      [-half - 2, 0, GATE_Z],
      [half + 2, 0, GATE_Z],
      [-half, 0, -DEPTH],
      [half, 0, -DEPTH],
      [-half, top, 0],
      [half, top, 0],
      [half, top, -DEPTH],
    ]) {
      const p = new Vector3(x, y, z).applyMatrix4(this.camera.matrixWorldInverse);
      l = Math.min(l, p.x / -p.z);
      r = Math.max(r, p.x / -p.z);
      b = Math.min(b, p.y / -p.z);
      t = Math.max(t, p.y / -p.z);
    }
    // Pixels for each unit of the view at distance 1, then the whole canvas in those units.
    const scale = 1.06 * Math.min(place.width / (r - l), place.height / (t - b));
    const midX = place.left + place.width / 2 - canvas.left;
    const baseY = place.bottom - canvas.top;
    const left = (l + r) / 2 - midX / scale;
    const upper = b + baseY / scale;
    const { near, far } = this.camera;
    this.camera.projectionMatrix.makePerspective(
      left * near,
      (left + canvas.width / scale) * near,
      upper * near,
      (upper - canvas.height / scale) * near,
      near,
      far,
    );
    this.camera.projectionMatrixInverse.copy(this.camera.projectionMatrix).invert();

    const u = this.sky.uniforms;
    u['size'].value.set(canvas.width, canvas.height);
    u['horizon'].value = 1 - (upper * scale) / canvas.height;
    u['glowAt'].value = midX / canvas.width;
    u['moonAt'].value.set(
      place.left - canvas.left + place.width * (small ? 0.3 : 0.5),
      canvas.height - (place.top - canvas.top + place.height * 0.07),
    );
  }

  private placeCamera(): void {
    this.camera.position.set(
      this.target.x + Math.sin(AZIMUTH) * this.distance,
      EYE,
      this.target.z + Math.cos(AZIMUTH) * this.distance,
    );
    this.camera.lookAt(this.target);
    this.camera.updateMatrixWorld();
  }

  /** Every flat's light on (at its own strength) or off, for a picture. */
  private lightAll(on: boolean): void {
    this.lamps.forEach((lamp) => this.shine(lamp, on));
    this.lampMeshes.forEach((m) => (m.instanceColor!.needsUpdate = true));
  }

  private shine(lamp: Lamp, lit: boolean): void {
    const on = lit ? lamp.strength : 0;
    // Dark rooms keep a little of the evening, so the curtains can still be made out.
    const inside = new Color(0.04 + on * 1.3, 0.052 + on * 1.14, 0.085 + on * 0.9);
    this.lampMeshes[lamp.kind].setColorAt(lamp.slot * 2, inside);
    this.lampMeshes[lamp.kind].setColorAt(lamp.slot * 2 + 1, inside);
    const spill = new Color(0.27, 0.145, 0.055).multiplyScalar(on);
    const last = this.lampMeshes[this.lampMeshes.length - 1];
    last.setColorAt(lamp.slot * 2, spill);
    last.setColorAt(lamp.slot * 2 + 1, spill);
  }

  /** Makes the pictures again, once changes have stopped for a moment (typing, or dragging the window). */
  private remake(): void {
    clearTimeout(this.waiting);
    this.waiting = setTimeout(
      () => {
        if (!this.lamps.length) return;
        // One a frame, so the page keeps answering in between.
        this.toMake = [
          () => {
            this.resize();
            this.lightAll(false);
            this.picture(this.dark);
          },
          () => {
            this.lightAll(true);
            this.picture(this.bright);
          },
          () => {
            this.lightAll(false);
            this.torch.position.copy(this.camera.position);
            this.torch.target.position.copy(this.target);
            this.torch.target.updateMatrixWorld();
            this.torch.intensity = 5;
            this.picture(this.torchlit);
            this.torch.intensity = 0;
          },
          () => {
            this.number();
            this.markMoving();
          },
        ];
        this.redraw();
      },
      this.ready ? 0 : 220,
    );
  }

  /** The whole scene, in full light range, with the glow around what is bright. */
  private picture(into: WebGLRenderTarget): void {
    this.renderer.setRenderTarget(this.smooth);
    this.renderer.render(this.scene, this.camera);
    this.copy.uniforms['from'].value = this.smooth.texture;
    this.quad.material = this.copy;
    this.renderer.setRenderTarget(into);
    this.quad.render(this.renderer);
    this.bloom.render(this.renderer, into, into, 0, false);
    this.renderer.setRenderTarget(null);
  }

  /** Which flat is at each pixel. */
  private number(): void {
    const cells = this.cells!;
    const alone = new Scene();
    alone.add(cells);
    cells.visible = true;
    this.renderer.setRenderTarget(this.whose);
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.render(alone, this.camera);
    this.renderer.setRenderTarget(null);
    cells.visible = false;
    this.society.add(cells);
  }

  /** Where the sky and the leaves are, for the wind and the stars. */
  private markMoving(): void {
    const { leaves, skyMesh } = this;
    if (this.still || !leaves || !skyMesh) return;
    leaves.visible = skyMesh.visible = false;
    this.scene.overrideMaterial = this.materials.solid;
    this.renderer.setRenderTarget(this.moves);
    this.renderer.setClearColor(0x00ff00, 1);
    this.renderer.render(this.scene, this.camera);
    this.scene.overrideMaterial = null;
    leaves.visible = skyMesh.visible = true;

    // The leaves over that, behind whatever stands in front of them.
    const alone = new Scene();
    const parent = leaves.parent!;
    const own = leaves.material;
    alone.add(leaves);
    leaves.material = this.materials.leafMask;
    this.renderer.autoClear = false;
    this.renderer.render(alone, this.camera);
    this.renderer.autoClear = true;
    leaves.material = own;
    parent.add(leaves);
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.setRenderTarget(null);
  }

  private redraw(): void {
    if (!this.frame && this.visible) this.frame = requestAnimationFrame(this.draw);
  }

  private readonly draw = (now: number): void => {
    this.frame = 0;
    clearTimeout(this.idle);
    if (!this.lamps.length) return;
    const make = this.toMake.shift();
    if (make) {
      make();
      if (!this.toMake.length && this.relight) {
        this.relight = false;
        // The first society takes over from its picture, so it comes with its lights on. Later ones light
        // up in turn.
        this.started = this.ready ? -1e9 : 0;
        this.lamps.forEach((l) => (l.level = this.ready && l.flat.paid ? 1 : 0));
      }
      // The last frame stays up until all of them are new.
      return this.redraw();
    }
    this.started ||= now;
    const passed = Math.min(now - this.lastFrame, 50);
    this.lastFrame = now;
    let moving = false;

    for (const lamp of this.lamps) {
      const on = lamp.flat.paid
        ? this.still || now - this.started >= lamp.at
        : this.extra.has(lamp.flat.flat);
      const want = on ? 1 : 0;
      if (lamp.flat.paid && !on) moving = true;
      if (lamp.level === want) continue;
      const step = this.still ? 1 : passed / (on ? 240 : 650);
      lamp.level = on ? Math.min(1, lamp.level + step) : Math.max(0, lamp.level - step);
      moving = true;
    }
    // Slot 0 is everything that isn't a flat: lit as much as the society is on the whole.
    const data = this.levels.image.data as Uint8Array;
    let sum = 0;
    for (const lamp of this.lamps) {
      data[lamp.slot + 1] = lamp.level * 255;
      sum += lamp.level;
    }
    data[0] = (sum / this.lamps.length) * 255;
    this.levels.needsUpdate = true;

    const aim = this.aim;
    const ease = this.still ? 1 : 1 - Math.pow(0.78, passed / 16.7);
    aim.x += (aim.wantX - aim.x) * ease;
    aim.y += (aim.wantY - aim.y) * ease;
    aim.on += (aim.want - aim.on) * ease;
    if (Math.abs(aim.want - aim.on) < 0.01) aim.on = aim.want;
    if (aim.on !== aim.want || Math.hypot(aim.wantX - aim.x, aim.wantY - aim.y) > 0.001)
      moving = true;
    const u = this.blend.uniforms;
    u['aim'].value.set((aim.x + 1) / 2, (aim.y + 1) / 2);
    u['torch'].value = aim.on;
    u['time'].value = this.still ? 0 : (now / 1000) % 3600;
    this.quad.material = this.blend;
    this.quad.render(this.renderer);
    if (this.ready) {
      this.ready();
      this.ready = null;
    }
    if (moving) this.redraw();
    // Wind and stars don't need every frame.
    else if (!this.still) this.idle = setTimeout(() => this.redraw(), 24);
  };
}

function makeCopy(): ShaderMaterial {
  return new ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    uniforms: { from: { value: null } },
    vertexShader: PLAIN,
    fragmentShader: `
      uniform sampler2D from;
      varying vec2 at;
      void main() { gl_FragColor = texture2D(from, at); }`,
  });
}

/** One frame: the dark picture, plus each flat's own light, plus the torch around the pointer. */
function makeBlend(): ShaderMaterial {
  return new ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    uniforms: {
      size: { value: new Vector2(1, 1) },
      aim: { value: new Vector2(0.5, 0.5) },
      torch: { value: 0 },
      reach: { value: 100 },
      time: { value: 0 },
      sway: { value: 0 },
    },
    vertexShader: PLAIN,
    fragmentShader: `
      uniform sampler2D dark;
      uniform sampler2D bright;
      uniform sampler2D torchlit;
      uniform sampler2D whose;
      uniform sampler2D levels;
      uniform vec2 size;
      uniform vec2 aim;
      uniform float torch;
      uniform float reach;
      uniform sampler2D moves;
      uniform vec2 css;
      uniform vec2 moonAt;
      uniform float time;
      uniform float sway;
      varying vec2 at;
      // The sky's own, so the stars are found where it drew them.
      float hash(vec2 p) {
        vec3 q = fract(vec3(p.xyx) * 0.1031);
        q += dot(q, q.yzx + 33.33);
        return fract((q.x + q.y) * q.z);
      }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x),
                   mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
      }
      float level(vec2 from, vec2 off) {
        float n = floor(texture2D(whose, from + off / size).r * 255.0 + 0.5);
        return texture2D(levels, vec2((n + 0.5) / 256.0, 0.5)).r;
      }
      void main() {
        vec2 px = at * css;
        // Leaves in a light wind that comes and goes.
        float gust = 0.6 + 0.4 * sin(time * 0.45 - px.x * 0.004);
        vec2 blow = vec2(
          sin(time * 1.3 - px.x * 0.02) + 0.55 * sin(time * 3.1 + px.x * 0.11 + px.y * 0.09),
          0.4 * sin(time * 2.3 + px.x * 0.08)) * gust * sway / size;
        float leafy = max(texture2D(moves, at).b, texture2D(moves, at + blow).b);
        vec2 p = at + blow * leafy;
        vec3 base = texture2D(dark, p).rgb;
        // Averaged over a few pixels, so a lit flat's glow has no hard edge on its neighbour.
        float on = (level(p, vec2(0.0)) * 2.0 + level(p, vec2(3.0, 0.0)) + level(p, vec2(-3.0, 0.0))
          + level(p, vec2(0.0, 3.0)) + level(p, vec2(0.0, -3.0))) / 6.0;
        vec3 c = base + max(texture2D(bright, p).rgb - base, 0.0) * on;
        if (torch > 0.0) {
          float d = distance(at * size, aim * size) / reach;
          float beam = exp(-d * d * 3.0) * 0.75 + smoothstep(1.0, 0.55, d) * 0.25;
          c += max(texture2D(torchlit, p).rgb - base, 0.0) * beam * torch;
        }
        float open = texture2D(moves, at).g * step(0.001, sway);
        if (open > 0.0) {
          vec2 cell = floor(px / 46.0);
          float pick = hash(cell);
          vec2 star = (cell + 0.2 + 0.6 * vec2(hash(cell + 3.0), hash(cell + 9.0))) * 46.0;
          float near = step(0.72, pick) * smoothstep(2.6, 0.6, distance(px, star));
          float flicker = 1.0 + 0.85 * sin(time * (0.7 + 2.2 * hash(cell + 5.0)) + pick * 90.0);
          // Thin haze going by, seen best where the moon lights it.
          float haze = smoothstep(0.35, 0.95,
            0.65 * noise(vec2(px.x * 0.007 - time * 0.07, px.y * 0.018))
            + 0.35 * noise(vec2(px.x * 0.019 - time * 0.11, px.y * 0.04 + 5.0)));
          float toMoon = distance(px, moonAt);
          // Only the star's own light flickers, never the sky behind it.
          vec3 behind = texture2D(dark, at + vec2(6.0, 0.0) / css).rgb;
          c += max(base - behind, 0.0) * (flicker - 1.0) * near * open * smoothstep(20.0, 26.0, toMoon);
          c *= 1.0 - 0.35 * haze * open * smoothstep(22.0, 18.0, toMoon);
          c += vec3(0.30, 0.31, 0.36) * haze * open * exp(-toMoon / 85.0) * 0.35;
        }
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        // A trace of grain, or the sky shows bands.
        gl_FragColor.rgb += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 200.0;
      }`,
  });
}

const PLAIN = `
  varying vec2 at;
  void main() {
    at = uv;
    gl_Position = vec4(position.xy, 1.0, 1.0);
  }`;

function paint2D(letter: string): CanvasTexture {
  return paint(128, 128, (c) => {
    c.fillStyle = '#f4efe4';
    c.font = "700 104px 'Anek Latin', sans-serif";
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(letter, 64, 72);
  });
}
