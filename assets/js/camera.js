// AI traffic camera: photo, video file or live phone camera, analysed on the device.
import { $, esc } from './app.js';
import { loadModel, detect, summarise, drawBoxes, CLASSES } from './detector.js';
import { milestone } from './signs.js';

const SAMPLES = [
  { src: 'samples/junction-1.jpg', label: 'Flyover jam' },
  { src: 'samples/junction-2.jpg', label: 'City signal' },
  { src: 'samples/junction-3.jpg', label: 'Autos and bikes' },
];
const ORDER = ['car', 'twowheeler', 'bus', 'truck', 'bicycle', 'person'];
const BY_KEY = Object.fromEntries(Object.values(CLASSES).map((c) => [c.key, c]));

let canvas, ctx, video, stream = null, running = false, history = [], recent = [];

export async function init() {
  canvas = $('#camCanvas'); ctx = canvas.getContext('2d'); video = $('#camVideo');
  $('#samples').innerHTML = SAMPLES.map((s, i) => `<button type="button" data-i="${i}"><img src="${s.src}" alt="" loading="lazy"><span>${esc(s.label)}</span></button>`).join('');
  $('#samples').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-i]');
    if (b) runImageURL(SAMPLES[+b.dataset.i].src);
  });
  $('#photoInput').addEventListener('change', (e) => {
    const f = e.target.files[0]; e.target.value = '';
    if (f) runImageURL(URL.createObjectURL(f), true);
  });
  $('#videoInput').addEventListener('change', (e) => {
    const f = e.target.files[0]; e.target.value = '';
    if (f) runVideo(URL.createObjectURL(f), false);
  });
  $('#cameraBtn').addEventListener('click', startCamera);
  $('#stopBtn').addEventListener('click', stop);
  paintEmpty();
}

export function shown() {}

function busy(text) {
  $('#stageBusy').hidden = !text;
  if (text) $('#busyText').textContent = text;
}

async function ensureModel() {
  busy('Getting the AI model ready…');
  try { await loadModel((m) => busy(m)); } finally { busy(null); }
}

function fitCanvas(w, h) {
  const scale = Math.min(1, 1280 / Math.max(w, h));
  canvas.width = Math.round(w * scale); canvas.height = Math.round(h * scale);
  return scale;
}

async function runImageURL(url, revoke = false) {
  stop();
  const img = new Image();
  img.src = url;
  try { await img.decode(); } catch { showError('This file could not be opened as a picture.'); return; }
  try { await ensureModel(); } catch (err) { showError(err.message); return; }
  $('#stageEmpty').hidden = true;
  const scale = fitCanvas(img.naturalWidth, img.naturalHeight);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  busy('Looking for vehicles…');
  try {
    const { boxes, ms } = await detect(img, img.naturalWidth, img.naturalHeight);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    drawBoxes(ctx, boxes, scale, scale);
    const sum = summarise(boxes, img.naturalWidth, img.naturalHeight);
    history = []; recent = [];
    paint(sum, ms, false);
  } catch (err) { console.error(err); showError('The AI model could not read this picture.'); }
  finally { busy(null); if (revoke) URL.revokeObjectURL(url); }
}

async function runVideo(srcOrStream, isCamera) {
  stop();
  try { await ensureModel(); } catch (err) { showError(err.message); return; }
  $('#stageEmpty').hidden = true;
  if (isCamera) { video.srcObject = srcOrStream; } else { video.srcObject = null; video.src = srcOrStream; video.loop = true; }
  try { await video.play(); } catch { showError('The video could not be played in this browser.'); return; }
  if (!video.videoWidth) await new Promise((r) => video.addEventListener('loadedmetadata', r, { once: true }));
  running = true; history = []; recent = [];
  $('#stopBtn').hidden = false; $('#sparkWrap').hidden = false;
  loop();
}

async function loop() {
  while (running) {
    const w = video.videoWidth, h = video.videoHeight;
    if (!w) { await new Promise((r) => setTimeout(r, 100)); continue; }
    fitCanvas(w, h);
    // Copy the frame first so the boxes match the exact picture analysed.
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    try {
      const { boxes, ms } = await detect(canvas, canvas.width, canvas.height);
      if (!running) break;
      drawBoxes(ctx, boxes, 1, 1);
      const sum = summarise(boxes, canvas.width, canvas.height);
      const now = Date.now();
      history.push({ t: now, v: sum.vehicles });
      history = history.filter((p) => now - p.t <= 60000);
      recent.push(sum.level); if (recent.length > 5) recent.shift();
      paint(sum, ms, true);
    } catch (err) { console.error(err); running = false; showError('The AI model stopped. Try again.'); }
    await new Promise((r) => requestAnimationFrame(r));
  }
}

async function startCamera() {
  if (!navigator.mediaDevices?.getUserMedia) { showError('This browser cannot use the camera. Try Chrome or Safari on your phone.'); return; }
  try {
    const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 } }, audio: false });
    stream = s;
    runVideo(s, true);
  } catch (err) {
    showError(err.name === 'NotAllowedError' ? 'Camera permission was not given. Allow it in your browser settings and try again.' : 'No camera was found on this device.');
  }
}

function stop() {
  running = false;
  video.pause();
  if (stream) { stream.getTracks().forEach((t) => t.stop()); stream = null; }
  if (video.src && video.src.startsWith('blob:')) URL.revokeObjectURL(video.src);
  video.removeAttribute('src'); video.srcObject = null;
  $('#stopBtn').hidden = true;
}

function showError(msg) {
  busy(null);
  const v = $('#verdict'); v.dataset.tone = 'none';
  $('#verdictValue').textContent = msg;
}

function paintEmpty() {
  $('#camStones').innerHTML = [
    milestone({ cap: 'Vehicles', value: '–', label: 'in view' }),
    milestone({ cap: 'PCU', value: '–', label: 'car units', tone: 'green' }),
    milestone({ cap: 'Covered', value: '–', label: 'of the picture', tone: 'blue' }),
  ].join('');
  $('#camCounts').innerHTML = ORDER.map((k) => `<li><span class="sw" style="background:${BY_KEY[k].color}"></span><span>${BY_KEY[k].label}</span><b>0</b><span class="bar"><i style="width:0;background:${BY_KEY[k].color}"></i></span></li>`).join('');
}

function steadyLevel(sum) {
  if (recent.length < 3) return sum.level;
  const tally = {};
  for (const l of recent) tally[l.name] = (tally[l.name] || 0) + 1;
  const name = Object.entries(tally).sort((a, b) => b[1] - a[1])[0][0];
  return recent.find((l) => l.name === name);
}

function paint(sum, ms, isVideo) {
  const level = isVideo ? steadyLevel(sum) : sum.level;
  const v = $('#verdict');
  v.dataset.tone = sum.vehicles ? level.tone : 'free';
  $('#verdictValue').textContent = sum.vehicles ? level.name : 'No vehicles found';
  $('#camStones').innerHTML = [
    milestone({ cap: 'Vehicles', value: sum.vehicles, label: 'in view' }),
    milestone({ cap: 'PCU', value: sum.pcu, label: 'car units', tone: 'green' }),
    milestone({ cap: 'Covered', value: `${Math.round(sum.occupancy * 100)}%`, label: 'of the picture', tone: 'blue' }),
  ].join('');
  const max = Math.max(1, ...ORDER.map((k) => sum.counts[k]));
  $('#camCounts').innerHTML = ORDER.map((k) => `<li><span class="sw" style="background:${BY_KEY[k].color}"></span><span>${BY_KEY[k].label}</span><b>${sum.counts[k]}</b><span class="bar"><i style="width:${(sum.counts[k] / max) * 100}%;background:${BY_KEY[k].color}"></i></span></li>`).join('')
    + `<li class="counts__foot">Analysed on this device in ${ms} ms. Nothing was uploaded.</li>`;
  if (isVideo) paintSpark();
}

function paintSpark() {
  const svg = $('#spark');
  if (history.length < 2) { svg.innerHTML = ''; return; }
  const t0 = history[0].t, span = Math.max(1, history[history.length - 1].t - t0);
  const max = Math.max(5, ...history.map((p) => p.v));
  const pts = history.map((p) => `${((p.t - t0) / span) * 300},${58 - (p.v / max) * 52}`).join(' ');
  svg.innerHTML = `<polyline points="0,60 ${pts} 300,60" fill="rgba(242,194,48,.18)" stroke="none"/><polyline points="${pts}" fill="none" stroke="#F2C230" stroke-width="2" vector-effect="non-scaling-stroke"/>`;
}
