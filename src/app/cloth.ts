/**
 * The ground is ikat. In ikat the threads are dyed before they are woven, so every edge in the pattern is a little unsure of
 * itself. Here the threads run across the split: the less sure you are, the further the two cloths fray into each other.
 */
export const INK = "#17110f";
export const ROSE = "#f59ab4";

const HEX = {
  turmeric: "#f3b91b",
  teal: "#35aca3",
  rose: "#f193b3",
  leaf: "#83b944",
  sky: "#8fbcf2",
  lilac: "#b896e6",
  milk: "#f6f3ea",
  crimson: "#c2123c",
  indigo: "#23348f",
  black: "#17110f",
} as const;
export type Dye = keyof typeof HEX;

/** ground, tone under the birds, then three motif dyes and the undyed line between them */
export interface Way {
  ground: Dye;
  tone: string;
  dyes: [Dye, Dye, Dye];
}
export const WAYS: Record<string, Way> = {
  turmeric: { ground: "turmeric", tone: "#e6a80a", dyes: ["crimson", "indigo", "teal"] },
  teal: { ground: "teal", tone: "#289a92", dyes: ["crimson", "turmeric", "indigo"] },
  rose: { ground: "rose", tone: "#e87fa3", dyes: ["crimson", "leaf", "black"] },
  leaf: { ground: "leaf", tone: "#73aa36", dyes: ["indigo", "turmeric", "crimson"] },
  sky: { ground: "sky", tone: "#7aabe8", dyes: ["indigo", "crimson", "turmeric"] },
  lilac: { ground: "lilac", tone: "#a883db", dyes: ["indigo", "crimson", "turmeric"] },
  milk: { ground: "milk", tone: "#e9e4d5", dyes: ["crimson", "indigo", "turmeric"] },
};
export type WayName = "turmeric" | "teal" | "rose" | "leaf" | "sky" | "lilac" | "milk";
export const css = (d: Dye): string => HEX[d];
export const groundOf = (w: WayName): string => HEX[WAYS[w].ground];

/** Ten forks, ten pairs of cloth. */
export const PAIRS: [WayName, WayName][] = [
  ["turmeric", "teal"],
  ["sky", "rose"],
  ["leaf", "lilac"],
  ["rose", "turmeric"],
  ["teal", "milk"],
  ["lilac", "turmeric"],
  ["milk", "sky"],
  ["turmeric", "leaf"],
  ["teal", "rose"],
  ["sky", "turmeric"],
];

export function rgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}
export function dyes(w: WayName): Float32Array {
  const q = WAYS[w];
  return Float32Array.from([HEX[q.ground], q.tone, HEX[q.dyes[0]], HEX[q.dyes[1]], HEX[q.dyes[2]], w === "milk" ? HEX.black : HEX.milk].flatMap(rgb));
}

export const QUAD_VS = `#version 300 es
in vec2 q; out vec2 uv; void main(){ uv = q*.5+.5; gl_Position = vec4(q,0.,1.); }`;

const HASH = `
float h1(float n){ return fract(sin(n*127.1+3.7)*43758.5453); }
float n1(float x){ float i=floor(x), f=fract(x); f=f*f*(3.-2.*f); return mix(h1(i),h1(i+1.),f); }`;

/** Weaves one whole cloth into a texture. u runs along the threads, v across them. */
export const CLOTH_FS = `#version 300 es
precision highp float;
in vec2 uv; out vec4 o;
uniform vec2 size; uniform float seed, edge, side, turned, thread; uniform vec3 dye[6];
${HASH}
int band(float d, float s){
  float k = floor(d*9.);
  if(k<1.) return 2; if(k<2.) return 5; if(k<4.) return h1(s)<.5?3:4; if(k<5.) return 5; if(k<7.) return 2; if(k<8.) return h1(s+1.)<.5?4:3; if(k<9.) return 5;
  return 0;
}
int motif(vec2 p){
  float s = seed*7.3, row = floor(p.y); vec2 c = vec2(fract(p.x + mod(row,2.)*.5)-.5, fract(p.y)-.5);
  float k = mix(.8, 1.9, h1(s+2.)), an = atan(c.y, c.x), pet = floor(mix(2.,5.,h1(s+3.)))*2.;
  float r = pow(pow(abs(c.x)*mix(1.9,2.5,h1(s+4.)),k)+pow(abs(c.y)*mix(2.0,2.3,h1(s+5.)),k),1./k);
  r *= 1.+mix(0.,.2,h1(s+6.))*cos(an*pet);
  int m = band(r*1.02, s);
  if(m!=0) return m;
  vec2 g = vec2(fract(p.x + mod(row,2.)*.5+.5)-.5, c.y); float a = abs(g.x)*5.+abs(g.y)*2.6;       // small almonds in the gaps
  if(a<.35) return 5; if(a<.8) return 4; if(a<.95) return 5;
  float comb = abs(fract(g.y*9.)-.5); if(abs(g.x)<.2 && a<1.5 && comb<.2) return 2;
  return 0;
}
vec3 at(float u, float v, float t){
  float j = (h1(t+seed)-.5)*13. + (h1(floor(t/5.)+seed*3.)-.5)*16. + (n1(t*.06+seed)-.5)*20.;
  float uu = u+j, wide = turned>.5?size.y:size.x, tall = turned>.5?size.x:size.y;
  float far = side<.5? uu : wide-uu;                                             // distance from the outer hem
  float cell = clamp(min(size.x,size.y)*.30, 120., 260.);
  vec2 p = vec2(uu/(cell*1.5), (v-tall*.5)/cell + .5);
  int m = motif(p);
  float hem = edge;
  if(far<hem){ if(far>hem-5.) return dye[5]; if(far>hem-15.) return dye[2]; if(far>hem-19.) return dye[5]; return dye[m]; }
  return m==0||m==5 ? dye[0] : (m==2 ? dye[1] : mix(dye[0],dye[1],.55));
}
void main(){
  vec2 px = vec2(uv.x, 1.-uv.y)*size; float u = turned>.5?px.y:px.x, v = turned>.5?px.x:px.y;
  float t = floor(v/thread); vec3 c = vec3(0.);
  for(int i=0;i<5;i++) c += at(u+(float(i)-2.)*3.2, v, t);                        // dye creeps along the thread
  c /= 5.;
  float w = h1(t*1.7+seed); c *= .965+.05*w;                                       // no two threads take the dye alike
  float weft = .5+.5*sin(u*2.2+mod(t,2.)*3.14159); c *= .985+.02*weft;
  o = vec4(c,1.);
}`;

/** Lays the two cloths side by side and frays the seam. */
export const SEAM_FS = `#version 300 es
precision highp float;
in vec2 uv; out vec4 o;
uniform sampler2D A, B; uniform vec2 size; uniform float seam, fray, pull, turned, thread, time; uniform vec3 line;
${HASH}
void main(){
  vec2 px = vec2(uv.x, 1.-uv.y)*size; float u = turned>.5?px.y:px.x, v = turned>.5?px.x:px.y;
  float t = floor(v/thread);
  float n = (h1(t*1.31+9.)-.5) + .55*(h1(floor(t/4.)+77.)-.5) + .7*(n1(t*.05+2.+time*.05)-.5);
  float s = seam + n*fray, d = u-s;
  float reach = 260., p = pull*exp(-abs(u-seam)/reach);                           // the cloth is dragged along with the seam
  vec2 q = turned>.5? vec2(px.x, px.y-p) : vec2(px.x-p, px.y); q = vec2(q.x/size.x, 1.-q.y/size.y);
  vec3 c = d<0. ? texture(A,q).rgb : texture(B,q).rgb;
  float gap = 1.5+2.5*h1(t+4.); c = mix(line, c, smoothstep(gap-1., gap+.6, abs(d)));
  o = vec4(c,1.);
}`;
