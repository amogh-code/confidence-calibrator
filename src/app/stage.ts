import { CLOTH_FS, INK, QUAD_VS, ROSE, SEAM_FS, dyes, groundOf, rgb, type WayName } from "./cloth.ts";

export const calm = matchMedia("(prefers-reduced-motion: reduce)");
export const MAX = 4200;

type Uniforms = Record<string, WebGLUniformLocation | null>;
interface Prog {
  p: WebGLProgram;
  u: Uniforms;
}

const BIRD_VS = `#version 300 es
layout(location=0) in vec3 shape;   // x along the bird, y across, z part: 0 body, 1 dark, 2 wing
layout(location=1) in vec4 pose;    // x, y, heading, size
layout(location=2) in vec2 life;    // wing beat, tint
uniform vec2 size; uniform vec3 rose, ink; out vec3 col;
void main(){
  vec2 s = shape.xy; if(shape.z>1.5) s.y *= life.x;
  float c = cos(pose.z), n = sin(pose.z);
  vec2 p = pose.xy + mat2(c,n,-n,c)*(s*pose.w);
  vec3 body = life.y<.5 ? rose : vec3(1.,.36,.46);
  col = shape.z<.5 ? body : life.y<.5 ? ink : vec3(.72,.03,.19);   // tinted birds are red all over
  gl_Position = vec4(p.x/size.x*2.-1., 1.-p.y/size.y*2., 0., 1.);
}`;
const BIRD_FS = `#version 300 es
precision mediump float; in vec3 col; out vec4 o; void main(){ o = vec4(col,1.); }`;

// A rosy starling seen from below: pink body, black head, wings and tail.
const BIRD = Float32Array.from(
  [
    [0.3, 0.12, 2], [-0.22, 0.1, 2], [-0.34, 1.02, 2], [0.3, -0.12, 2], [-0.22, -0.1, 2], [-0.34, -1.02, 2],
    [0.32, 0.12, 2], [-0.34, 1.02, 2], [0.1, 0.6, 2], [0.32, -0.12, 2], [-0.34, -1.02, 2], [0.1, -0.6, 2],
    [-0.35, 0, 1], [-0.92, 0.2, 1], [-0.92, -0.2, 1],
    [0.55, 0, 0], [0.12, 0.2, 0], [0.12, -0.2, 0], [0.12, 0.2, 0], [-0.5, 0.09, 0], [0.12, -0.2, 0], [-0.5, 0.09, 0], [-0.5, -0.09, 0], [0.12, -0.2, 0],
    [0.42, 0.17, 1], [0.42, -0.17, 1], [0.95, 0, 1],
  ].flat(),
);
const VERTS = BIRD.length / 3;

/** A number that lags, overshoots and settles. */
export class Spring {
  x: number;
  v = 0;
  to: number;
  k: number;
  c: number;
  constructor(x: number, k = 170, c = 15) {
    this.x = this.to = x;
    this.k = k;
    this.c = c;
  }
  set(x: number): void {
    this.x = this.to = x;
    this.v = 0;
  }
  step(dt: number): number {
    if (calm.matches) return (this.v = 0), (this.x = this.to);
    for (let i = 0; i < 4; i++) {
      this.v += ((this.to - this.x) * this.k - this.v * this.c) * (dt / 4);
      this.x += this.v * (dt / 4);
    }
    return this.x;
  }
}

export interface Zone {
  /** Space for the birds, in px: along the split (left to right, or top to bottom on a phone) and across it. */
  from: number;
  to: number;
  a: number;
  b: number;
}

export class Stage {
  w = 1;
  h = 1;
  dpr = 1;
  /** Phones split top and bottom, so the names get the full width. */
  turned = false;
  /** Share of the screen, and of the flock, that belongs to the first side. */
  seam = new Spring(0.5, 150, 14);
  /** How far the threads run into each other, 0 to 1. */
  fray = new Spring(1, 90, 14);
  /** Share of the birds that follow the first side. Usually the same as the seam. */
  split = 0.5;
  zone: Zone = { from: 0, to: 1, a: 0, b: 1 };
  /** Birds alive. */
  n = 0;
  size = 9;
  shown = true;
  /** Called every frame, after the birds have moved. */
  tick: ((dt: number, t: number) => void) | null = null;
  readonly x = new Float32Array(MAX);
  readonly y = new Float32Array(MAX);
  readonly tint = new Uint8Array(MAX);
  /** Extra size for single birds while the flock holds a shape. */
  readonly zoom = new Float32Array(MAX).fill(1);
  private vx = new Float32Array(MAX);
  private vy = new Float32Array(MAX);
  private ox = new Float32Array(MAX);
  private oy = new Float32Array(MAX);
  private rank = new Float32Array(MAX);
  private beat = new Float32Array(MAX);
  private stiff = new Float32Array(MAX);
  private big = new Float32Array(MAX);
  private side = new Uint8Array(MAX);
  /** Targets when the birds hold a shape instead of flying as a flock. */
  private fx = new Float32Array(MAX);
  private fy = new Float32Array(MAX);
  private form = false;
  private formLoose = 1;
  private formSize = 1;
  private lost: { x: number; y: number; vx: number; vy: number; a: number; s: number; b: number }[] = [];
  private pose = new Float32Array(MAX * 2 * 4);
  private life = new Float32Array(MAX * 2 * 2);
  private gl: WebGL2RenderingContext;
  private cloth!: Prog;
  private lay!: Prog;
  private birds!: Prog;
  private tex: WebGLTexture[] = [];
  private quad!: WebGLVertexArrayObject;
  private flock!: WebGLVertexArrayObject;
  private poseBuf!: WebGLBuffer;
  private lifeBuf!: WebGLBuffer;
  private fbo!: WebGLFramebuffer;
  private woven: { way: WayName; seed: number; hem: number }[] = [
    { way: "turmeric", seed: 1, hem: 1 },
    { way: "teal", seed: 2, hem: 1 },
  ];
  private dirty = [true, true];
  private last = 0;
  private t = 0;
  private raf = 0;
  readonly canvas: HTMLCanvasElement;
  private readonly page: boolean;
  /** Draw only one layer: the page that explains the game pulls them apart. */
  private readonly only: "all" | "cloth" | "birds";
  /** Milliseconds of sums behind one frame, smoothed. */
  cost = 0;
  /** Share of full sharpness. Drops when frames come late. */
  private sharp = 1;
  private late = 0;
  private seen = -45; // the first moments are always busy

  /** page: this stage is the whole screen, so the page takes its colours and its layout from it. */
  constructor(canvas: HTMLCanvasElement, page = true, only: "all" | "cloth" | "birds" = "all") {
    this.canvas = canvas;
    this.page = page;
    this.only = only;
    const gl = canvas.getContext("webgl2", { antialias: true, alpha: only === "birds", powerPreference: "high-performance", preserveDrawingBuffer: false });
    if (!gl) throw new Error("webgl2");
    this.gl = gl;
    for (let i = 0; i < MAX; i++) {
      // Evenly spread offsets in a disc, denser in the middle, like a real murmuration.
      const r = Math.pow((i * 0.618034 + 0.31) % 1, 0.62);
      const a = Math.random() * Math.PI * 2;
      this.ox[i] = r * Math.cos(a);
      this.oy[i] = r * Math.sin(a);
      this.rank[i] = Math.random();
      this.beat[i] = Math.random() * 6.28;
      this.stiff[i] = 14 + 22 * Math.random();
      this.big[i] = 0.82 + 0.36 * Math.random();
      this.x[i] = -50 - Math.random() * 500;
      this.y[i] = Math.random() * 600;
    }
    this.build();
    canvas.addEventListener("webglcontextlost", (e) => e.preventDefault());
    canvas.addEventListener("webglcontextrestored", () => this.build());
    this.resize();
  }

  private build(): void {
    const gl = this.gl;
    const prog = (vs: string, fs: string, names: string[]): Prog => {
      const p = gl.createProgram()!;
      for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const) {
        const s = gl.createShader(type)!;
        gl.shaderSource(s, src);
        gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? "shader");
        gl.attachShader(p, s);
      }
      gl.linkProgram(p);
      return { p, u: Object.fromEntries(names.map((n) => [n, gl.getUniformLocation(p, n)])) };
    };
    this.cloth = prog(QUAD_VS, CLOTH_FS, ["size", "seed", "edge", "side", "turned", "thread", "dye"]);
    this.lay = prog(QUAD_VS, SEAM_FS, ["A", "B", "size", "seam", "fray", "pull", "turned", "thread", "time", "line"]);
    this.birds = prog(BIRD_VS, BIRD_FS, ["size", "rose", "ink"]);
    this.quad = gl.createVertexArray()!;
    gl.bindVertexArray(this.quad);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, Float32Array.from([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    for (const q of [this.cloth, this.lay]) {
      const loc = gl.getAttribLocation(q.p, "q");
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    }
    this.flock = gl.createVertexArray()!;
    gl.bindVertexArray(this.flock);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, BIRD, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    const inst = (loc: number, data: Float32Array, k: number): WebGLBuffer => {
      const b = gl.createBuffer()!;
      gl.bindBuffer(gl.ARRAY_BUFFER, b);
      gl.bufferData(gl.ARRAY_BUFFER, data.byteLength, gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, k, gl.FLOAT, false, 0, 0);
      gl.vertexAttribDivisor(loc, 1);
      return b;
    };
    this.poseBuf = inst(1, this.pose, 4);
    this.lifeBuf = inst(2, this.life, 2);
    gl.bindVertexArray(null);
    this.fbo = gl.createFramebuffer()!;
    this.tex = [0, 1].map(() => {
      const t = gl.createTexture()!;
      gl.bindTexture(gl.TEXTURE_2D, t);
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.MIRRORED_REPEAT], [gl.TEXTURE_WRAP_T, gl.MIRRORED_REPEAT]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
      return t;
    });
    this.dirty = [true, true];
  }

  resize(): void {
    const b = this.canvas.getBoundingClientRect();
    const w = Math.max(1, Math.round(b.width));
    const h = Math.max(1, Math.round(b.height));
    const dpr = Math.max(0.6, Math.min(2, window.devicePixelRatio || 1) * this.sharp);
    if (w === this.w && h === this.h && dpr === this.dpr) return;
    // A phone's address bar slides away: keep the birds where they are, only the cloth is woven again.
    this.w = w;
    this.h = h;
    this.dpr = dpr;
    this.turned = h > w * 1.05;
    if (this.page) {
      document.documentElement.classList.toggle("turned", this.turned);
      document.documentElement.classList.toggle("low", !this.turned && h < 520);
    }
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.dirty = [true, true];
    this.corner();
  }

  /** hem: width of the patterned border, as a share of the usual one. 0 for plain cloth. */
  weave(side: 0 | 1, way: WayName, seed: number, hem = 1): void {
    const q = this.woven[side];
    if (q.way === way && q.seed === seed && q.hem === hem) return;
    this.woven[side] = { way, seed, hem };
    this.dirty[side] = true;
    this.corner();
  }

  /** One cloth over the whole screen. */
  solo(way: WayName, seed: number, hem = 1): void {
    this.weave(0, way, seed, hem);
    this.seam.to = 1.12;
    this.fray.to = 0.4;
    this.corner();
  }

  private weaveNow(i: number): void {
    const gl = this.gl;
    const { way, seed, hem } = this.woven[i];
    const W = this.canvas.width;
    const H = this.canvas.height;
    gl.bindTexture(gl.TEXTURE_2D, this.tex[i]);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, W, H, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.tex[i], 0);
    gl.viewport(0, 0, W, H);
    gl.useProgram(this.cloth.p);
    const u = this.cloth.u;
    gl.uniform2f(u.size, this.w, this.h);
    gl.uniform1f(u.seed, seed);
    gl.uniform1f(u.side, i);
    gl.uniform1f(u.turned, +this.turned);
    gl.uniform1f(u.thread, this.thread());
    gl.uniform1f(u.edge, hem * this.hem);
    gl.uniform3fv(u.dye, dyes(way));
    gl.bindVertexArray(this.quad);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.dirty[i] = false;
  }
  /** Width of the patterned border along the outer edge of each cloth. */
  get hem(): number {
    return this.turned ? Math.max(36, this.h * 0.058) : Math.max(56, this.w * 0.085);
  }
  /** Tells the page which colour lies under its bottom left corner, so the signature can match. */
  private corner(): void {
    if (!this.page) return;
    const w = this.woven[this.turned && this.seam.to < 0.9 ? 1 : 0].way;
    document.body.style.backgroundColor = groundOf(w);
    document.documentElement.style.setProperty("--ground", groundOf(this.woven[0].way));
    document.documentElement.style.setProperty("--hem", `${this.hem}px`);
  }
  private thread(): number {
    return this.w < 700 ? 2 : 2.5;
  }

  /** Grow or shrink the flock to n birds. New birds peel off existing ones, so doubling looks like doubling. */
  count(n: number, fromEdge = false): void {
    n = Math.max(0, Math.min(MAX, Math.round(n)));
    for (let i = this.n; i < n; i++) {
      const p = this.n > 0 && !fromEdge ? i % this.n : -1;
      this.x[i] = p < 0 ? -30 - Math.random() * this.w * 0.5 : this.x[p] + Math.random() * 6 - 3;
      this.y[i] = p < 0 ? this.h * (0.2 + 0.6 * Math.random()) : this.y[p] + Math.random() * 6 - 3;
      this.vx[i] = p < 0 ? 200 : this.vx[p] + (Math.random() - 0.5) * 260;
      this.vy[i] = p < 0 ? 0 : this.vy[p] + (Math.random() - 0.5) * 260;
      this.tint[i] = 0;
      this.side[i] = this.rank[i] < this.split ? 0 : 1;
      this.fx[i] = p < 0 ? this.w / 2 : this.fx[p];
      this.fy[i] = p < 0 ? this.h / 2 : this.fy[p];
    }
    this.n = n;
  }

  /** The birds on one side fly off and do not come back. Returns how many went. */
  lose(side: 0 | 1): number {
    let k = 0;
    for (let i = 0; i < this.n; i++) {
      if (this.side[i] === side) {
        const a = this.turned ? (side ? 1 : -1) * (Math.PI / 2) + (Math.random() - 0.5) * 1.6 : (side ? 0 : Math.PI) + (Math.random() - 0.5) * 1.6;
        const s = 160 + 420 * Math.random();
        this.lost.push({ x: this.x[i], y: this.y[i], vx: this.vx[i] + Math.cos(a) * s, vy: this.vy[i] + Math.sin(a) * s, a: 1, s: this.big[i], b: this.beat[i] });
        k++;
      } else if (k) {
        const j = i - k;
        for (const f of [this.x, this.y, this.vx, this.vy, this.ox, this.oy, this.rank, this.beat, this.stiff, this.big, this.fx, this.fy] as Float32Array[]) {
          const v = f[j];
          f[j] = f[i];
          f[i] = v;
        }
        const q = this.side[j];
        this.side[j] = this.side[i];
        this.side[i] = q;
      }
    }
    this.n -= k;
    return k;
  }

  /** Shrink to n birds. The rest scatter instead of vanishing. */
  shed(n: number): void {
    n = Math.max(0, Math.round(n));
    for (let i = n; i < this.n; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = 160 + 380 * Math.random();
      this.lost.push({ x: this.x[i], y: this.y[i], vx: this.vx[i] + Math.cos(a) * s, vy: this.vy[i] + Math.sin(a) * s, a: 1, s: this.big[i], b: this.beat[i] });
    }
    if (this.lost.length > MAX) this.lost.splice(0, this.lost.length - MAX);
    this.n = Math.min(this.n, n);
  }

  /** Hold a shape: one target per bird, [x, y, x, y, …]. */
  shape(pts: ArrayLike<number>, opt: { loose?: number; size?: number; keep?: boolean } = {}): void {
    const n = Math.min(MAX, pts.length / 2);
    if (n !== this.n) this.count(n);
    for (let i = 0; i < n; i++) {
      this.fx[i] = pts[2 * i];
      this.fy[i] = pts[2 * i + 1];
    }
    this.form = true;
    this.formLoose = opt.loose ?? 1;
    this.formSize = opt.size ?? 1;
  }
  /** Back to flying as a flock. */
  free(): void {
    this.form = false;
    this.tint.fill(0);
    this.zoom.fill(1);
  }
  get shaped(): boolean {
    return this.form;
  }
  /** Give every bird a fresh place in the order, so different birds cross next time. */
  reshuffle(): void {
    for (let i = 0; i < MAX; i++) this.rank[i] = Math.random();
  }

  private fly(dt: number): void {
    const still = calm.matches;
    const t = still ? 0 : this.t;
    const { n, x, y, vx, vy, ox, oy, rank, side, stiff, fx, fy } = this;
    const z = this.zone;
    const S = this.turned ? this.h : this.w;
    const seam = Math.max(0, Math.min(1, this.seam.x)) * S;
    const first = Math.round(this.split * n);
    // Middle and reach of the two flocks.
    const c = [0, 1].map((s) => {
      const k = s ? n - first : first;
      const lo = s ? Math.max(z.from, Math.min(seam, z.to - 24)) : z.from;
      const hi = s ? z.to : Math.min(z.to, Math.max(seam, z.from + 24));
      const along = Math.max(9, Math.min((hi - lo) * 0.37, 15 * Math.sqrt(k)));
      const across = Math.max(9, Math.min((z.b - z.a) * 0.38, 10.5 * Math.sqrt(k)));
      const sway = still ? 0 : Math.min(26, (hi - lo) * 0.07);
      return { u: (lo + hi) / 2 + sway * Math.sin(t * 0.55 + s * 2), v: (z.a + z.b) / 2 + sway * Math.cos(t * 0.43 + s), along, across, s: Math.sin(t * 0.21 + s * 3) * 0.35 };
    });
    const amp = still ? 0 : 0.34;
    for (let i = 0; i < n; i++) {
      let gx: number;
      let gy: number;
      let k = stiff[i];
      if (this.form) {
        const w = still ? 0 : this.formLoose * 1.6;
        gx = fx[i] + w * Math.sin(t * 2.1 + i * 1.7);
        gy = fy[i] + w * Math.cos(t * 1.7 + i * 2.3);
        k *= 1.5;
      } else {
        const s = rank[i] < this.split ? 0 : 1;
        side[i] = s;
        const q = c[s];
        const a = ox[i];
        const b = oy[i];
        // A slow warp of the whole cloud: it folds, stretches and rolls the way a murmuration does.
        const wa = a + amp * (Math.sin(b * 2.9 + t * 0.95 + s) + 0.6 * Math.sin(a * 4.1 - t * 1.3));
        const wb = b + amp * (Math.cos(a * 2.6 - t * 0.8) + 0.6 * Math.sin(b * 3.7 + t * 1.15 + s));
        const u = q.u + q.along * 0.86 * (wa + q.s * wb);
        const v = q.v + q.across * 0.86 * (wb - q.s * 0.6 * wa);
        gx = this.turned ? v : u;
        gy = this.turned ? u : v;
      }
      const d = 2 * Math.sqrt(k) * 0.62;
      if (still) {
        x[i] = gx;
        y[i] = gy;
        vx[i] = this.form ? 0 : 1;
        vy[i] = 0;
        continue;
      }
      vx[i] += ((gx - x[i]) * k - vx[i] * d) * dt;
      vy[i] += ((gy - y[i]) * k - vy[i] * d) * dt;
      const sp = Math.hypot(vx[i], vy[i]);
      if (sp > 1500) {
        vx[i] *= 1500 / sp;
        vy[i] *= 1500 / sp;
      }
      x[i] += vx[i] * dt;
      y[i] += vy[i] * dt;
    }
    for (const b of this.lost) {
      b.vy += 60 * dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.a -= dt * 0.75;
    }
    if (this.lost.length) this.lost = this.lost.filter((b) => b.a > 0);
  }

  /** Move time forward by hand. The tests use this. */
  step(ms: number): void {
    for (let k = ms; k > 0; k -= 16) this.advance(0.016);
    this.draw();
  }

  private advance(dt: number): void {
    this.t += dt;
    this.seam.step(dt);
    this.fray.step(dt);
    this.fly(dt);
    this.tick?.(dt, this.t);
  }

  private draw(): void {
    const gl = this.gl;
    if (this.only === "birds") {
      gl.viewport(0, 0, this.canvas.width, this.canvas.height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
    } else this.drawCloth();
    if (this.shown && this.only !== "cloth") this.drawBirds();
  }

  private drawCloth(): void {
    const gl = this.gl;
    if (this.dirty[0]) this.weaveNow(0);
    if (this.dirty[1]) this.weaveNow(1);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.useProgram(this.lay.p);
    const u = this.lay.u;
    const S = this.turned ? this.h : this.w;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.tex[0]);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.tex[1]);
    gl.activeTexture(gl.TEXTURE0);
    gl.uniform1i(u.A, 0);
    gl.uniform1i(u.B, 1);
    gl.uniform2f(u.size, this.w, this.h);
    gl.uniform1f(u.seam, this.seam.x * S);
    gl.uniform1f(u.fray, 5 + this.fray.x * Math.min(150, S * 0.13));
    gl.uniform1f(u.pull, Math.max(-60, Math.min(60, this.seam.v * S * 0.045)));
    gl.uniform1f(u.turned, +this.turned);
    gl.uniform1f(u.thread, this.thread());
    gl.uniform1f(u.time, calm.matches ? 0 : this.t);
    gl.uniform3fv(u.line, rgb("#f6f3ea"));
    gl.bindVertexArray(this.quad);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  private drawBirds(): void {
    const gl = this.gl;
    const { pose, life, n } = this;
    const still = calm.matches;
    // More birds, smaller birds, so a big flock still leaves some sky.
    const base = this.size * (this.form ? this.formSize : Math.min(1, Math.sqrt(1500 / Math.max(1500, n))));
    let k = 0;
    for (let i = 0; i < n; i++, k++) {
      const sp = Math.hypot(this.vx[i], this.vy[i]);
      const o = k * 4;
      pose[o] = this.x[i];
      pose[o + 1] = this.y[i];
      pose[o + 2] = sp > 14 ? Math.atan2(this.vy[i], this.vx[i]) : -0.35 + 0.7 * this.rank[i];
      // Bands of dark and light roll through the flock as the birds bank together.
      const wave = still || this.form ? 1 : 0.86 + 0.3 * Math.sin(this.ox[i] * 5 + this.oy[i] * 3 - this.t * 2.6);
      pose[o + 3] = base * this.big[i] * wave * (this.form ? this.zoom[i] : 1);
      life[k * 2] = still ? 0.8 : this.form && sp < 20 ? 0.55 + 0.25 * Math.sin(this.t * 3 + this.beat[i]) : 0.62 + 0.38 * Math.sin(this.t * (15 + 6 * this.rank[i]) + this.beat[i]);
      life[k * 2 + 1] = this.tint[i];
    }
    for (const b of this.lost) {
      if (k >= MAX * 2) break;
      const o = k * 4;
      pose[o] = b.x;
      pose[o + 1] = b.y;
      pose[o + 2] = Math.atan2(b.vy, b.vx);
      pose[o + 3] = base * b.s * Math.min(1, b.a * 1.6);
      life[k * 2] = 0.6 + 0.4 * Math.sin(this.t * 20 + b.b);
      life[k * 2 + 1] = 0;
      k++;
    }
    gl.useProgram(this.birds.p);
    gl.uniform2f(this.birds.u.size, this.w, this.h);
    gl.uniform3fv(this.birds.u.rose, rgb(ROSE));
    gl.uniform3fv(this.birds.u.ink, rgb(INK));
    gl.bindBuffer(gl.ARRAY_BUFFER, this.poseBuf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, pose, 0, k * 4);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.lifeBuf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, life, 0, k * 2);
    gl.bindVertexArray(this.flock);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, VERTS, k);
    gl.bindVertexArray(null);
  }

  /** Smooth beats sharp: when a third of the last 45 frames were late, draw fewer pixels. */
  private watch(gap: number): void {
    if (gap > 250) return;
    this.seen++;
    if (gap > 22) this.late++;
    if (this.seen < 45) return;
    if (this.late > 15 && this.sharp > 0.4) {
      this.sharp *= 0.75;
      this.resize();
    }
    this.seen = this.late = 0;
  }

  start(): void {
    if (this.raf) return;
    this.last = 0;
    const loop = (now: number): void => {
      this.raf = requestAnimationFrame(loop);
      const gap = now - this.last;
      const dt = this.last ? Math.min(0.033, gap / 1000) : 0.016;
      if (this.last) this.watch(gap);
      this.last = now;
      const a = performance.now();
      this.advance(dt);
      this.draw();
      this.cost += (performance.now() - a - this.cost) * 0.08;
    };
    this.raf = requestAnimationFrame(loop);
  }
  stop(): void {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
  }
}
