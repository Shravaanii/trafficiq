// Live map: traffic colours on roads plus a list of jams, accidents and closures.
import { CONFIG } from './config.js';
import { $, $$, esc, mins, km, clock, state, bus, showBanner, makeSheet, mapTheme, setMapTheme } from './app.js';
import { tileLayers, incidents, sampleIncidents, bboxAround, isLive, MAGNITUDE, inIndia, ApiError } from './tomtom.js';
import { signSVG, milestone } from './signs.js';

let map, baseLayer, flowLayer, markers, lines, meMarker;
let theme = mapTheme(), flowOn = true, filter = 'all', sheet;
let items = [], areaBbox = null, areaName = '', lastLoad = 0, timer = null, loading = false;
const MAG_COLOR = { 0: '#AEB5B3', 1: '#F2C230', 2: '#EE7D2B', 3: '#E5482F', 4: '#B3261E' };

export async function init() {
  const L = window.L;
  map = L.map('liveMap', { zoomControl: false, attributionControl: false, minZoom: 5, maxBounds: L.latLngBounds(state.india.bounds).pad(0.05), maxBoundsViscosity: 0.8 });
  L.control.zoom({ position: 'bottomright' }).addTo(map);
  L.control.attribution({ prefix: '<a href="https://leafletjs.com" target="_blank" rel="noopener">Leaflet</a>' }).addTo(map);
  lines = L.layerGroup().addTo(map);
  markers = L.layerGroup().addTo(map);
  setLayers();
  goToCity(state.city, false);

  $$('.chips .chip').forEach((b) => b.addEventListener('click', () => setFilter(b.dataset.filter)));
  $('#btnFlow').addEventListener('click', () => { flowOn = !flowOn; $('#btnFlow').setAttribute('aria-pressed', flowOn); setLayers(); });
  $('#btnTheme').addEventListener('click', () => {
    setMapTheme(theme === 'night' ? 'day' : 'night');
  });
  $('#btnRefresh').addEventListener('click', () => load(true));
  $('#btnLocate').addEventListener('click', locate);
  sheet = makeSheet($('#livePanel'), { start: 'half' });
  const paintTheme = () => {
    $('#btnTheme').setAttribute('aria-pressed', theme === 'night');
    $('#btnTheme').setAttribute('aria-label', theme === 'night' ? 'Dark map' : 'Light map');
  };
  paintTheme();
  bus.addEventListener('theme', (e) => { theme = e.detail; paintTheme(); setLayers(); });

  // "Show traffic here" when the map is moved away from the chosen city.
  const here = document.createElement('button');
  here.type = 'button'; here.className = 'herebtn'; here.textContent = 'Show traffic here'; here.hidden = true;
  $('#view-live').append(here);
  here.addEventListener('click', () => {
    const b = map.getBounds();
    areaBbox = [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()];
    areaName = 'this area';
    here.hidden = true;
    load(true);
  });
  map.on('moveend', () => {
    if (!areaBbox) return;
    const c = map.getCenter();
    const [w, s, e, n] = areaBbox;
    here.hidden = !(map.getZoom() >= 10 && (c.lng < w || c.lng > e || c.lat < s || c.lat > n));
  });

  bus.addEventListener('city', (e) => goToCity(e.detail, true));
  bus.addEventListener('live', () => { setLayers(); load(true); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && !$('#view-live').hidden) maybeRefresh(); });
  timer = setInterval(maybeRefresh, 60000);
  await load();
}

export function shown() {
  map?.invalidateSize();
  let f = null;
  try { f = sessionStorage.getItem('trafficiq.filter'); sessionStorage.removeItem('trafficiq.filter'); } catch { /* ignore */ }
  if (f) setFilter(f);
  maybeRefresh();
}

function maybeRefresh() {
  if (Date.now() - lastLoad > CONFIG.AUTO_REFRESH_MINUTES * 60000 && !document.hidden && !$('#view-live').hidden) load();
}

function setLayers() {
  const L = window.L, t = tileLayers(theme);
  if (baseLayer) map.removeLayer(baseLayer);
  if (flowLayer) { map.removeLayer(flowLayer); flowLayer = null; }
  baseLayer = L.tileLayer(t.base.url, t.base.options).addTo(map);
  map.setMinZoom(t.base.options.minZoom);
  if (t.flow && flowOn) flowLayer = L.tileLayer(t.flow.url, t.flow.options).addTo(map);
  $('#flowLegend').hidden = !(t.flow && flowOn);
  $('#btnFlow').disabled = !t.flow;
  $('#btnFlow').title = t.flow ? 'Traffic colours on roads' : 'Traffic colours need live traffic';
}

function goToCity(c, reload) {
  areaBbox = bboxAround(c.center, c.span);
  areaName = c.name;
  map.setView(c.center, c.zoom);
  $('#liveTitle').textContent = c.name;
  if (reload) load(true);
}

async function load(force = false) {
  if (loading && !force) return;
  loading = true;
  $('#liveUpdated').textContent = 'Checking the roads…';
  $('#liveTitle').textContent = areaName === 'this area' ? 'This area' : areaName;
  try {
    if (isLive()) {
      items = await incidents(areaBbox);
    } else {
      items = sampleIncidents(bboxCenter());
    }
    lastLoad = Date.now();
    $('#liveUpdated').textContent = isLive()
      ? `Live from TomTom, updated ${clock(new Date())}`
      : 'Sample traffic, not real';
  } catch (err) {
    console.error(err);
    if (err instanceof ApiError && err.kind === 'quota') {
      showBanner(err.message);
      items = sampleIncidents(bboxCenter());
      $('#liveUpdated').textContent = 'Sample traffic, not real';
    } else {
      items = [];
      $('#liveUpdated').textContent = 'Could not load traffic';
      showBanner(esc(err.message));
    }
  } finally {
    loading = false;
  }
  render();
}

function bboxCenter() {
  const [w, s, e, n] = areaBbox;
  return [(s + n) / 2, (w + e) / 2];
}

function setFilter(f) {
  filter = f;
  $$('.chips .chip').forEach((b) => b.classList.toggle('is-on', b.dataset.filter === f));
  render();
}

function matches(it) {
  if (filter === 'all') return true;
  if (filter === 'closed') return it.sign === 'closed' || it.sign === 'lane';
  return it.sign === filter;
}

function popupHTML(it) {
  const road = [it.roads.join(', '), it.from && it.to ? `${it.from} to ${it.to}` : it.from].filter(Boolean).join(': ');
  const delay = it.magnitude === 4 ? 'Road closed' : it.delay ? `Adds about ${mins(it.delay)}` : MAGNITUDE[it.magnitude];
  return `<div class="pop"><h4>${esc(it.catName)}</h4>
    ${road ? `<p>${esc(road)}</p>` : ''}
    ${it.desc ? `<p>${esc(it.desc)}</p>` : ''}
    <p class="pop__delay">${esc(delay)}${it.length ? `, over ${km(it.length)}` : ''}</p></div>`;
}

function render() {
  const L = window.L;
  markers.clearLayers(); lines.clearLayers();
  const shown = items.filter(matches)
    .sort((a, b) => (b.magnitude === 4) - (a.magnitude === 4) || b.delay - a.delay || b.magnitude - a.magnitude);

  // headline milestones (always for all items, not the filter)
  const jams = items.filter((i) => i.sign === 'jam').length;
  const acc = items.filter((i) => i.sign === 'accident').length;
  const closed = items.filter((i) => i.sign === 'closed' || i.magnitude === 4).length;
  const delayMin = Math.round(items.reduce((s, i) => s + (i.delay || 0), 0) / 60);
  $('#liveStones').innerHTML = [
    milestone({ cap: 'Jams', value: jams, label: 'slow spots', tone: 'yellow' }),
    milestone({ cap: 'Accidents', value: acc, label: 'reported', tone: 'red' }),
    milestone({ cap: 'Closed', value: closed, label: 'roads or lanes', tone: 'red' }),
    milestone({ cap: 'Delay', value: delayMin >= 1000 ? `${(delayMin / 60).toFixed(0)} h` : `${delayMin}`, label: delayMin >= 1000 ? 'lost in total' : 'min lost', tone: 'green' }),
  ].join('');

  for (const it of shown) {
    if (it.coords.length > 1) {
      L.polyline(it.coords, { color: MAG_COLOR[it.magnitude], weight: 5, opacity: 0.85, interactive: false }).addTo(lines);
    }
    const icon = L.divIcon({ className: `sign-marker${it.sample ? ' is-sample' : ''}`, html: signSVG(it.sign, 28), iconSize: [28, 28], iconAnchor: [14, 24], popupAnchor: [0, -20] });
    it.marker = L.marker(it.point, { icon, title: it.catName, keyboard: false }).bindPopup(popupHTML(it)).addTo(markers);
  }

  const list = $('#incidentList');
  if (!shown.length) {
    list.innerHTML = `<li class="empty">${items.length ? 'Nothing of this kind right now.' : 'No incidents reported here right now. Roads look clear.'}</li>`;
  } else {
    list.innerHTML = shown.slice(0, 80).map((it, i) => {
      const road = [it.roads.join(', '), it.from && it.to ? `${it.from} to ${it.to}` : it.from || it.desc].filter(Boolean).join(': ');
      const right = it.magnitude === 4 ? 'Closed' : it.delay ? `+${mins(it.delay)}` : '—';
      return `<li class="row" tabindex="0" data-i="${i}" data-mag="${it.magnitude}">
        ${signSVG(it.sign, 30)}
        <div><div class="row__title">${esc(it.catName)}</div><div class="row__sub">${esc(road)}</div></div>
        <div class="row__value">${right}${it.length ? `<small>${km(it.length)}</small>` : ''}</div></li>`;
    }).join('');
    $$('.row', list).forEach((li) => {
      const go = () => {
        const it = shown[+li.dataset.i];
        map.flyTo(it.point, Math.max(map.getZoom(), 15), { duration: 0.6 });
        setTimeout(() => it.marker.openPopup(), 650);
        sheet.set('peek');
      };
      li.addEventListener('click', go);
      li.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } });
    });
  }
  $('#liveFoot').innerHTML = `${shown.length} of ${items.length} shown. ${isLive() ? 'Incidents from TomTom Traffic.' : 'Add a TomTom key for real incidents.'}`;
}

function locate() {
  if (!navigator.geolocation) { showBanner('This browser cannot share your location.'); return; }
  navigator.geolocation.getCurrentPosition((pos) => {
    const { latitude: lat, longitude: lon } = pos.coords;
    if (!inIndia(lat, lon)) { showBanner('You seem to be outside India. TrafficIQ only covers Indian roads.'); return; }
    const L = window.L;
    if (meMarker) meMarker.remove();
    meMarker = L.marker([lat, lon], { icon: L.divIcon({ className: '', html: '<div class="me-marker"></div>', iconSize: [18, 18] }) }).addTo(map);
    map.flyTo([lat, lon], 14);
    areaBbox = [lon - 0.15, lat - 0.15, lon + 0.15, lat + 0.15];
    areaName = 'Near you';
    load(true);
  }, () => showBanner('Location was not shared. You can allow it in your browser settings.'), { enableHighAccuracy: false, timeout: 10000 });
}
