/** Writes words with birds. */
export function spell(text: string, box: { x: number; y: number; w: number; h: number }, n: number): Float32Array {
  const c = document.createElement("canvas");
  c.width = 900;
  c.height = 300;
  const g = c.getContext("2d", { willReadFrequently: true })!;
  let px = 260;
  const font = (): void => void (g.font = `800 ${px}px "Anek Latin", sans-serif`);
  font();
  px = Math.min(px, (px * 860) / g.measureText(text).width);
  font();
  g.textBaseline = "alphabetic";
  const m = g.measureText(text);
  g.fillText(text, 0, 270);
  const w = Math.ceil(m.width);
  const top = 270 - Math.ceil(m.actualBoundingBoxAscent);
  const tall = Math.ceil(m.actualBoundingBoxAscent + m.actualBoundingBoxDescent);
  const d = g.getImageData(0, top, Math.max(1, w), Math.max(1, tall)).data;
  const inside: number[] = [];
  let area = 0;
  for (let i = 3; i < d.length; i += 4) if (d[i] > 128) area++;
  // A hexagonal lattice clipped to the letters: even spacing reads far better than random dots.
  let step = Math.sqrt(area / n) * 1.07;
  for (let t = 0; t < 12; t++) {
    inside.length = 0;
    for (let y = step / 2, r = 0; y < tall; y += step * 0.866, r++) for (let x = (r % 2 ? step : step / 2); x < w; x += step) if (d[(Math.floor(y) * w + Math.floor(x)) * 4 + 3] > 128) inside.push(x, y);
    if (inside.length / 2 > n) step *= 1.02;
    else break;
  }
  const k = Math.min(box.w / w, box.h / tall);
  const ox = box.x + (box.w - w * k) / 2;
  const oy = box.y + (box.h - tall * k) / 2;
  return Float32Array.from(inside, (v, i) => (i % 2 ? oy + v * k : ox + v * k));
}
