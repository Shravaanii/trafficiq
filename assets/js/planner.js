// Commute planner: traffic-aware routes, cost of the trip and the best time to leave.
import { $, $$, esc, mins, km, clock, inr, state, bus, makeSheet, mapTheme } from './app.js';
import { tileLayers, search, route, travelTimeAt, isLive, inIndia, ApiError } from './tomtom.js';

let map, baseLayer, flowLayer, routeLayer, pinA, pinB;
let from = null, to = null, routes = [], selected = 0, sheet;
const CO2 = { petrol: 2.31, diesel: 2.68, cng: 2.75 }; // kg CO2 per litre (CNG: per kg)
const SETTINGS = 'trafficiq.costs';

export async function init() {
  const L = window.L;
  map = L.map('planMap', { zoomControl: false, attributionControl: false, maxBounds: L.latLngBounds(state.india.bounds).pad(0.05) });
  L.control.attribution({ prefix: '<a href="https://leafletjs.com" target="_blank" rel="noopener">Leaflet</a>' }).addTo(map);
  L.control.zoom({ position: 'bottomright' }).addTo(map);
  routeLayer = L.layerGroup().addTo(map);
  setLayers();
  map.setView(state.city.center, 11);
  bus.addEventListener('city', (e) => { if (!routes.length) map.setView(e.detail.center, 11); });
  bus.addEventListener('live', setLayers);
  bus.addEventListener('theme', setLayers);

  sheet = makeSheet($('#planPanel'), { start: 'full', peek: 200 });
  wirePlace('from'); wirePlace('to');
  ['fromInput', 'toInput'].forEach((id) => $(`#${id}`).addEventListener('focus', () => sheet.set('full')));
  $('#useMyLoc').addEventListener('click', useMyLocation);
  $('#swapBtn').addEventListener('click', () => {
    [from, to] = [to, from];
    const a = $('#fromInput').value; $('#fromInput').value = $('#toInput').value; $('#toInput').value = a;
    if (from && to) plan();
  });
  $('#tripForm').addEventListener('submit', (e) => { e.preventDefault(); plan(); });
  $('#bestBtn').addEventListener('click', bestTime);
  $$('input[name="mode"]').forEach((r) => r.addEventListener('change', onModeChange));
  loadSettings();
  ['fuelType', 'mileage', 'fuelPrice'].forEach((id) => $(`#${id}`).addEventListener('input', () => { saveSettings(); paintRoutes(); }));
  $('#fuelType').addEventListener('change', fuelLabels);
}

export function shown() { map?.invalidateSize(); }

function setLayers() {
  const L = window.L, t = tileLayers(mapTheme());
  if (baseLayer) map.removeLayer(baseLayer);
  if (flowLayer) map.removeLayer(flowLayer);
  baseLayer = L.tileLayer(t.base.url, t.base.options).addTo(map);
  map.setMinZoom(t.base.options.minZoom);
  flowLayer = t.flow ? L.tileLayer(t.flow.url, { ...t.flow.options, opacity: 0.55 }).addTo(map) : null;
}

// ---------- settings ----------
function loadSettings() {
  let s = null;
  try { s = JSON.parse(localStorage.getItem(SETTINGS) || 'null'); } catch { /* ignore */ }
  if (s) { $('#fuelType').value = s.fuel || 'petrol'; $('#mileage').value = s.mileage || 15; $('#fuelPrice').value = s.price || 100; }
  fuelLabels();
}
function saveSettings() {
  try { localStorage.setItem(SETTINGS, JSON.stringify({ fuel: $('#fuelType').value, mileage: +$('#mileage').value, price: +$('#fuelPrice').value })); } catch { /* ignore */ }
}
function fuelLabels() {
  const cng = $('#fuelType').value === 'cng';
  $('#mileageLabel').textContent = cng ? 'Mileage (km per kg)' : 'Mileage (km per litre)';
  $('#priceLabel').textContent = cng ? 'CNG price (₹ per kg)' : 'Fuel price (₹ per litre)';
  saveSettings(); paintRoutes();
}
function mode() { return $('input[name="mode"]:checked').value; }
function onModeChange() {
  // Sensible starting mileage when switching between car and two-wheeler.
  const m = +$('#mileage').value;
  if (mode() === 'twowheeler' && m <= 25) $('#mileage').value = 45;
  if (mode() === 'car' && m >= 35) $('#mileage').value = 15;
  if (mode() === 'twowheeler' && $('#fuelType').value !== 'petrol') { $('#fuelType').value = 'petrol'; fuelLabels(); }
  saveSettings();
  if (from && to) plan();
}

// ---------- place inputs with suggestions ----------
function wirePlace(which) {
  const input = $(`#${which}Input`), list = $(`#${which}List`);
  let results = [], active = -1, t = null, seq = 0;

  const close = () => { list.hidden = true; input.setAttribute('aria-expanded', 'false'); active = -1; };
  const choose = (r) => {
    input.value = r.name;
    if (which === 'from') from = r; else to = r;
    close();
    pin(which, r);
    if (from && to) plan();
    else if (which === 'from') $('#toInput').focus();
  };
  const paint = (note) => {
    if (note) { list.innerHTML = `<li class="suggest__note">${esc(note)}</li>`; list.hidden = false; return; }
    if (!results.length) { list.innerHTML = '<li class="suggest__note">No places found in India. Try a landmark or area name.</li>'; list.hidden = false; return; }
    list.innerHTML = results.map((r, i) => `<li role="option" id="${which}-opt-${i}" aria-selected="${i === active}" data-i="${i}">${esc(r.name)}<small>${esc(r.address)}</small></li>`).join('');
    list.hidden = false; input.setAttribute('aria-expanded', 'true');
    $$('li[data-i]', list).forEach((li) => li.addEventListener('mousedown', (e) => { e.preventDefault(); choose(results[+li.dataset.i]); }));
  };
  const run = async () => {
    const q = input.value.trim();
    if (q.length < 2) { close(); return; }
    const my = ++seq;
    try {
      const near = map ? [map.getCenter().lat, map.getCenter().lng] : state.city.center;
      results = await search(q, near);
      if (my === seq) { active = -1; paint(); }
    } catch (err) { if (my === seq) paint(err.message); }
  };

  input.addEventListener('input', () => {
    if (which === 'from') from = null; else to = null;
    clearTimeout(t);
    if (isLive()) t = setTimeout(run, 280);
    else if (input.value.trim().length >= 2) paint('Press Enter to search');
    else close();
  });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' && results.length && !list.hidden) { e.preventDefault(); active = (active + 1) % results.length; paint(); input.setAttribute('aria-activedescendant', `${which}-opt-${active}`); }
    else if (e.key === 'ArrowUp' && results.length && !list.hidden) { e.preventDefault(); active = (active - 1 + results.length) % results.length; paint(); input.setAttribute('aria-activedescendant', `${which}-opt-${active}`); }
    else if (e.key === 'Enter') {
      if (!list.hidden && active >= 0 && results[active]) { e.preventDefault(); choose(results[active]); }
      else if (!(which === 'from' ? from : to)) { e.preventDefault(); clearTimeout(t); run(); }
    } else if (e.key === 'Escape') close();
  });
  input.addEventListener('blur', () => setTimeout(close, 150));
}

function pin(which, r) {
  const L = window.L;
  const icon = L.divIcon({ className: '', html: `<div class="pin pin--${which === 'from' ? 'a' : 'b'}"></div>`, iconSize: [26, 26], iconAnchor: [13, 26] });
  if (which === 'from') { pinA?.remove(); pinA = L.marker([r.lat, r.lon], { icon, title: 'Start' }).addTo(map); }
  else { pinB?.remove(); pinB = L.marker([r.lat, r.lon], { icon, title: 'Destination' }).addTo(map); }
  if (!(from && to)) map.setView([r.lat, r.lon], 13);
}

function useMyLocation() {
  if (!navigator.geolocation) return notice('This browser cannot share your location.', true);
  $('#fromInput').value = 'Finding you…';
  navigator.geolocation.getCurrentPosition((p) => {
    const r = { name: 'My location', address: '', lat: p.coords.latitude, lon: p.coords.longitude };
    if (!inIndia(r.lat, r.lon)) { $('#fromInput').value = ''; return notice('You seem to be outside India. TrafficIQ only plans trips inside India.', true); }
    from = r; $('#fromInput').value = r.name; pin('from', r);
    if (to) plan(); else $('#toInput').focus();
  }, () => { $('#fromInput').value = ''; notice('Location was not shared. Type your starting point instead.', true); }, { timeout: 10000 });
}

function notice(text, err = false) {
  $('#routes').innerHTML = `<p class="notice${err ? ' notice--err' : ''}"><strong>${err ? 'Couldn\'t plan this trip' : 'Note'}</strong><span>${esc(text)}</span></p>`;
}

// ---------- planning ----------
async function resolve(which) {
  const cur = which === 'from' ? from : to;
  if (cur) return cur;
  const q = $(`#${which}Input`).value.trim();
  if (!q) return null;
  const r = (await search(q, state.city.center))[0];
  if (r) { if (which === 'from') from = r; else to = r; $(`#${which}Input`).value = r.name; pin(which, r); }
  return r || null;
}

async function plan() {
  const btn = $('#planBtn');
  btn.disabled = true; btn.textContent = 'Finding routes…';
  $('#bestTime').hidden = true;
  try {
    const a = await resolve('from'), b = await resolve('to');
    if (!a || !b) { notice('Pick both a starting point and a destination from the list.', true); return; }
    routes = await route(a, b, { mode: mode(), alternatives: 2 });
    if (!routes.length) { notice('No road route found between these places.', true); return; }
    selected = 0;
    paintRoutes();
    sheet.set('half');
    document.activeElement?.blur();
    setTimeout(() => drawRoutes(true), 60);
    $('#bestTime').hidden = false;
    $('#bestStrip').innerHTML = '';
    $('#bestNote').textContent = isLive() ? 'See how long the same trip takes if you leave later.' : 'Needs live traffic. Tap Demo at the top of this panel to add a free TomTom key.';
    $('#bestBtn').hidden = !isLive();
  } catch (err) {
    console.error(err);
    notice(err instanceof ApiError ? err.message : 'Something went wrong while planning. Try again.', true);
  } finally {
    btn.disabled = false; btn.textContent = 'Show routes';
  }
}

function costs(distance) {
  const mileage = Math.max(1, +$('#mileage').value || 1), price = Math.max(0, +$('#fuelPrice').value || 0);
  const fuel = distance / 1000 / mileage;
  return { money: fuel * price, co2: fuel * CO2[$('#fuelType').value] };
}

function gmapsLink() {
  return `https://www.google.com/maps/dir/?api=1&origin=${from.lat},${from.lon}&destination=${to.lat},${to.lon}&travelmode=driving`;
}

function paintRoutes() {
  if (!routes.length) return;
  const fastest = Math.min(...routes.map((r) => r.duration));
  $('#routes').innerHTML = routes.map((r, i) => {
      const arrive = r.arrival || new Date(Date.now() + r.duration * 1000);
      const c = costs(r.distance);
      const slower = r.duration - fastest;
      const tag = i === 0 ? '<span class="route__tag">Fastest</span>' : slower > 60 ? `<span class="route__tag route__tag--slow">${mins(slower)} slower</span>` : '';
      const delay = r.delay >= 60 ? `<span class="route__delay"><b>+${mins(r.delay)}</b> from traffic</span>` : r.liveTraffic ? '<span>No traffic delay</span>' : '';
      return `<button type="button" class="route${i === selected ? ' is-on' : ''}" data-i="${i}" aria-pressed="${i === selected}">
        <span class="route__time">${mins(r.duration)}${tag}</span>
        <span class="route__arrive">Arrive<b>${clock(arrive)}</b></span>
        <span class="route__facts">
          <span><b>${km(r.distance)}</b></span>
          ${delay}
          <span>Fuel <b>${inr(c.money)}</b></span>
          <span><b>${c.co2.toFixed(1)} kg</b> CO<sub>2</sub></span>
        </span>
      </button>`;
    }).join('')
    + `<a class="btn btn--light btn--block" href="${gmapsLink()}" target="_blank" rel="noopener">Start in Google Maps</a>
       <p class="routes__foot">${routes[0].liveTraffic ? 'Times include live traffic from TomTom.' : 'Demo mode: times assume empty roads.'} Turn-by-turn voice directions open in Google Maps.</p>`;
  $$('.route').forEach((b) => b.addEventListener('click', () => { selected = +b.dataset.i; paintRoutes(); drawRoutes(false); }));
}

function drawRoutes(fit) {
  const L = window.L;
  routeLayer.clearLayers();
  routes.forEach((r, i) => {
    if (i === selected) return;
    L.polyline(r.points, { color: '#7d868f', weight: 6, opacity: 0.8 }).on('click', () => { selected = i; paintRoutes(); drawRoutes(false); }).addTo(routeLayer);
  });
  const r = routes[selected];
  L.polyline(r.points, { color: '#22262B', weight: 11, opacity: 0.9 }).addTo(routeLayer);
  L.polyline(r.points, { color: '#F2C230', weight: 6 }).addTo(routeLayer);
  if (fit) {
    // Keep the route clear of the sheet: it covers the left side on wide screens, the bottom half on phones.
    const wideScreen = window.matchMedia('(min-width: 900px)').matches;
    const h = map.getSize().y;
    map.fitBounds(L.latLngBounds(routes.flatMap((x) => x.points)), wideScreen
      ? { paddingTopLeft: [430, 40], paddingBottomRight: [70, 40] }
      : { paddingTopLeft: [30, 60], paddingBottomRight: [30, Math.round(h * 0.52) + 20] });
  }
}

// ---------- best time to leave ----------
async function bestTime() {
  if (!from || !to || !isLive()) return;
  const btn = $('#bestBtn');
  btn.disabled = true; btn.textContent = 'Checking…';
  const now = Date.now(), slots = [];
  // now, then every 30 minutes for 3 hours (rounded to the next half hour)
  const first = Math.ceil(now / 1800000) * 1800000;
  slots.push(new Date(now));
  for (let i = 0; i < 6; i++) slots.push(new Date(first + i * 1800000));
  const strip = $('#bestStrip');
  $('#bestNote').textContent = 'Asking TomTom about each time…';
  strip.innerHTML = slots.map((d, i) => `<div class="slot" data-i="${i}"><b>…</b><div class="slot__bar"><i style="height:6px"></i></div><span>${i === 0 ? 'Now' : clock(d)}</span></div>`).join('');
  const times = [];
  try {
    for (let i = 0; i < slots.length; i++) {
      times[i] = i === 0 ? routes[0].duration : await travelTimeAt(from, to, mode(), slots[i]);
      paintSlots(slots, times);
    }
    const valid = times.map((t, i) => ({ t, i })).filter((x) => x.t);
    const best = valid.reduce((a, b) => (b.t < a.t ? b : a));
    const save = times[0] - best.t;
    $('#bestNote').innerHTML = best.i === 0 || save < 180
      ? 'Now is as good as any time in the next 3 hours. Go ahead.'
      : `Leave at <b>${clock(slots[best.i])}</b> and the trip takes about ${mins(best.t)}, saving ${mins(save)}.`;
  } catch (err) {
    $('#bestNote').textContent = err.message;
  } finally {
    btn.disabled = false; btn.textContent = 'Check again';
  }
}

function paintSlots(slots, times) {
  const done = times.filter(Boolean), max = Math.max(...done), min = Math.min(...done);
  $$('#bestStrip .slot').forEach((el, i) => {
    const t = times[i];
    if (!t) return;
    el.querySelector('b').textContent = mins(t).replace(' min', 'm');
    el.querySelector('i').style.height = `${Math.max(10, (t / max) * 90)}px`;
    el.classList.toggle('is-best', done.length > 1 && t === min);
    el.classList.toggle('is-worst', done.length > 1 && t === max && max - min > 120);
  });
}
