// Vehicle detector: YOLO11n (COCO) running in the browser with ONNX Runtime Web.
// Nothing is uploaded: images and video frames stay on the visitor's device.

const ORT_VERSION = '1.20.1';
const ORT_CDN = `https://cdn.jsdelivr.net/npm/onnxruntime-web@${ORT_VERSION}/dist/`;
const MODEL_URL = new URL('../../models/yolo11n.onnx', import.meta.url).href;
const INPUT = 640;

// COCO class ids we care about, mapped to Indian road-user groups.
// COCO has no auto-rickshaw class: autos are usually detected as "car", "truck" or "motorcycle".
export const CLASSES = {
  2: { key: 'car', label: 'Cars', one: 'Car', color: '#3FA7F5' },
  3: { key: 'twowheeler', label: 'Two-wheelers', one: 'Two-wheeler', color: '#F2C230' },
  5: { key: 'bus', label: 'Buses', one: 'Bus', color: '#E8613C' },
  7: { key: 'truck', label: 'Trucks', one: 'Truck', color: '#B07CF0' },
  1: { key: 'bicycle', label: 'Bicycles', one: 'Bicycle', color: '#5CD6A0' },
  0: { key: 'person', label: 'People on foot', one: 'Person', color: '#F4F6F3' },
};

// Passenger car units for urban roads, IRC:86-1983.
export const PCU = { car: 1, twowheeler: 0.5, bus: 3, truck: 3, bicycle: 0.5, person: 0 };

let session = null;
let ortLib = null;

async function loadOrt() {
  if (ortLib) return ortLib;
  if (!window.ort) {
    await new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = `${ORT_CDN}ort.wasm.min.js`;
      s.onload = resolve;
      s.onerror = () => reject(new Error('Could not load the AI engine. Check your internet connection and try again.'));
      document.head.appendChild(s);
    });
  }
  ortLib = window.ort;
  ortLib.env.wasm.wasmPaths = ORT_CDN;
  ortLib.env.wasm.numThreads = 1; // GitHub Pages is not cross-origin isolated
  return ortLib;
}

export async function loadModel(onProgress) {
  if (session) return session;
  const ort = await loadOrt();
  onProgress?.('Downloading the AI model (10 MB, once)…');
  const res = await fetch(MODEL_URL);
  if (!res.ok) throw new Error('The AI model file is missing from the site.');
  const total = Number(res.headers.get('content-length')) || 0;
  const reader = res.body.getReader();
  const chunks = [];
  let received = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    received += value.length;
    if (total) onProgress?.(`Downloading the AI model… ${Math.round((received / total) * 100)}%`);
  }
  const buf = new Uint8Array(received);
  let offset = 0;
  for (const c of chunks) { buf.set(c, offset); offset += c.length; }
  onProgress?.('Starting the AI model…');
  session = await ort.InferenceSession.create(buf, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
  return session;
}

// Letterbox like Ultralytics: keep aspect ratio, pad with grey (114).
function preprocess(source, srcW, srcH) {
  const scale = Math.min(INPUT / srcW, INPUT / srcH);
  const w = Math.round(srcW * scale);
  const h = Math.round(srcH * scale);
  const padX = Math.floor((INPUT - w) / 2);
  const padY = Math.floor((INPUT - h) / 2);
  const canvas = preprocess.canvas || (preprocess.canvas = document.createElement('canvas'));
  canvas.width = INPUT; canvas.height = INPUT;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = 'rgb(114,114,114)';
  ctx.fillRect(0, 0, INPUT, INPUT);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, padX, padY, w, h);
  const { data } = ctx.getImageData(0, 0, INPUT, INPUT);
  const area = INPUT * INPUT;
  const tensor = new Float32Array(3 * area);
  for (let i = 0; i < area; i++) {
    tensor[i] = data[i * 4] / 255;
    tensor[i + area] = data[i * 4 + 1] / 255;
    tensor[i + 2 * area] = data[i * 4 + 2] / 255;
  }
  return { tensor, scale, padX, padY };
}

function iou(a, b) {
  const x1 = Math.max(a.x1, b.x1), y1 = Math.max(a.y1, b.y1);
  const x2 = Math.min(a.x2, b.x2), y2 = Math.min(a.y2, b.y2);
  const inter = Math.max(0, x2 - x1) * Math.max(0, y2 - y1);
  const ua = (a.x2 - a.x1) * (a.y2 - a.y1) + (b.x2 - b.x1) * (b.y2 - b.y1) - inter;
  return ua > 0 ? inter / ua : 0;
}

export async function detect(source, srcW, srcH, { conf = 0.25, iouThr = 0.45 } = {}) {
  const sess = await loadModel();
  const ort = ortLib;
  const t0 = performance.now();
  const { tensor, scale, padX, padY } = preprocess(source, srcW, srcH);
  const input = new ort.Tensor('float32', tensor, [1, 3, INPUT, INPUT]);
  const out = await sess.run({ [sess.inputNames[0]]: input });
  const o = out[sess.outputNames[0]];
  const [, ch, n] = o.dims; // [1, 84, 8400]
  const d = o.data;
  const cand = [];
  for (let i = 0; i < n; i++) {
    let best = -1, bestScore = 0;
    for (const cls of [0, 1, 2, 3, 5, 7]) {
      const s = d[(4 + cls) * n + i];
      if (s > bestScore) { bestScore = s; best = cls; }
    }
    if (bestScore < conf) continue;
    // Only keep the box if this class is also the top class overall (avoid double labels).
    let top = bestScore;
    for (let c = 4; c < ch; c++) if (d[c * n + i] > top) { top = d[c * n + i]; break; }
    if (top > bestScore) continue;
    const cx = d[i], cy = d[n + i], w = d[2 * n + i], h = d[3 * n + i];
    const x1 = (cx - w / 2 - padX) / scale, y1 = (cy - h / 2 - padY) / scale;
    const x2 = (cx + w / 2 - padX) / scale, y2 = (cy + h / 2 - padY) / scale;
    cand.push({
      cls: best, score: bestScore,
      x1: Math.max(0, x1), y1: Math.max(0, y1), x2: Math.min(srcW, x2), y2: Math.min(srcH, y2),
    });
  }
  cand.sort((a, b) => b.score - a.score);
  const keep = [];
  for (const c of cand) {
    if (keep.every((k) => k.cls !== c.cls || iou(k, c) < iouThr)) keep.push(c);
  }
  return { boxes: keep, ms: Math.round(performance.now() - t0) };
}

// Turn detections into counts, PCU and an occupancy-based congestion level.
export function summarise(boxes, srcW, srcH) {
  const counts = { car: 0, twowheeler: 0, bus: 0, truck: 0, bicycle: 0, person: 0 };
  for (const b of boxes) counts[CLASSES[b.cls].key]++;
  const vehicles = counts.car + counts.twowheeler + counts.bus + counts.truck + counts.bicycle;
  const pcu = Object.entries(counts).reduce((s, [k, v]) => s + v * PCU[k], 0);

  // Occupancy: share of the frame covered by vehicles (overlaps counted once).
  const G = 96;
  const gh = Math.max(1, Math.round((G * srcH) / srcW));
  const grid = new Uint8Array(G * gh);
  for (const b of boxes) {
    if (CLASSES[b.cls].key === 'person') continue;
    const gx1 = Math.max(0, Math.floor((b.x1 / srcW) * G)), gx2 = Math.min(G, Math.ceil((b.x2 / srcW) * G));
    const gy1 = Math.max(0, Math.floor((b.y1 / srcH) * gh)), gy2 = Math.min(gh, Math.ceil((b.y2 / srcH) * gh));
    for (let y = gy1; y < gy2; y++) for (let x = gx1; x < gx2; x++) grid[y * G + x] = 1;
  }
  const occupancy = grid.reduce((s, v) => s + v, 0) / grid.length;

  const levels = [
    { max: 0.08, name: 'Free-flowing', tone: 'free' },
    { max: 0.18, name: 'Light', tone: 'light' },
    { max: 0.30, name: 'Moderate', tone: 'moderate' },
    { max: 0.45, name: 'Heavy', tone: 'heavy' },
    { max: Infinity, name: 'Gridlock', tone: 'gridlock' },
  ];
  // A single bus filling a close-up photo is not a jam, so the vehicle count caps the level:
  // fewer than 3 vehicles can be at most Light, fewer than 8 Moderate, fewer than 15 Heavy.
  let idx = vehicles === 0 ? 0 : levels.findIndex((l) => occupancy < l.max);
  const cap = vehicles < 3 ? 1 : vehicles < 8 ? 2 : vehicles < 15 ? 3 : 4;
  idx = Math.min(idx, cap);
  const level = levels[idx];
  return { counts, vehicles, pcu: Math.round(pcu * 10) / 10, occupancy, level };
}

export function drawBoxes(ctx, boxes, scaleX = 1, scaleY = 1) {
  const lw = Math.max(2, Math.round(ctx.canvas.width / 400));
  ctx.lineWidth = lw;
  ctx.font = `600 ${Math.max(12, Math.round(ctx.canvas.width / 70))}px -apple-system, system-ui, sans-serif`;
  ctx.textBaseline = 'bottom';
  for (const b of boxes) {
    const c = CLASSES[b.cls];
    const x = b.x1 * scaleX, y = b.y1 * scaleY, w = (b.x2 - b.x1) * scaleX, h = (b.y2 - b.y1) * scaleY;
    ctx.strokeStyle = c.color;
    ctx.strokeRect(x, y, w, h);
    const tag = `${c.one} ${Math.round(b.score * 100)}%`;
    const tw = ctx.measureText(tag).width + 8;
    const th = parseInt(ctx.font.split(' ')[1], 10) + 4;
    ctx.fillStyle = c.color;
    ctx.fillRect(x - lw / 2, Math.max(0, y - th), tw, th);
    ctx.fillStyle = '#1B1F23';
    ctx.fillText(tag, x + 4 - lw / 2, Math.max(th, y) - 2);
  }
}
