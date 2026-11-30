// The living fishtank: deep-water things with too many teeth and too much trailing behind them.
// Click a fish and it bites.

const TAU = Math.PI * 2;

interface Vec {
  x: number;
  y: number;
}

interface TendrilGroup {
  from: number; // where along the body the group starts, 0 (head) to 1 (tail)
  to: number;
  count: number;
  side: -1 | 0 | 1; // -1 back, 1 belly, 0 straight off the tail
  nodes: number;
  segLen: number; // in body units
  membrane: boolean;
  tip: boolean; // a glowing bead on the end
  hueShift: number;
}

interface Species {
  segs: number;
  segLen: number;
  width: (t: number) => number;
  jaw: number;
  teeth: number;
  toothLen: number;
  gape: number;
  speed: number;
  hue: number;
  eye: number;
  bodyAlpha: number;
  lure: boolean;
  groups: TendrilGroup[];
}

const g = (
  from: number,
  to: number,
  count: number,
  side: -1 | 0 | 1,
  nodes: number,
  segLen: number,
  membrane: boolean,
  tip = false,
  hueShift = 0,
): TendrilGroup => ({ from, to, count, side, nodes, segLen, membrane, tip, hueShift });

const SPECIES: Species[] = [
  // Angler: a mouth with a lamp on it.
  {
    segs: 10,
    segLen: 0.3,
    width: (t) => 0.8 * Math.pow(1 - t, 0.7) + 0.07,
    jaw: 1.0,
    teeth: 9,
    toothLen: 0.42,
    gape: 1.25,
    speed: 26,
    hue: 172,
    eye: 0.1,
    bodyAlpha: 0.95,
    lure: true,
    groups: [g(0.25, 0.8, 6, -1, 8, 0.15, true), g(0.3, 0.7, 4, 1, 9, 0.15, true), g(1, 1, 6, 0, 11, 0.16, true)],
  },
  // Viperfish: needles, a chin barbel and a long first fin ray.
  {
    segs: 26,
    segLen: 0.19,
    width: (t) => 0.3 * Math.pow(1 - t, 0.5) + 0.03,
    jaw: 0.85,
    teeth: 7,
    toothLen: 0.62,
    gape: 1.5,
    speed: 52,
    hue: 205,
    eye: 0.09,
    bodyAlpha: 0.95,
    lure: false,
    groups: [
      g(0.02, 0.02, 1, 1, 14, 0.14, false, true, -150),
      g(0.14, 0.14, 1, -1, 18, 0.15, false, true),
      g(0.5, 0.9, 5, -1, 6, 0.12, true),
      g(1, 1, 4, 0, 9, 0.14, true),
    ],
  },
  // Gulper: all mouth, then a whip.
  {
    segs: 42,
    segLen: 0.2,
    width: (t) => (t < 0.1 ? 0.55 : Math.max(0.025, 0.5 * Math.pow(1 - t, 3.2) + 0.025)),
    jaw: 1.5,
    teeth: 16,
    toothLen: 0.13,
    gape: 1.75,
    speed: 34,
    hue: 305,
    eye: 0.05,
    bodyAlpha: 0.96,
    lure: false,
    groups: [g(1, 1, 1, 0, 6, 0.1, false, true), g(0.12, 0.6, 7, -1, 6, 0.14, true), g(0.12, 0.3, 3, 1, 12, 0.15, false)],
  },
  // Ribbon: a long pale strap with a red crest that never stops moving.
  {
    segs: 46,
    segLen: 0.2,
    width: (t) => 0.27 * Math.pow(1 - t, 0.35) + 0.02,
    jaw: 0.5,
    teeth: 6,
    toothLen: 0.22,
    gape: 1.0,
    speed: 44,
    hue: 352,
    eye: 0.1,
    bodyAlpha: 0.9,
    lure: false,
    groups: [
      g(0.05, 0.97, 26, -1, 5, 0.14, true),
      g(0.01, 0.04, 4, -1, 18, 0.16, false, true),
      g(0.08, 0.1, 2, 1, 22, 0.16, false, true),
    ],
  },
  // Veil: mostly see-through, mostly trailing.
  {
    segs: 12,
    segLen: 0.28,
    width: (t) => 0.55 * Math.sin(Math.PI * (t * 0.78 + 0.22)) + 0.04,
    jaw: 0.6,
    teeth: 11,
    toothLen: 0.3,
    gape: 1.2,
    speed: 20,
    hue: 138,
    eye: 0.13,
    bodyAlpha: 0.55,
    lure: false,
    groups: [g(0.08, 0.92, 10, 1, 17, 0.17, true), g(0.2, 0.85, 6, -1, 9, 0.15, true), g(1, 1, 6, 0, 15, 0.17, true)],
  },
];

interface Tendril {
  nodes: Vec[];
  at: number; // spine index
  side: number;
  segLen: number;
  phase: number;
  bias: number;
  group: number;
  membrane: boolean;
  tip: boolean;
  hue: number;
}

interface Bite {
  t: number;
  x: number;
  y: number;
  snapped: boolean;
}

const canvas = document.createElement('canvas');
const app = document.querySelector<HTMLElement>('#app');
if (app === null) throw new Error('Missing #app in index.html');
app.append(canvas);
const maybeCtx = canvas.getContext('2d');
if (maybeCtx === null) throw new Error('No 2D canvas here');
const ctx: CanvasRenderingContext2D = maybeCtx;

let W = 0;
let H = 0;
let unit = 50; // one body unit of an average fish, in pixels
const mouse = { x: -9999, y: -9999, inside: false, lastMove: 0 };
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

const rand = (a: number, b: number): number => a + Math.random() * (b - a);
const at = <T>(list: T[], i: number): T => {
  const item = list[Math.max(0, Math.min(list.length - 1, i))];
  if (item === undefined) throw new Error('Empty list');
  return item;
};
const angleDiff = (a: number, b: number): number => {
  let d = (b - a) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  return d;
};

class Fish {
  sp: Species;
  size: number;
  spine: Vec[] = [];
  tendrils: Tendril[] = [];
  lure: Vec[] = [];
  angle: number;
  flip = 1;
  jaw = 0.12;
  bite: Bite | null = null;
  target: Vec;
  phase = rand(0, TAU);
  rest = 0;
  hunger = 0; // briefly faster after a bite

  constructor(sp: Species, size: number, x: number, y: number) {
    this.sp = sp;
    this.size = size;
    this.angle = Math.random() < 0.5 ? 0 : Math.PI;
    this.target = { x, y };
    const step = sp.segLen * size;
    for (let i = 0; i <= sp.segs; i++) {
      this.spine.push({ x: x - Math.cos(this.angle) * step * i, y });
    }
    sp.groups.forEach((group, gi) => {
      for (let k = 0; k < group.count; k++) {
        const f = group.count === 1 ? group.from : group.from + ((group.to - group.from) * k) / (group.count - 1);
        const index = Math.round(f * sp.segs);
        const anchor = at(this.spine, index);
        const nodes: Vec[] = [];
        for (let n = 0; n < group.nodes; n++) nodes.push({ x: anchor.x, y: anchor.y + n });
        this.tendrils.push({
          nodes,
          at: index,
          side: group.side,
          segLen: group.segLen * size * rand(0.85, 1.15),
          phase: rand(0, TAU),
          bias: group.side === 0 ? (group.count === 1 ? 0 : (k / (group.count - 1) - 0.5) * 2.4) : 0,
          group: gi,
          membrane: group.membrane,
          tip: group.tip,
          hue: sp.hue + group.hueShift,
        });
      }
    });
    if (sp.lure) for (let n = 0; n < 9; n++) this.lure.push({ x, y: y - n });
    this.pickTarget();
  }

  get head(): Vec {
    return at(this.spine, 0);
  }

  mouth(): Vec {
    const reach = this.sp.jaw * this.size * 0.75;
    return { x: this.head.x + Math.cos(this.angle) * reach, y: this.head.y + Math.sin(this.angle) * reach };
  }

  pickTarget(): void {
    const idle = mouse.inside && performance.now() - mouse.lastMove > 2500;
    if (idle && Math.random() < 0.55) {
      // Nothing has moved for a while. Go and look at it.
      this.target = { x: mouse.x + rand(-140, 140), y: mouse.y + rand(-110, 110) };
    } else {
      // Somewhere else, and not just across the middle where everyone meets.
      let x = W * rand(0.06, 0.94);
      if (Math.abs(x - this.head.x) < W * 0.25) x = W * rand(0.06, 0.94);
      this.target = { x, y: H * rand(0.1, 0.8) };
    }
    this.rest = rand(5, 11);
  }

  halfWidth(i: number): number {
    return this.sp.width(i / this.sp.segs) * this.size;
  }

  normal(i: number): Vec {
    const a = at(this.spine, i - 1);
    const b = at(this.spine, i + 1);
    const dx = a.x - b.x;
    const dy = a.y - b.y;
    const len = Math.hypot(dx, dy) || 1;
    return { x: -dy / len, y: dx / len };
  }

  update(dt: number, t: number): void {
    const sp = this.sp;
    const head = this.head;
    let speed = sp.speed * (this.size / 50) * (1 + this.hunger * 1.5);
    let turn = 1.1;
    let want: number;
    this.hunger = Math.max(0, this.hunger - dt * 0.5);

    if (this.bite !== null) {
      const bite = this.bite;
      bite.t += dt;
      const m = this.mouth();
      const dist = Math.hypot(bite.x - m.x, bite.y - m.y);
      want = Math.atan2(bite.y - head.y, bite.x - head.x);
      turn = 16;
      if (!bite.snapped) {
        this.jaw += (1 - this.jaw) * Math.min(1, dt * 22);
        speed = Math.min(dist * 9, 900);
        if ((bite.t > 0.16 && dist < sp.jaw * this.size * 0.5) || bite.t > 0.55) {
          bite.snapped = true;
          bite.t = 0;
          this.jaw = 0;
          chomp(m.x, m.y, this.angle, this.size * sp.jaw);
        }
      } else {
        // Chew, then lose interest.
        speed *= 0.3;
        turn = 2;
        this.jaw = 0.22 * Math.max(0, Math.sin(bite.t * 26)) * Math.max(0, 1 - bite.t / 0.6);
        if (bite.t > 0.7) {
          this.bite = null;
          this.hunger = 1;
          this.pickTarget();
        }
      }
    } else {
      this.rest -= dt;
      const dx = this.target.x - head.x;
      const dy = this.target.y - head.y;
      if (this.rest <= 0 || Math.hypot(dx, dy) < this.size * 1.5) this.pickTarget();
      want = Math.atan2(dy, dx);
      // Keep off the glass and out of the mud.
      const pad = this.size;
      if (head.y < pad) want = Math.PI / 2;
      else if (head.y > H - pad * 1.6) want = -Math.PI / 2;
      const breathing = 0.1 + 0.07 * Math.sin(t * 1.7 + this.phase);
      this.jaw += (breathing - this.jaw) * Math.min(1, dt * 5);
    }

    const diff = angleDiff(this.angle, want);
    this.angle += Math.max(-turn * dt, Math.min(turn * dt, diff));
    const wobble = this.bite === null ? Math.sin(t * (2.2 + sp.speed / 30) + this.phase) * 0.32 : 0;
    const heading = this.angle + wobble;
    head.x += Math.cos(heading) * speed * dt;
    head.y += Math.sin(heading) * speed * dt;

    const side = Math.cos(this.angle) >= 0 ? 1 : -1;
    this.flip += (side - this.flip) * Math.min(1, dt * 5);

    const step = sp.segLen * this.size;
    for (let i = 1; i < this.spine.length; i++) follow(at(this.spine, i - 1), at(this.spine, i), step);

    const flipSign = this.flip >= 0 ? 1 : -1;
    for (const tendril of this.tendrils) {
      const base = at(this.spine, tendril.at);
      const n = this.normal(tendril.at);
      const off = tendril.side * flipSign * this.halfWidth(tendril.at) * 0.85;
      trail(tendril.nodes, base.x + n.x * off, base.y + n.y * off, tendril.segLen, tendril.phase, tendril.bias, t, dt);
    }
    if (this.lure.length > 0) {
      // The rod wants to stand up and lean forward; the lamp hangs off the end of it.
      const n = this.normal(1);
      const up = -flipSign * this.halfWidth(0) * 0.9;
      const rod = this.size * 0.2;
      const first = at(this.lure, 0);
      first.x = head.x + n.x * up;
      first.y = head.y + n.y * up;
      for (let i = 1; i < this.lure.length; i++) {
        const node = at(this.lure, i);
        const lean = i / this.lure.length;
        const ax = Math.cos(this.angle) * lean * 1.5 + n.x * (up > 0 ? 1 : -1) * (1.3 - lean);
        const ay = Math.sin(this.angle) * lean * 1.5 + n.y * (up > 0 ? 1 : -1) * (1.3 - lean) + lean * lean * 0.9;
        node.x += (ax * rod * 6 + Math.sin(t * 1.9 + i * 0.7 + this.phase) * rod * 1.2) * dt;
        node.y += ay * rod * 6 * dt;
        follow(at(this.lure, i - 1), node, rod);
      }
    }
  }

  // How far a point is from this fish; negative means inside it.
  distanceTo(x: number, y: number): number {
    let best = Infinity;
    for (let i = 0; i < this.spine.length; i++) {
      const p = at(this.spine, i);
      best = Math.min(best, Math.hypot(p.x - x, p.y - y) - this.halfWidth(i));
    }
    const m = this.mouth();
    return Math.min(best, Math.hypot(m.x - x, m.y - y) - this.sp.jaw * this.size * 0.6);
  }

  draw(t: number): void {
    const sp = this.sp;
    const size = this.size;
    const hue = sp.hue;
    const last = this.spine.length - 1;

    // Everything that trails goes behind the body.
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    let previous: Tendril | null = null;
    for (const tendril of this.tendrils) {
      if (tendril.membrane && previous !== null && previous.group === tendril.group) {
        ctx.beginPath();
        tendril.nodes.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
        for (let i = previous.nodes.length - 1; i >= 0; i--) {
          const p = at(previous.nodes, i);
          ctx.lineTo(p.x, p.y);
        }
        ctx.closePath();
        ctx.fillStyle = `hsla(${tendril.hue}, 75%, 45%, 0.13)`;
        ctx.fill();
      }
      previous = tendril;
    }
    ctx.globalCompositeOperation = 'lighter';
    for (const tendril of this.tendrils) {
      const nodes = tendril.nodes;
      ctx.beginPath();
      const first = at(nodes, 0);
      ctx.moveTo(first.x, first.y);
      for (let i = 1; i < nodes.length - 1; i++) {
        const p = at(nodes, i);
        const q = at(nodes, i + 1);
        ctx.quadraticCurveTo(p.x, p.y, (p.x + q.x) / 2, (p.y + q.y) / 2);
      }
      const end = at(nodes, nodes.length - 1);
      ctx.lineTo(end.x, end.y);
      ctx.strokeStyle = `hsla(${tendril.hue}, 85%, 62%, ${tendril.membrane ? 0.4 : 0.6})`;
      ctx.lineWidth = tendril.membrane ? 0.9 : 1.4;
      ctx.stroke();
      if (tendril.tip) glow(end.x, end.y, size * 0.34, tendril.hue, 0.6 + 0.3 * Math.sin(t * 3 + tendril.phase));
    }
    ctx.globalCompositeOperation = 'source-over';

    // Body.
    const left: Vec[] = [];
    const right: Vec[] = [];
    for (let i = 0; i <= last; i++) {
      const p = at(this.spine, i);
      const n = this.normal(i);
      const w = this.halfWidth(i);
      left.push({ x: p.x + n.x * w, y: p.y + n.y * w });
      right.push({ x: p.x - n.x * w, y: p.y - n.y * w });
    }
    ctx.beginPath();
    left.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    for (let i = last; i >= 0; i--) {
      const p = at(right, i);
      ctx.lineTo(p.x, p.y);
    }
    ctx.closePath();
    ctx.fillStyle = `hsla(${hue}, 35%, 7%, ${sp.bodyAlpha})`;
    ctx.fill();
    ctx.strokeStyle = `hsla(${hue}, 70%, 60%, 0.45)`;
    ctx.lineWidth = 1.1;
    ctx.stroke();

    // Ribs: you can nearly see through all of them.
    ctx.beginPath();
    for (let i = 1; i < last; i++) {
      const a = at(left, i);
      const b = at(right, i);
      const p = at(this.spine, i + 1);
      ctx.moveTo(a.x, a.y);
      ctx.quadraticCurveTo(p.x, p.y, b.x, b.y);
    }
    ctx.strokeStyle = `hsla(${hue}, 40%, 75%, ${0.1 + (1 - sp.bodyAlpha) * 0.35})`;
    ctx.lineWidth = 0.8;
    ctx.stroke();

    // Lights along the belly.
    ctx.globalCompositeOperation = 'lighter';
    const belly = this.flip >= 0 ? left : right;
    for (let i = 2; i < last - 1; i += 2) {
      const p = at(belly, i);
      const c = at(this.spine, i);
      const pulse = 0.35 + 0.35 * Math.sin(t * 2.4 - i * 0.55 + this.phase);
      glow(c.x + (p.x - c.x) * 0.6, c.y + (p.y - c.y) * 0.6, size * 0.09, hue, pulse);
    }
    ctx.globalCompositeOperation = 'source-over';

    // Lamp.
    if (this.lure.length > 0) {
      ctx.beginPath();
      this.lure.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
      ctx.strokeStyle = `hsla(${hue}, 40%, 60%, 0.7)`;
      ctx.lineWidth = 1.5;
      ctx.stroke();
      const bulb = at(this.lure, this.lure.length - 1);
      ctx.globalCompositeOperation = 'lighter';
      const flicker = 0.75 + 0.2 * Math.sin(t * 5 + this.phase) * Math.sin(t * 1.3);
      glow(bulb.x, bulb.y, size * 1.5, 62, flicker * 0.5);
      glow(bulb.x, bulb.y, size * 0.3, 62, 1);
      ctx.globalCompositeOperation = 'source-over';
    }

    // Head: two jaws on a hinge.
    const head = this.head;
    const h = this.halfWidth(0);
    const J = sp.jaw * size;
    const open = this.jaw * sp.gape;
    const squash = Math.abs(this.flip) < 0.2 ? (this.flip >= 0 ? 0.2 : -0.2) : this.flip;
    ctx.save();
    ctx.translate(head.x, head.y);
    ctx.rotate(this.angle);
    ctx.scale(1, squash);

    if (open > 0.05) {
      ctx.beginPath();
      ctx.moveTo(-h * 0.3, 0);
      ctx.lineTo(Math.cos(open * 0.4) * J * 0.9, -Math.sin(open * 0.4) * J * 0.9);
      ctx.lineTo(Math.cos(open * 0.6) * J * 0.9, Math.sin(open * 0.6) * J * 0.9);
      ctx.closePath();
      ctx.fillStyle = `rgba(110, 8, 22, ${Math.min(0.75, open * 0.6)})`;
      ctx.fill();
    }

    for (const half of [-1, 1] as const) {
      ctx.save();
      ctx.rotate(half * open * (half < 0 ? 0.4 : 0.6));
      const len = half < 0 ? J : J * 0.94;
      ctx.beginPath();
      ctx.moveTo(-h * 0.25, half * h);
      ctx.quadraticCurveTo(len * 0.5, half * h * 0.95, len, half * h * 0.1);
      ctx.lineTo(len, 0);
      ctx.lineTo(-h * 0.1, -half * h * 0.08);
      ctx.closePath();
      ctx.fillStyle = `hsla(${hue}, 35%, 7%, ${Math.min(1, sp.bodyAlpha + 0.2)})`;
      ctx.fill();
      ctx.strokeStyle = `hsla(${hue}, 70%, 60%, 0.5)`;
      ctx.lineWidth = 1.1;
      ctx.stroke();
      // Teeth, none of them the same length.
      ctx.beginPath();
      for (let k = 0; k < sp.teeth; k++) {
        const x = len * (0.22 + (0.76 * (k + (half < 0 ? 0 : 0.5))) / sp.teeth);
        const ragged = 0.55 + 0.45 * Math.abs(Math.sin(k * 12.9898 + half * 4.1 + this.phase * 7));
        const tooth = sp.toothLen * size * ragged * (0.6 + (0.5 * k) / sp.teeth);
        const w = Math.max(1.2, (len / sp.teeth) * 0.28);
        ctx.moveTo(x - w, 0);
        ctx.lineTo(x - w * 0.6, -half * tooth);
        ctx.lineTo(x + w, 0);
      }
      ctx.fillStyle = 'rgba(232, 238, 214, 0.92)';
      ctx.fill();
      ctx.restore();
    }

    // The eye. It keeps looking at you.
    const ex = h * 0.1;
    const ey = -h * 0.5;
    const er = Math.max(2.5, sp.eye * size);
    let lookX = 1;
    let lookY = 0;
    if (mouse.inside) {
      const dx = mouse.x - head.x;
      const dy = mouse.y - head.y;
      const c = Math.cos(-this.angle);
      const s = Math.sin(-this.angle);
      const lx = dx * c - dy * s;
      const ly = (dx * s + dy * c) * (squash >= 0 ? 1 : -1);
      const len = Math.hypot(lx, ly) || 1;
      lookX = lx / len;
      lookY = ly / len;
    }
    ctx.rotate(-open * 0.4);
    ctx.scale(1, 1 / Math.abs(squash));
    ctx.beginPath();
    ctx.arc(ex, ey * Math.abs(squash), er, 0, TAU);
    ctx.fillStyle = '#d9e2c4';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(ex + lookX * er * 0.45, ey * Math.abs(squash) + lookY * er * 0.45, er * 0.42, 0, TAU);
    ctx.fillStyle = '#020405';
    ctx.fill();
    ctx.globalCompositeOperation = 'lighter';
    glow(ex, ey * Math.abs(squash), er * 2.6, hue, 0.35);
    ctx.globalCompositeOperation = 'source-over';
    ctx.restore();
  }
}

// Pull b to a fixed distance from a.
function follow(a: Vec, b: Vec, length: number): void {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const d = Math.hypot(dx, dy) || 1;
  b.x = a.x + (dx / d) * length;
  b.y = a.y + (dy / d) * length;
}

// A limp thread dragged by its first point, swaying on the way.
function trail(nodes: Vec[], x: number, y: number, segLen: number, phase: number, bias: number, t: number, dt: number): void {
  const first = at(nodes, 0);
  first.x = x;
  first.y = y;
  for (let i = 1; i < nodes.length; i++) {
    const prev = at(nodes, i - 1);
    const node = at(nodes, i);
    const dx = node.x - prev.x;
    const dy = node.y - prev.y;
    const d = Math.hypot(dx, dy) || 1;
    const sway = (Math.sin(t * 2.1 - i * 0.55 + phase) * 1.7 + bias) * segLen * dt;
    node.x += (-dy / d) * sway;
    node.y += (dx / d) * sway + segLen * 0.35 * dt;
    follow(prev, node, segLen);
  }
}

function glow(x: number, y: number, r: number, hue: number, alpha: number): void {
  if (alpha <= 0 || r <= 0) return;
  const gradient = ctx.createRadialGradient(x, y, 0, x, y, r);
  gradient.addColorStop(0, `hsla(${hue}, 95%, 78%, ${alpha})`);
  gradient.addColorStop(0.35, `hsla(${hue}, 90%, 55%, ${alpha * 0.35})`);
  gradient.addColorStop(1, `hsla(${hue}, 90%, 50%, 0)`);
  ctx.fillStyle = gradient;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
}

// --- The water, and what is left in it after a bite ---

interface Speck {
  x: number;
  y: number;
  r: number;
  v: number;
  phase: number;
}
interface Bubble extends Speck {
  life: number;
}
interface Cloud {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  age: number;
}
interface Mark {
  x: number;
  y: number;
  angle: number;
  size: number;
  age: number;
}
interface Weed {
  x: number;
  height: number;
  phase: number;
  hue: number;
}

const fishes: Fish[] = [];
const snow: Speck[] = [];
const bubbles: Bubble[] = [];
const clouds: Cloud[] = [];
const marks: Mark[] = [];
const weeds: Weed[] = [];
let shake = 0;
let flash = 0;

function burst(x: number, y: number, count: number): void {
  for (let i = 0; i < count; i++) {
    bubbles.push({ x: x + rand(-12, 12), y: y + rand(-12, 12), r: rand(1, 5), v: rand(40, 130), phase: rand(0, TAU), life: 1 });
  }
}

function chomp(x: number, y: number, angle: number, size: number): void {
  shake = still ? 0 : 14;
  flash = 1;
  marks.push({ x, y, angle, size: Math.max(22, size * 0.55), age: 0 });
  if (marks.length > 12) marks.shift();
  for (let i = 0; i < 16; i++) {
    const a = rand(0, TAU);
    const v = rand(10, 90);
    clouds.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 10, r: rand(4, 12), age: 0 });
  }
  burst(x, y, 14);
  crunch();
}

let audio: AudioContext | null = null;
function crunch(): void {
  try {
    audio ??= new AudioContext();
    const now = audio.currentTime;
    const length = Math.floor(audio.sampleRate * 0.16);
    const buffer = audio.createBuffer(1, length, audio.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, 3);
    const noise = audio.createBufferSource();
    noise.buffer = buffer;
    const filter = audio.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 1700;
    filter.Q.value = 0.8;
    const noiseGain = audio.createGain();
    noiseGain.gain.value = 0.22;
    noise.connect(filter).connect(noiseGain).connect(audio.destination);
    noise.start(now);
    const thump = audio.createOscillator();
    const thumpGain = audio.createGain();
    thump.frequency.setValueAtTime(130, now);
    thump.frequency.exponentialRampToValueAtTime(38, now + 0.18);
    thumpGain.gain.setValueAtTime(0.3, now);
    thumpGain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    thump.connect(thumpGain).connect(audio.destination);
    thump.start(now);
    thump.stop(now + 0.25);
  } catch {
    // No sound is fine. It still bites.
  }
}

function resize(): void {
  const ratio = Math.min(2, window.devicePixelRatio || 1);
  W = window.innerWidth;
  H = window.innerHeight;
  canvas.width = Math.round(W * ratio);
  canvas.height = Math.round(H * ratio);
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  unit = Math.max(26, Math.min(58, Math.min(W, H) / 13));

  weeds.length = 0;
  for (let x = rand(0, 30); x < W; x += rand(16, 70)) {
    weeds.push({ x, height: rand(30, 150) * (unit / 50), phase: rand(0, TAU), hue: rand(130, 200) });
  }
  snow.length = 0;
  const flakes = Math.round((W * H) / 9000);
  for (let i = 0; i < flakes; i++) {
    snow.push({ x: rand(0, W), y: rand(0, H), r: rand(0.4, 1.6), v: rand(4, 16), phase: rand(0, TAU) });
  }
  // The glass moved: everyone finds somewhere new inside it.
  for (const fish of fishes) if (fish.bite === null) fish.pickTarget();
}

function populate(): void {
  const count = W * H < 500_000 ? 6 : 10;
  for (let i = 0; i < count; i++) {
    const sp = at(SPECIES, i % SPECIES.length);
    fishes.push(new Fish(sp, unit * rand(0.75, 1.3), rand(0.1, 0.9) * W, rand(0.15, 0.75) * H));
  }
  // Let the trailing parts settle into place before anyone looks.
  for (let i = 0; i < 240; i++) for (const fish of fishes) fish.update(1 / 30, i / 30);
}

function seabed(x: number): number {
  return H - unit * (0.55 + 0.25 * Math.sin(x * 0.006 + 1) + 0.12 * Math.sin(x * 0.021));
}

function drawWater(t: number): void {
  const deep = ctx.createLinearGradient(0, 0, 0, H);
  deep.addColorStop(0, '#051a26');
  deep.addColorStop(0.45, '#03101a');
  deep.addColorStop(1, '#010409');
  ctx.fillStyle = deep;
  ctx.fillRect(-40, -40, W + 80, H + 80);

  // What little light gets this far down.
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 5; i++) {
    const x = W * (0.1 + i * 0.2) + Math.sin(t * 0.15 + i * 2) * 60;
    const lean = H * 0.35;
    const width = 50 + 30 * Math.sin(i * 5.3);
    const shaft = ctx.createLinearGradient(0, 0, 0, H * 0.8);
    shaft.addColorStop(0, `rgba(80, 160, 190, ${0.05 + 0.02 * Math.sin(t * 0.4 + i)})`);
    shaft.addColorStop(1, 'rgba(80, 160, 190, 0)');
    ctx.fillStyle = shaft;
    ctx.beginPath();
    ctx.moveTo(x, -40);
    ctx.lineTo(x + width, -40);
    ctx.lineTo(x + width * 2.2 - lean, H * 0.8);
    ctx.lineTo(x - width - lean, H * 0.8);
    ctx.closePath();
    ctx.fill();
  }
  ctx.fillStyle = 'rgba(190, 225, 235, 0.5)';
  for (const flake of snow) {
    ctx.globalAlpha = 0.25 + 0.25 * Math.sin(t + flake.phase);
    ctx.fillRect(flake.x, flake.y, flake.r, flake.r);
  }
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
}

function drawFloor(t: number): void {
  ctx.lineCap = 'round';
  for (const weed of weeds) {
    const baseY = seabed(weed.x);
    ctx.beginPath();
    ctx.moveTo(weed.x, baseY + 6);
    let x = weed.x;
    let y = baseY;
    const steps = 7;
    for (let i = 1; i <= steps; i++) {
      const f = i / steps;
      x = weed.x + Math.sin(t * 0.9 + weed.phase + f * 2.6) * 22 * f * f * (weed.height / 80);
      y = baseY - weed.height * f;
      ctx.lineTo(x, y);
    }
    ctx.strokeStyle = `hsla(${weed.hue}, 45%, 22%, 0.75)`;
    ctx.lineWidth = 2.2;
    ctx.stroke();
    ctx.globalCompositeOperation = 'lighter';
    glow(x, y, 7, weed.hue, 0.35 + 0.3 * Math.sin(t * 1.5 + weed.phase));
    ctx.globalCompositeOperation = 'source-over';
  }
  ctx.beginPath();
  ctx.moveTo(-40, H + 40);
  for (let x = -40; x <= W + 40; x += 20) ctx.lineTo(x, seabed(x));
  ctx.lineTo(W + 40, H + 40);
  ctx.closePath();
  ctx.fillStyle = '#010204';
  ctx.fill();
}

function drawAfter(t: number): void {
  // Blood, briefly.
  for (const cloud of clouds) {
    const fade = Math.max(0, 1 - cloud.age / 2.6);
    const r = cloud.r + cloud.age * 22;
    const gradient = ctx.createRadialGradient(cloud.x, cloud.y, 0, cloud.x, cloud.y, r);
    gradient.addColorStop(0, `rgba(170, 12, 30, ${0.5 * fade})`);
    gradient.addColorStop(1, 'rgba(120, 0, 20, 0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(cloud.x - r, cloud.y - r, r * 2, r * 2);
  }

  ctx.strokeStyle = 'rgba(190, 230, 240, 0.55)';
  ctx.lineWidth = 1;
  for (const bubble of bubbles) {
    ctx.globalAlpha = Math.min(1, bubble.life * 2);
    ctx.beginPath();
    ctx.arc(bubble.x + Math.sin(t * 4 + bubble.phase) * 3, bubble.y, bubble.r, 0, TAU);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  // Tooth marks on the glass: two rows of punctures and the cracks between them.
  for (const mark of marks) {
    const fade = Math.max(0, 1 - mark.age / 7);
    ctx.save();
    ctx.translate(mark.x, mark.y);
    ctx.rotate(mark.angle);
    ctx.strokeStyle = `rgba(215, 240, 245, ${0.5 * fade})`;
    ctx.fillStyle = `rgba(215, 240, 245, ${0.8 * fade})`;
    ctx.lineWidth = 0.8;
    for (const half of [-1, 1]) {
      for (let k = 0; k < 7; k++) {
        const a = (k / 6 - 0.5) * 1.9;
        const px = Math.cos(a) * mark.size * 0.5 - mark.size * 0.2;
        const py = half * (mark.size * 0.55 - Math.abs(Math.sin(a)) * mark.size * 0.22);
        ctx.beginPath();
        ctx.arc(px, py, 1.6 + (k % 2), 0, TAU);
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(px + Math.cos(a + k) * mark.size * 0.35, py + half * mark.size * (0.18 + 0.12 * Math.sin(k * 3.3)));
        ctx.stroke();
      }
    }
    ctx.restore();
  }
}

function drawGlass(): void {
  const edge = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.max(W, H) * 0.75);
  edge.addColorStop(0, 'rgba(0, 0, 0, 0)');
  edge.addColorStop(1, 'rgba(0, 0, 0, 0.8)');
  ctx.fillStyle = edge;
  ctx.fillRect(-40, -40, W + 80, H + 80);
  if (flash > 0.01) {
    const red = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.2, W / 2, H / 2, Math.max(W, H) * 0.7);
    red.addColorStop(0, 'rgba(160, 0, 20, 0)');
    red.addColorStop(1, `rgba(160, 0, 20, ${0.55 * flash})`);
    ctx.fillStyle = red;
    ctx.fillRect(-40, -40, W + 80, H + 80);
  }
  if (mouse.inside) {
    // You, as seen from inside: something small and warm.
    ctx.globalCompositeOperation = 'lighter';
    glow(mouse.x, mouse.y, 26, 28, 0.55);
    ctx.globalCompositeOperation = 'source-over';
    ctx.beginPath();
    ctx.arc(mouse.x, mouse.y, 3, 0, TAU);
    ctx.fillStyle = '#ffe9c9';
    ctx.fill();
  }
}

function step(dt: number, t: number): void {
  for (const fish of fishes) fish.update(dt, t);
  for (const flake of snow) {
    flake.y += flake.v * dt;
    flake.x += Math.sin(t * 0.5 + flake.phase) * 4 * dt;
    if (flake.y > H) {
      flake.y = -2;
      flake.x = rand(0, W);
    }
  }
  if (Math.random() < dt * 1.5) {
    const x = rand(0, W);
    bubbles.push({ x, y: seabed(x), r: rand(1, 3.5), v: rand(25, 60), phase: rand(0, TAU), life: 1 });
  }
  for (let i = bubbles.length - 1; i >= 0; i--) {
    const bubble = at(bubbles, i);
    bubble.y -= bubble.v * dt;
    if (bubble.y < -10) bubbles.splice(i, 1);
  }
  for (let i = clouds.length - 1; i >= 0; i--) {
    const cloud = at(clouds, i);
    cloud.age += dt;
    cloud.x += cloud.vx * dt;
    cloud.y += cloud.vy * dt;
    cloud.vx *= 1 - Math.min(1, dt * 2.5);
    cloud.vy *= 1 - Math.min(1, dt * 2.5);
    if (cloud.age > 2.6) clouds.splice(i, 1);
  }
  for (let i = marks.length - 1; i >= 0; i--) {
    const mark = at(marks, i);
    mark.age += dt;
    if (mark.age > 7) marks.splice(i, 1);
  }
  shake *= Math.pow(0.002, dt);
  flash *= Math.pow(0.02, dt);
}

function render(t: number): void {
  ctx.save();
  if (shake > 0.3) ctx.translate(rand(-shake, shake), rand(-shake, shake));
  drawWater(t);
  drawFloor(t);
  for (const fish of fishes) fish.draw(t);
  drawAfter(t);
  ctx.restore();
  drawGlass();
}

let lastFrame = performance.now();
function frame(now: number): void {
  const dt = Math.min(0.05, (now - lastFrame) / 1000);
  lastFrame = now;
  const t = now / 1000;
  // A tab opened in the background can start with no size at all: wait for a real tank before filling it.
  if (fishes.length === 0 && W > 100 && H > 100) populate();
  step(dt, t);
  render(t);
  requestAnimationFrame(frame);
}

function poke(x: number, y: number, coarse: boolean): void {
  let nearest: Fish | null = null;
  let best = coarse ? 34 : 16;
  for (const fish of fishes) {
    if (fish.bite !== null) continue;
    const d = fish.distanceTo(x, y);
    if (d < best) {
      best = d;
      nearest = fish;
    }
  }
  if (nearest !== null) {
    nearest.bite = { t: 0, x, y, snapped: false };
    return;
  }
  // Missed. They noticed, though.
  burst(x, y, 6);
  for (const fish of fishes) {
    if (fish.bite === null && fish.distanceTo(x, y) < 320) {
      fish.target = { x, y };
      fish.rest = 4;
    }
  }
}

canvas.addEventListener('pointermove', (event) => {
  mouse.x = event.clientX;
  mouse.y = event.clientY;
  mouse.inside = event.pointerType !== 'touch';
  mouse.lastMove = performance.now();
});
canvas.addEventListener('pointerleave', () => {
  mouse.inside = false;
});
canvas.addEventListener('pointerdown', (event) => {
  mouse.x = event.clientX;
  mouse.y = event.clientY;
  mouse.lastMove = performance.now();
  poke(event.clientX, event.clientY, event.pointerType === 'touch');
});
window.addEventListener('resize', resize);

resize();
requestAnimationFrame(frame);

// For taking the preview picture: ?bite makes the nearest fish go for the middle of the glass.
if (new URLSearchParams(location.search).has('bite')) {
  Object.assign(window, { fishes });
  setTimeout(() => {
    if (fishes.length === 0) return;
    let nearest = at(fishes, 0);
    for (const fish of fishes) if (fish.distanceTo(W / 2, H / 2) < nearest.distanceTo(W / 2, H / 2)) nearest = fish;
    nearest.bite = { t: 0, x: W / 2, y: H / 2, snapped: false };
  }, 1500);
}
