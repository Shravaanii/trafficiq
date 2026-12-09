// App shell: tab bar, bottom sheets, city picker, live-traffic key and toasts.
import { CONFIG } from './config.js';
import { getKey, setKey, keySource, isLive, live } from './tomtom.js';

export const $ = (s, el = document) => el.querySelector(s);
export const $$ = (s, el = document) => [...el.querySelectorAll(s)];
export const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const inr = (n) => '₹' + Math.round(n).toLocaleString('en-IN');
export function mins(sec) {
  const m = Math.round(sec / 60);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60), r = m % 60;
  return r ? `${h} h ${r} min` : `${h} h`;
}
export function km(m) { return m >= 10000 ? `${Math.round(m / 1000)} km` : `${(m / 1000).toFixed(1)} km`; }
export function clock(d) { return d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' }); }

export const state = { cities: [], city: null, india: null, view: null };
export const bus = new EventTarget();
const wide = window.matchMedia('(min-width: 900px)');

const loaders = {
  live: () => import('./live.js'),
  plan: () => import('./planner.js'),
  camera: () => import('./camera.js'),
  challan: () => import('./challan.js'),
  safety: () => import('./safety.js'),
};
const started = {};
const modules = {};

async function show(view) {
  if (!loaders[view]) view = 'live';
  const changed = state.view !== view;
  state.view = view;
  $$('.view').forEach((v) => {
    const on = v.dataset.view === view;
    v.hidden = !on;
    if (on && changed) { v.classList.remove('is-entering'); void v.offsetWidth; v.classList.add('is-entering'); }
  });
  paintNav();
  document.body.classList.toggle('is-fixed', view === 'live' || view === 'plan');
  if (changed) window.scrollTo(0, 0);
  onScroll();
  if (!started[view]) {
    started[view] = true;
    try {
      modules[view] = await loaders[view]();
      await modules[view].init?.();
    } catch (err) {
      console.error(err);
      started[view] = false;
      toast(`This section could not start. Reload the page to try again.`);
    }
  }
  modules[view]?.shown?.();
}

// ---------- routing: #view, #view/page/arg (pushed pages) and #settings ----------
const TITLES = { live: 'Live', plan: 'Directions', camera: 'AI Camera', challan: 'Challan', safety: 'Safety' };
let routes = 0, pushedHere = false, pushKind = null;

function paintNav() {
  $$('.tabbar a, .sidebar a[data-view]').forEach((a) => {
    const on = pushKind === 'settings' ? a.dataset.view === 'settings' : a.dataset.view === state.view;
    if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
}

async function route() {
  routes++;
  const [view, sub, ...rest] = (location.hash.slice(1) || 'live').split('/').map((x) => decodeURIComponent(x));
  if (view === 'settings') {
    if (!state.view) await show('live');
    const mod = await import('./settings.js');
    openPush('settings', mod.page());
    return;
  }
  await show(view);
  const mod = modules[state.view];
  if (sub && mod?.page) {
    const pg = mod.page(sub, rest.join('/'));
    if (pg) { openPush(`${state.view}/${sub}`, pg); return; }
  }
  closePush();
}

// Pushed page: slides in from the right with a back button, like an iPhone app.
function openPush(kind, pg) {
  const push = $('#push'), body = $('#pushBody');
  pushKind = kind.startsWith('settings') ? 'settings' : kind;
  pushedHere = routes > 1;
  $('#pushTitle').textContent = pg.title;
  $('#pushBackLabel').textContent = pg.back || TITLES[state.view] || 'Back';
  body.innerHTML = pg.html;
  body.scrollTop = 0;
  $('.pushbar').classList.remove('is-scrolled');
  push.hidden = false;
  requestAnimationFrame(() => requestAnimationFrame(() => push.classList.add('is-open')));
  dim(true);
  pg.mount?.(body);
  paintNav();
}
function closePush() {
  const push = $('#push');
  if (push.hidden) return;
  push.classList.remove('is-open');
  dim(false);
  pushKind = null;
  paintNav();
  setTimeout(() => { if (!push.classList.contains('is-open')) { push.hidden = true; $('#pushBody').innerHTML = ''; } }, 430);
}
function goBack() {
  if (pushedHere && history.length > 1) history.back();
  else location.hash = `#${state.view || 'live'}`;
}
function dim(on) {
  let d = $('.push-dim');
  if (!d) { d = document.createElement('div'); d.className = 'push-dim'; document.body.append(d); }
  d.classList.toggle('is-on', on);
}

// Swipe from the left edge to go back.
function wireSwipeBack() {
  const push = $('#push');
  let x0 = null, dx = 0, t0 = 0;
  push.addEventListener('touchstart', (e) => {
    const t = e.touches[0];
    if (t.clientX - push.getBoundingClientRect().left > 28) return;
    x0 = t.clientX; dx = 0; t0 = performance.now();
    push.classList.add('is-dragging');
  }, { passive: true });
  push.addEventListener('touchmove', (e) => {
    if (x0 === null) return;
    dx = Math.max(0, e.touches[0].clientX - x0);
    push.style.transform = `translateX(${dx}px)`;
  }, { passive: true });
  push.addEventListener('touchend', () => {
    if (x0 === null) return;
    push.classList.remove('is-dragging');
    push.style.transform = '';
    const fast = dx / Math.max(1, performance.now() - t0) > 0.5;
    if (dx > push.clientWidth / 3 || (fast && dx > 40)) goBack();
    x0 = null;
  });
  $('#pushBack').addEventListener('click', goBack);
  $('#pushBody').addEventListener('scroll', (e) => $('.pushbar').classList.toggle('is-scrolled', e.target.scrollTop > 38), { passive: true });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('#push').hidden && !document.querySelector('dialog[open]')) goBack(); });
}

// Large title collapses into the navigation bar once it scrolls away.
function onScroll() {
  const nav = $(`#view-${state.view} .navbar`);
  if (nav) nav.classList.toggle('is-scrolled', window.scrollY > 38);
}

// ---------- toast (replaces banners) ----------
let toastTimer = null;
export function toast(text, ms = 4200) {
  const t = $('#toast');
  t.textContent = text;
  t.hidden = false;
  t.style.animation = 'none'; void t.offsetWidth; t.style.animation = '';
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, ms);
}
export const showBanner = (html) => toast(String(html).replace(/<[^>]+>/g, ''));
export function hideBanner() { $('#toast').hidden = true; }

// ---------- bottom sheets (drag between peek, half and full, like Apple Maps) ----------
export function makeSheet(sheet, { peek = 156, start = 'half' } = {}) {
  const view = sheet.parentElement, grab = $('.sheet__grab', sheet);
  let pos = { peek: 0, half: 0, full: 0 }, current = start, y = 0;

  function layout() {
    if (wide.matches) { sheet.style.height = ''; sheet.style.transform = ''; return; }
    const h = view.clientHeight, sheetH = h - 8;
    sheet.style.height = `${sheetH}px`;
    pos = { full: 0, half: Math.max(0, sheetH - Math.round(h * 0.52)), peek: Math.max(0, sheetH - peek) };
    set(current, false);
  }
  function set(name, animate = true) {
    current = name;
    if (wide.matches) return;
    sheet.classList.toggle('is-dragging', !animate);
    y = pos[name];
    sheet.style.transform = `translateY(${y}px)`;
    sheet.dataset.detent = name;
  }

  let startY = 0, startPos = 0, lastY = 0, lastT = 0, vel = 0, dragging = false, moved = false;
  grab.addEventListener('pointerdown', (e) => {
    if (wide.matches || e.target.closest('button, input, a, select')) return;
    dragging = true; moved = false; startY = lastY = e.clientY; startPos = y; lastT = performance.now(); vel = 0;
    grab.setPointerCapture(e.pointerId);
    sheet.classList.add('is-dragging');
  });
  grab.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const now = performance.now();
    vel = (e.clientY - lastY) / Math.max(1, now - lastT); lastY = e.clientY; lastT = now;
    if (Math.abs(e.clientY - startY) > 4) moved = true;
    y = Math.min(pos.peek + 40, Math.max(-20, startPos + e.clientY - startY));
    sheet.style.transform = `translateY(${y}px)`;
  });
  const end = () => {
    if (!dragging) return;
    dragging = false;
    sheet.classList.remove('is-dragging');
    if (!moved) { set(current === 'peek' ? 'half' : current === 'half' ? 'full' : 'half'); return; } // tap cycles
    // A quick flick goes to the next stop in that direction; a slow drag snaps to the closest stop.
    set(Math.abs(vel) > 0.5 ? nearestDir(y, vel) : nearest(y));
  };
  grab.addEventListener('pointerup', end);
  grab.addEventListener('pointercancel', end);
  function nearest(v) { return Object.entries(pos).sort((a, b) => Math.abs(a[1] - v) - Math.abs(b[1] - v))[0][0]; }
  function nearestDir(v, dir) {
    const cands = Object.entries(pos).filter(([, p]) => (dir > 0 ? p >= v : p <= v)).sort((a, b) => Math.abs(a[1] - v) - Math.abs(b[1] - v));
    return cands.length ? cands[0][0] : nearest(v);
  }

  // Focusing an input can make the browser scroll the map view itself; keep it pinned.
  view.addEventListener('scroll', () => { if (view.scrollTop) view.scrollTop = 0; });
  new ResizeObserver(layout).observe(view);
  wide.addEventListener('change', layout);
  layout();
  return { set, get detent() { return current; } };
}

// ---------- status pills, demo notices and the key sheet ----------
function paintStatus() {
  const on = isLive();
  $$('.js-status').forEach((b) => {
    b.classList.toggle('is-live', on);
    $('span', b).textContent = on ? 'Live' : getKey() ? 'Quota used' : 'Demo';
    b.setAttribute('aria-label', on ? 'Live traffic is on' : 'Demo mode. Turn on live traffic');
  });
  $$('.js-demo').forEach((n) => { n.hidden = on; });
}

function openKeyDialog() {
  const d = $('#keyDialog'), src = keySource();
  $('#keyErr').textContent = '';
  $('#keyInput').value = src === 'yours' ? getKey() : '';
  $('#keyState').textContent = src === 'site'
    ? 'Live traffic is on with this site\'s key. Add your own key if the daily quota runs out.'
    : src === 'yours' ? 'Live traffic is on with your own key.'
      : !getKey() ? 'Live jams, accidents and traffic-aware routes need a free TomTom key.' : '';
  if (getKey() && !isLive()) $('#keyState').textContent = 'Today\'s free TomTom quota is used up. It resets at 5:30 am IST, or add another key.';
  $('#keyRemove').hidden = src !== 'yours';
  d.showModal();
}

async function testKey(k) {
  const res = await fetch(`https://api.tomtom.com/search/2/search/Mumbai.json?key=${encodeURIComponent(k)}&countrySet=IN&limit=1`);
  return res.ok ? 'ok' : res.status === 429 ? 'quota' : 'bad';
}

function wireDialogs() {
  const d = $('#keyDialog');
  document.addEventListener('click', (e) => {
    if (e.target.closest('.js-status, .js-key')) openKeyDialog();
    if (e.target.closest('.js-city')) openCityDialog();
  });
  $$('dialog').forEach((dlg) => dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); })); // tap outside closes
  $('#keyCancel').addEventListener('click', () => d.close());
  $('#keyRemove').addEventListener('click', () => { setKey(''); d.close(); toast('Your key was removed'); });
  $('#keyForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const k = $('#keyInput').value.trim();
    if (!/^[A-Za-z0-9]{20,64}$/.test(k)) { $('#keyErr').textContent = 'That doesn\'t look like a TomTom key. It\'s a long mix of letters and numbers.'; return; }
    $('#keySave').disabled = true; $('#keyErr').textContent = 'Checking the key…';
    let result = 'bad';
    try { result = await testKey(k); } catch { result = 'network'; }
    $('#keySave').disabled = false;
    if (result === 'ok' || result === 'quota') { setKey(k); d.close(); toast('Live traffic is on'); }
    else $('#keyErr').textContent = result === 'network' ? 'Couldn\'t reach TomTom. Check your internet and try again.' : 'TomTom didn\'t accept this key. Copy it again from API & SDK Keys.';
  });
  $('#cityDialog [data-close]').addEventListener('click', () => $('#cityDialog').close());
}

// ---------- city picker ----------
function openCityDialog() {
  $('#cityList').innerHTML = state.cities.map((c) => `<li><button type="button" role="menuitemradio" aria-checked="${c.id === state.city.id}" data-city="${c.id}"><span>${esc(c.name)}<small>${esc(c.state)}</small></span></button></li>`).join('');
  $$('#cityList button').forEach((b) => b.addEventListener('click', () => { setCity(b.dataset.city); $('#cityDialog').close(); }));
  $('#cityDialog').showModal();
}
function pickStartCity() {
  let saved = null;
  try { saved = localStorage.getItem('trafficiq.city'); } catch { /* ignore */ }
  state.city = state.cities.find((c) => c.id === saved) || state.cities.find((c) => c.id === CONFIG.DEFAULT_CITY) || state.cities[0];
}
export function setCity(id) {
  const c = state.cities.find((x) => x.id === id);
  if (!c) return;
  const changed = c !== state.city;
  state.city = c;
  try { localStorage.setItem('trafficiq.city', id); } catch { /* ignore */ }
  paintCity();
  bus.dispatchEvent(new CustomEvent('city', { detail: c, changed }));
}
function paintCity() { $$('.js-cityname').forEach((el) => { el.textContent = state.city?.name || ''; }); }

// Map style preference shared by Live and Directions.
export function mapTheme() {
  try { return localStorage.getItem('trafficiq.mapTheme') || 'night'; } catch { return 'night'; }
}
export function setMapTheme(t) {
  try { localStorage.setItem('trafficiq.mapTheme', t); } catch { /* ignore */ }
  bus.dispatchEvent(new CustomEvent('theme', { detail: t }));
}
export { openKeyDialog, openCityDialog };

// ---------- start ----------
async function start() {
  const data = await fetch('data/cities.json').then((r) => r.json());
  state.cities = data.cities; state.india = data.india;
  pickStartCity();
  paintCity();
  wireDialogs();
  wireSwipeBack();
  paintStatus();
  live.addEventListener('change', () => { paintStatus(); bus.dispatchEvent(new Event('live')); });
  window.addEventListener('hashchange', route);
  window.addEventListener('scroll', onScroll, { passive: true });
  await route();
  hideSplash();
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
}

const splashStart = performance.now();
function hideSplash() {
  const wait = Math.max(0, 650 - (performance.now() - splashStart));
  setTimeout(() => { const el = $('#splash'); el.classList.add('is-done'); setTimeout(() => el.remove(), 500); }, wait);
}

start().catch((err) => {
  console.error(err);
  hideSplash();
  toast('TrafficIQ could not load its data files. Open it from a web server (see README).', 10000);
});
