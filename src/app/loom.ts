import { CLOTH_FS, QUAD_VS, dyes, type WayName } from "./cloth.ts";

/** Weaves still pictures of cloth for the page: one small WebGL canvas, copied into ordinary ones. */
let gl: WebGL2RenderingContext | null = null;
let prog: WebGLProgram | null = null;

function loom(): WebGL2RenderingContext | null {
  if (gl) return gl;
  const c = document.createElement("canvas");
  gl = c.getContext("webgl2", { preserveDrawingBuffer: true, antialias: false });
  if (!gl) return null;
  prog = gl.createProgram()!;
  for (const [t, src] of [[gl.VERTEX_SHADER, QUAD_VS], [gl.FRAGMENT_SHADER, CLOTH_FS]] as const) {
    const sh = gl.createShader(t)!;
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    gl.attachShader(prog, sh);
  }
  gl.linkProgram(prog);
  gl.useProgram(prog);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, Float32Array.from([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, "q");
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  return gl;
}

/** hem: width of the full pattern, in px, from the far edge (right, or top when turned). */
export function weaveInto(canvas: HTMLCanvasElement, way: WayName, seed: number, turned: boolean, hem: number): void {
  const g = loom();
  const b = canvas.getBoundingClientRect();
  if (!g || !prog || !b.width) return;
  const dpr = Math.min(1.5, devicePixelRatio || 1);
  const W = Math.round(b.width * dpr);
  const H = Math.round(b.height * dpr);
  g.canvas.width = W;
  g.canvas.height = H;
  g.viewport(0, 0, W, H);
  const u = (n: string): WebGLUniformLocation | null => g.getUniformLocation(prog!, n);
  g.uniform2f(u("size"), b.width, b.height);
  g.uniform1f(u("seed"), seed);
  g.uniform1f(u("side"), turned ? 0 : 1);
  g.uniform1f(u("turned"), +turned);
  g.uniform1f(u("thread"), 2.5);
  g.uniform1f(u("edge"), hem);
  g.uniform3fv(u("dye"), dyes(way));
  g.drawArrays(g.TRIANGLES, 0, 3);
  canvas.width = W;
  canvas.height = H;
  const c = canvas.getContext("2d")!;
  c.drawImage(g.canvas, 0, 0);
  // Loose warp ends along the top, so one cloth frays into the next.
  c.globalCompositeOperation = "destination-out";
  const t = 2.5 * dpr;
  for (let x = 0; x < W; x += t) {
    const r = Math.abs(Math.sin(x * 12.9898 + seed) * 43758.5453) % 1;
    const s = Math.abs(Math.sin(Math.floor(x / (t * 4)) * 78.233 + seed) * 12543.123) % 1;
    c.fillRect(x, 0, t + 0.5, (2 + 16 * r + 12 * s) * dpr);
  }
}

/** Weaves the cloth behind every band of a page, a little before it is scrolled into view. */
export function bands(): void {
  const all = [...document.querySelectorAll<HTMLElement>("section[data-cloth]")];
  const hem = (): number => (innerWidth > 820 ? Math.max(60, innerWidth * 0.09) : -60);
  const weave = (b: HTMLElement): void => {
    weaveInto(b.querySelector("canvas")!, b.dataset.cloth as WayName, +b.dataset.seed!, false, hem());
    b.dataset.woven = String(innerWidth);
  };
  const size = (): void => document.documentElement.style.setProperty("--fringe", `${Math.max(0, hem())}px`);
  const old = (b: HTMLElement): boolean => b.dataset.woven !== String(innerWidth);
  size();
  const io = new IntersectionObserver((es) => es.forEach((e) => e.isIntersecting && old(e.target as HTMLElement) && weave(e.target as HTMLElement)), { rootMargin: "80% 0px" });
  all.forEach((b) => io.observe(b));
  let timer = 0;
  addEventListener("resize", () => {
    clearTimeout(timer);
    timer = window.setTimeout(() => {
      size();
      all.forEach((b) => b.dataset.woven && old(b) && weave(b));
    }, 200);
  });
}
