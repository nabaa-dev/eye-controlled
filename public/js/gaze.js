// تقدير نقطة النظر: ميزات من معالم الوجه + انحدار Ridge يتعلّم من المعايرة
const EYES = [
  // [زاوية خارجية، زاوية داخلية، الجفن العلوي، الجفن السفلي، مركز القزحية]
  { a: 33, b: 133, top: 159, bottom: 145, iris: 468 },
  { a: 362, b: 263, top: 386, bottom: 374, iris: 473 },
];

export function eyeFeatures(lm, shapes = {}, matrix = null, aspect = 4 / 3) {
  const p = i => ({ x: lm[i].x * aspect, y: lm[i].y });
  const iris = [];
  let ear = 0;
  for (const e of EYES) {
    const a = p(e.a), b = p(e.b), c = p(e.iris);
    const dx = b.x - a.x, dy = b.y - a.y, w2 = dx * dx + dy * dy || 1e-9;
    const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
    iris.push(((c.x - mx) * dx + (c.y - my) * dy) / w2, ((c.y - my) * dx - (c.x - mx) * dy) / w2);
    const t = p(e.top), u = p(e.bottom);
    ear += Math.hypot(t.x - u.x, t.y - u.y) / Math.sqrt(w2) / 2;
  }
  const s = n => shapes[n] || 0;
  const h = (s('eyeLookOutLeft') - s('eyeLookInLeft') + s('eyeLookInRight') - s('eyeLookOutRight')) / 2;
  const v = (s('eyeLookUpLeft') + s('eyeLookUpRight') - s('eyeLookDownLeft') - s('eyeLookDownRight')) / 2;
  // مصفوفة 4×4 بترتيب الأعمدة: دوران الرأس
  const m = matrix || [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];
  const yaw = Math.atan2(m[8], m[10]), pitch = Math.asin(Math.max(-1, Math.min(1, -m[9])));
  const ix = (iris[0] + iris[2]) / 2, iy = (iris[1] + iris[3]) / 2;
  const nose = lm[1];
  return {
    vector: [ix * 4, iy * 4, h, v, yaw, pitch, nose.x - 0.5, nose.y - 0.5],
    ear,
  };
}

const expand = f => [1, ...f, f[0] * f[0], f[1] * f[1], f[0] * f[1], f[2] * f[2], f[3] * f[3], f[2] * f[3]];

export function solve(A, b) {
  const n = b.length, M = A.map((row, i) => [...row, b[i]]);
  for (let col = 0; col < n; col++) {
    let piv = col;
    for (let r = col + 1; r < n; r++) if (Math.abs(M[r][col]) > Math.abs(M[piv][col])) piv = r;
    [M[col], M[piv]] = [M[piv], M[col]];
    for (let r = col + 1; r < n; r++) {
      const k = M[r][col] / M[col][col];
      for (let c = col; c <= n; c++) M[r][c] -= k * M[col][c];
    }
  }
  const x = new Array(n).fill(0);
  for (let r = n - 1; r >= 0; r--) {
    let s = M[r][n];
    for (let c = r + 1; c < n; c++) s -= M[r][c] * x[c];
    x[r] = s / M[r][r];
  }
  return x;
}

// samples: [{ f: vector, x, y }]
export function trainGaze(samples, lambda = 0.002) {
  const X = samples.map(s => expand(s.f));
  const d = X[0].length;
  const mean = Array(d).fill(0), std = Array(d).fill(0);
  for (const r of X) r.forEach((v, i) => (mean[i] += v / X.length));
  for (const r of X) r.forEach((v, i) => (std[i] += (v - mean[i]) ** 2 / X.length));
  // حد أدنى للانحراف حتى لا تتضخم الميزات شبه الثابتة (مثل رأس لا يتحرك)
  for (let i = 0; i < d; i++) std[i] = Math.max(Math.sqrt(std[i]), 0.02);
  const Z = X.map(r => r.map((v, i) => (i ? (v - mean[i]) / std[i] : 1)));
  const A = Array.from({ length: d }, (_, i) =>
    Array.from({ length: d }, (_, j) => Z.reduce((s, r) => s + r[i] * r[j], 0) / Z.length + (i === j && i ? lambda : 0)));
  const weights = ['x', 'y'].map(key =>
    solve(A, Array.from({ length: d }, (_, i) => Z.reduce((s, r, k) => s + r[i] * samples[k][key], 0) / Z.length)));
  return { mean, std, weights };
}

export function predictGaze(model, f) {
  const z = expand(f).map((v, i) => (i ? (v - model.mean[i]) / model.std[i] : 1));
  const [x, y] = model.weights.map(w => w.reduce((s, wi, i) => s + wi * z[i], 0));
  const clamp = v => Math.max(0, Math.min(1, v));
  return { x: clamp(x), y: clamp(y) };
}

// مرشح One-Euro: ثبات عند التحديق وسرعة عند الانتقال
export class OneEuro {
  constructor(minCutoff = 0.8, beta = 3) { this.min = minCutoff; this.beta = beta; this.prev = null; }
  filter(value, t) {
    if (!this.prev) { this.prev = { value, d: 0, t }; return value; }
    const dt = Math.max((t - this.prev.t) / 1000, 0.001);
    const alpha = cut => 1 / (1 + 1 / (2 * Math.PI * cut * dt));
    const rawD = (value - this.prev.value) / dt;
    const d = this.prev.d + alpha(1) * (rawD - this.prev.d);
    const out = this.prev.value + alpha(this.min + this.beta * Math.abs(d)) * (value - this.prev.value);
    this.prev = { value: out, d, t };
    return out;
  }
}
