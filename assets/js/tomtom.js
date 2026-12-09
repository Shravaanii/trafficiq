// Everything that talks to a map or traffic service lives here.
// Live data comes from TomTom. Without a key (or when the free daily quota runs out)
// the site falls back to OpenStreetMap services, which have no live traffic.
import { CONFIG } from './config.js';

const TT = 'https://api.tomtom.com';
const KEY_STORE = 'trafficiq.tomtomKey';
export const INDIA = { south: 6.0, west: 68.0, north: 37.6, east: 97.6 };

export class ApiError extends Error {
  constructor(kind, message, status = 0) { super(message); this.kind = kind; this.status = status; }
}

// ---------- key ----------
function store() { try { return window.localStorage; } catch { return null; } }
export function getKey() {
  const s = store();
  let own = '';
  try { own = s?.getItem(KEY_STORE) || ''; } catch { /* storage blocked */ }
  return own || CONFIG.TOMTOM_KEY || '';
}
export function keySource() {
  const s = store();
  try { if (s?.getItem(KEY_STORE)) return 'yours'; } catch { /* ignore */ }
  return CONFIG.TOMTOM_KEY ? 'site' : 'none';
}
export function setKey(k) {
  const s = store();
  try { k ? s?.setItem(KEY_STORE, k.trim()) : s?.removeItem(KEY_STORE); } catch { /* ignore */ }
  quotaHit = false;
  live.dispatchEvent(new Event('change'));
}

// "live" tells the rest of the app whether TomTom is usable right now.
export const live = new EventTarget();
let quotaHit = false;
export function isLive() { return !!getKey() && !quotaHit; }
function markQuota() {
  if (!quotaHit) { quotaHit = true; live.dispatchEvent(new Event('change')); }
}

export function inIndia(lat, lon) {
  return lat >= INDIA.south && lat <= INDIA.north && lon >= INDIA.west && lon <= INDIA.east;
}

// ---------- fetch with a small cache ----------
const memo = new Map();
async function getJSON(url, { cacheMs = 0, tomtom = true } = {}) {
  const hit = memo.get(url);
  if (hit && Date.now() - hit.t < cacheMs) return hit.data;
  let res;
  try { res = await fetch(url); } catch {
    throw new ApiError('network', 'Could not reach the traffic service. Check your internet connection.');
  }
  if (!res.ok) {
    if (tomtom && res.status === 429) { markQuota(); throw new ApiError('quota', 'Today\'s free TomTom quota is used up. Showing demo data until it resets.', 429); }
    if (tomtom && (res.status === 401 || res.status === 403)) throw new ApiError('badkey', 'TomTom did not accept this key. Check it in the TomTom dashboard.', res.status);
    if (res.status === 400) throw new ApiError('bad', 'The service could not understand this request.', 400);
    throw new ApiError('server', `The service answered with an error (${res.status}). Try again in a minute.`, res.status);
  }
  const data = await res.json();
  if (cacheMs) memo.set(url, { t: Date.now(), data });
  return data;
}

// ---------- map tiles ----------
export function tileLayers(theme = 'night') {
  const key = getKey();
  if (isLive()) {
    const style = theme === 'night' ? 'night' : 'main';
    return {
      live: true,
      base: { url: `${TT}/map/1/tile/basic/${style}/{z}/{x}/{y}.png?key=${key}&tileSize=256`,
        options: { maxZoom: 20, minZoom: 5, attribution: '© <a href="https://www.tomtom.com" target="_blank" rel="noopener">TomTom</a>' } },
      flow: { url: `${TT}/traffic/map/4/tile/flow/${theme === 'night' ? 'relative0-dark' : 'relative0'}/{z}/{x}/{y}.png?key=${key}&tileSize=256`,
        options: { maxZoom: 20, minZoom: 5, opacity: 0.9, zIndex: 5 } },
    };
  }
  return {
    live: false,
    base: { url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
      options: { maxZoom: 19, minZoom: 7, className: theme === 'night' ? 'tiles-night' : '',
        attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors' } },
    flow: null,
  };
}

// ---------- incidents ----------
export const CATEGORY = {
  0: { name: 'Incident', sign: 'warn' }, 1: { name: 'Accident', sign: 'accident' }, 2: { name: 'Fog', sign: 'weather' },
  3: { name: 'Dangerous conditions', sign: 'warn' }, 4: { name: 'Rain', sign: 'weather' }, 5: { name: 'Ice', sign: 'weather' },
  6: { name: 'Traffic jam', sign: 'jam' }, 7: { name: 'Lane closed', sign: 'lane' }, 8: { name: 'Road closed', sign: 'closed' },
  9: { name: 'Road works', sign: 'works' }, 10: { name: 'Strong wind', sign: 'weather' }, 11: { name: 'Flooding', sign: 'flood' },
  14: { name: 'Broken-down vehicle', sign: 'warn' },
};
export const MAGNITUDE = { 0: 'Unknown delay', 1: 'Minor delay', 2: 'Moderate delay', 3: 'Major delay', 4: 'Closed' };

export function bboxAround(center, span) {
  return [center[1] - span[1], center[0] - span[0], center[1] + span[1], center[0] + span[0]];
}

// TomTom allows a box of at most 10,000 km². Shrink around the centre if needed.
export function clampBbox([w, s, e, n]) {
  const midLat = (s + n) / 2, kmLat = 111, kmLon = 111 * Math.cos((midLat * Math.PI) / 180);
  const area = (n - s) * kmLat * (e - w) * kmLon;
  if (area <= 9500) return [w, s, e, n];
  const f = Math.sqrt(9500 / area), cx = (w + e) / 2, cy = (s + n) / 2;
  return [cx - ((e - w) / 2) * f, cy - ((n - s) / 2) * f, cx + ((e - w) / 2) * f, cy + ((n - s) / 2) * f];
}

function normaliseIncident(f, i) {
  const p = f.properties || {};
  const g = f.geometry || {};
  let coords = [];
  if (g.type === 'Point') coords = [[g.coordinates[1], g.coordinates[0]]];
  else if (g.type === 'LineString') coords = g.coordinates.map(([x, y]) => [y, x]);
  const point = coords[Math.floor(coords.length / 2)] || coords[0];
  const cat = CATEGORY[p.iconCategory] ? p.iconCategory : 0;
  return {
    id: p.id || `i${i}`,
    cat, catName: CATEGORY[cat].name, sign: CATEGORY[cat].sign,
    magnitude: p.magnitudeOfDelay ?? 0,
    delay: p.delay || 0, length: p.length || 0,
    from: p.from || '', to: p.to || '',
    desc: (p.events || []).map((e) => e.description).filter(Boolean).join(', '),
    roads: p.roadNumbers || [],
    start: p.startTime || null, end: p.endTime || null,
    coords, point,
  };
}

export async function incidents(bbox) {
  const [w, s, e, n] = clampBbox(bbox).map((v) => v.toFixed(5));
  const fields = '{incidents{type,geometry{type,coordinates},properties{id,iconCategory,magnitudeOfDelay,events{description,code},startTime,endTime,from,to,length,delay,roadNumbers}}}';
  const url = `${TT}/traffic/services/5/incidentDetails?key=${getKey()}&bbox=${w},${s},${e},${n}`
    + `&fields=${encodeURIComponent(fields)}&language=en-GB&timeValidityFilter=present`;
  const data = await getJSON(url, { cacheMs: CONFIG.CACHE_MINUTES * 60000 });
  return (data.incidents || []).map(normaliseIncident).filter((x) => x.point);
}

// Clearly labelled sample incidents so the map is not empty in demo mode.
export function sampleIncidents(center) {
  let seed = Math.round(center[0] * 1000 + center[1] * 1000);
  const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
  const kinds = [[6, 2], [6, 3], [6, 1], [9, 1], [1, 2], [7, 2], [6, 2], [8, 4], [14, 1], [6, 3], [11, 2], [9, 2]];
  return kinds.map(([cat, mag], i) => {
    const lat = center[0] + (rnd() - 0.5) * 0.09, lon = center[1] + (rnd() - 0.3) * 0.07;
    const coords = [[lat, lon], [lat + (rnd() - 0.5) * 0.01, lon + (rnd() - 0.5) * 0.012]];
    return {
      id: `sample-${i}`, cat, catName: CATEGORY[cat].name, sign: CATEGORY[cat].sign, magnitude: mag,
      delay: mag === 4 ? 0 : Math.round(60 + rnd() * 900 * mag), length: Math.round(200 + rnd() * 2500),
      from: 'Sample location', to: '', desc: 'Sample incident (not real traffic)', roads: [], start: null, end: null,
      coords, point: coords[0], sample: true,
    };
  });
}

// ---------- search ----------
export async function search(q, near) {
  q = q.trim();
  if (q.length < 2) return [];
  if (isLive()) {
    const bias = near ? `&lat=${near[0]}&lon=${near[1]}` : '';
    const url = `${TT}/search/2/search/${encodeURIComponent(q)}.json?key=${getKey()}&countrySet=IN&typeahead=true&limit=6&language=en-GB${bias}`;
    const data = await getJSON(url, { cacheMs: 600000 });
    return (data.results || []).map((r) => ({
      name: r.poi?.name || r.address?.streetName || r.address?.freeformAddress || q,
      address: r.address?.freeformAddress || '',
      lat: r.position.lat, lon: r.position.lon,
    })).filter((r) => inIndia(r.lat, r.lon));
  }
  // OpenStreetMap search: one request per search, no typing-as-you-go (their usage rule).
  const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&countrycodes=in&limit=6&q=${encodeURIComponent(q)}`;
  const data = await getJSON(url, { cacheMs: 600000, tomtom: false });
  return data.map((r) => {
    const parts = r.display_name.split(', ');
    return { name: parts[0], address: parts.slice(1, 4).join(', '), lat: +r.lat, lon: +r.lon };
  }).filter((r) => inIndia(r.lat, r.lon));
}

// ---------- routing ----------
// India Standard Time string, e.g. 2026-12-09T08:30:00+05:30 (TomTom wants RFC 3339).
export function istString(d) {
  const ist = new Date(d.getTime() + 330 * 60000);
  return ist.toISOString().slice(0, 19) + '+05:30';
}

function normaliseRoute(r, i) {
  const s = r.summary;
  const pts = r.legs.flatMap((l) => l.points.map((p) => [p.latitude, p.longitude]));
  return {
    id: i,
    distance: s.lengthInMeters,
    duration: s.travelTimeInSeconds,
    delay: s.trafficDelayInSeconds || 0,
    noTraffic: s.noTrafficTravelTimeInSeconds ?? null,
    historic: s.historicTrafficTravelTimeInSeconds ?? null,
    arrival: s.arrivalTime ? new Date(s.arrivalTime) : null,
    departure: s.departureTime ? new Date(s.departureTime) : null,
    points: pts,
    liveTraffic: true,
  };
}

export async function route(from, to, { mode = 'car', departAt = null, alternatives = 2 } = {}) {
  if (!inIndia(from.lat, from.lon) || !inIndia(to.lat, to.lon)) {
    throw new ApiError('outside', 'TrafficIQ only plans trips inside India.');
  }
  if (isLive()) {
    const loc = `${from.lat},${from.lon}:${to.lat},${to.lon}`;
    const dep = departAt && departAt.getTime() > Date.now() + 60000 ? `&departAt=${encodeURIComponent(istString(departAt))}` : '';
    const url = `${TT}/routing/1/calculateRoute/${loc}/json?key=${getKey()}&traffic=true&routeType=fastest`
      + `&travelMode=${mode === 'twowheeler' ? 'motorcycle' : 'car'}&maxAlternatives=${alternatives}&computeTravelTimeFor=all${dep}`;
    const data = await getJSON(url, { cacheMs: 120000 });
    return (data.routes || []).map(normaliseRoute);
  }
  // OSRM demo server: real roads, but no live traffic.
  const url = `https://router.project-osrm.org/route/v1/driving/${from.lon},${from.lat};${to.lon},${to.lat}`
    + `?overview=full&geometries=geojson&alternatives=${alternatives > 0}`;
  const data = await getJSON(url, { cacheMs: 600000, tomtom: false });
  if (data.code !== 'Ok') throw new ApiError('noroute', 'No road route found between these places.');
  return data.routes.slice(0, alternatives + 1).map((r, i) => ({
    id: i, distance: r.distance, duration: r.duration, delay: 0, noTraffic: r.duration, historic: null,
    arrival: null, departure: null,
    points: r.geometry.coordinates.map(([x, y]) => [y, x]),
    liveTraffic: false,
  }));
}

// Travel time for one departure time, used for "best time to leave".
export async function travelTimeAt(from, to, mode, when) {
  const routes = await route(from, to, { mode, departAt: when, alternatives: 0 });
  return routes[0] ? routes[0].duration : null;
}
