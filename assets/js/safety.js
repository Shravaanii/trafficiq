// Safety: emergency numbers and road-accident data from MoRTH's yearly report.
// Numbers come from data/road_accidents.json (built by tools/build_safety_data.py);
// wording and tips come from data/safety.json.
import { $, $$, esc, state, bus, setCity } from './app.js';
import { milestone } from './signs.js';

let D, T, metric = 'deaths', sortBy = 'deaths', showAll = false;
const fmt = (n) => Number(n).toLocaleString('en-IN');
const lakh = (v) => `${(v / 100000).toFixed(2)} lakh`;
const pct = (a, b) => (b ? ((a - b) / b) * 100 : 0);
const sev = (s) => (s.accidents ? (s.deaths / s.accidents) * 100 : 0);

export async function init() {
  [D, T] = await Promise.all([
    fetch('data/road_accidents.json').then((r) => r.json()),
    fetch('data/safety.json').then((r) => r.json()),
  ]);
  const last = D.trend[D.trend.length - 1];
  const prev = D.trend[D.trend.length - 2];
  const first = D.trend[0];

  $('#sos').innerHTML = T.emergency.map((e) => `<a href="tel:${e.number}" aria-label="Call ${e.number}, ${esc(e.name)}"><b>${e.number}</b><span>${esc(e.name)}</span><small>${esc(e.detail)}</small></a>`).join('');

  $('#sfHero').textContent = `Every day, about ${Math.round(last.deaths / 365)} people die on Indian roads.`;
  $('#sfMeta').textContent = `${fmt(last.deaths)} people died and ${fmt(last.injured)} were hurt in ${fmt(last.accidents)} road accidents in ${D.year}. Deaths were ${pct(last.deaths, prev.deaths) >= 0 ? 'up' : 'down'} ${Math.abs(pct(last.deaths, prev.deaths)).toFixed(1)}% on ${prev.year}.`;
  $('#sfStones').innerHTML = [
    milestone({ cap: 'Accidents', value: lakh(last.accidents), label: `in ${D.year}` }),
    milestone({ cap: 'Deaths', value: lakh(last.deaths), label: `in ${D.year}`, tone: 'red' }),
    milestone({ cap: 'Every hour', value: Math.round(last.deaths / (365 * 24)), label: 'people killed', tone: 'red' }),
    milestone({ cap: 'Severity', value: last.severity, label: 'deaths per 100 accidents', tone: 'green' }),
  ].join('');

  // trend
  $$('input[name="trendMetric"]').forEach((r) => r.addEventListener('change', () => { metric = r.value; trend(); }));
  trend();
  const grow = pct(last.deaths, first.deaths);
  $('#trendNote').textContent = `Deaths rose ${grow.toFixed(0)}% from ${fmt(first.deaths)} in ${first.year} to ${fmt(last.deaths)} in ${last.year}, while the number of accidents barely changed. Crashes are getting deadlier. The dip in 2020 is the COVID lockdown.`;

  // states
  const sel = $('#stateSelect');
  sel.innerHTML = [...D.states].sort((a, b) => a.name.localeCompare(b.name)).map((s) => `<option value="${esc(s.name)}">${esc(s.name)}</option>`).join('');
  sel.value = T.cityStateMap[state.city?.id] || 'Maharashtra';
  sel.addEventListener('change', stateCard);
  bus.addEventListener('city', (e) => { const st = T.cityStateMap[e.detail.id]; if (st) { sel.value = st; stateCard(); } });
  stateCard();
  $$('input[name="stateSort"]').forEach((r) => r.addEventListener('change', () => { sortBy = r.value; stateList(); }));
  $('#stateMore').addEventListener('click', () => { showAll = !showAll; stateList(); });
  stateList();

  // cities
  cities();

  // time of day
  hours();

  // causes and road users
  const causes = [...D.causes].sort((a, b) => (a.cause === 'Other causes') - (b.cause === 'Other causes') || b.deaths - a.deaths);
  bars('#causeBars', causes.map((c) => ({ label: c.cause, value: c.deaths })), last.deaths, `Share of all ${fmt(last.deaths)} deaths, by the rule broken.`);
  const users = [...D.roadUsers].sort((a, b) => (a.user === 'Others') - (b.user === 'Others') || b.deaths - a.deaths);
  bars('#userBars', users.map((u) => ({ label: u.user, value: u.deaths })), last.deaths, 'Share of all deaths, by how the person killed was travelling.');

  $('#facts').innerHTML = T.facts.map((f) => `<li><b>${esc(f.value)}</b><span>${esc(f.label)}<small>${esc(f.detail)}</small></span></li>`).join('');
  $('#tips').innerHTML = T.tips.map((t) => `<div class="tip"><h3>${esc(t.title)}</h3><p>${esc(t.text)}</p></div>`).join('');
  $('#samaritanText').textContent = T.goodSamaritan;
  $('#sfSource').innerHTML = `Source: <a href="${D.sourceUrl}" target="_blank" rel="noopener">${esc(D.source)}</a>. Figures are police-reported road accidents. Each table was checked against the report's all-India totals.`;
  $('#seeAccidents').addEventListener('click', () => { try { sessionStorage.setItem('trafficiq.filter', 'accident'); } catch { /* ignore */ } });
}

export function shown() {}

// Pushed detail pages: #safety/state/<name> and #safety/city/<name>
export function page(kind, name) {
  if (!D) return null;
  if (kind === 'state') return statePage(name);
  if (kind === 'city') return cityPage(name);
  return null;
}

function yearBars(obj, cls = '') {
  const ys = Object.entries(obj).filter(([, v]) => v != null);
  const max = Math.max(...ys.map(([, v]) => v));
  return `<div class="detailchart ${cls}">${ys.map(([y, v]) => `<div><span>${fmt(v)}</span><i style="height:${Math.max(6, (v / max) * 100)}px"></i><small>${y}</small></div>`).join('')}</div>`;
}

function statePage(name) {
  const s = D.states.find((x) => x.name === name);
  if (!s) return null;
  const last = D.trend[D.trend.length - 1];
  const rankD = [...D.states].sort((a, b) => b.deaths - a.deaths).indexOf(s) + 1;
  const rankA = [...D.states].sort((a, b) => b.accidents - a.accidents).indexOf(s) + 1;
  const ch = pct(s.deaths, s.deathsPrev), chA = pct(s.accidents, s.accidentsPrev);
  const cityId = Object.entries(T.cityStateMap).find(([, st]) => st === s.name)?.[0];
  const city = state.cities.find((c) => c.id === cityId);
  return {
    title: s.name,
    back: 'Safety',
    html: `
      <h1 class="largetitle">${esc(s.name)}</h1>
      <p class="lede">${s.ut ? 'Union Territory' : 'State'}, road accidents in ${D.year}</p>
      <div class="tiles tiles--3">
        ${milestone({ cap: 'Deaths', value: fmt(s.deaths), label: `rank ${rankD} in India`, tone: 'red' })}
        ${milestone({ cap: 'Accidents', value: fmt(s.accidents), label: `rank ${rankA} in India` })}
        ${milestone({ cap: 'Per 100', value: sev(s).toFixed(1), label: `India: ${last.severity}`, tone: sev(s) > last.severity ? 'red' : 'green' })}
      </div>
      <h2 class="grouphead">Compared with ${D.year - 1}</h2>
      <div class="group">
        <div class="linkrow"><span class="linkrow__label">Deaths</span><span class="linkrow__value ${ch > 0 ? 'is-up' : 'is-down'}">${ch > 0 ? '▲' : '▼'} ${Math.abs(ch).toFixed(1)}%</span></div>
        <div class="linkrow"><span class="linkrow__label">Accidents</span><span class="linkrow__value ${chA > 0 ? 'is-up' : 'is-down'}">${chA > 0 ? '▲' : '▼'} ${Math.abs(chA).toFixed(1)}%</span></div>
        <div class="linkrow"><span class="linkrow__label">Share of India's road deaths</span><span class="linkrow__value">${((s.deaths / last.deaths) * 100).toFixed(1)}%</span></div>
      </div>
      <h2 class="grouphead">Deaths each year</h2>
      <div class="group group--pad">${yearBars(s.deathsByYear)}</div>
      <p class="footnote">${sev(s) > last.severity
        ? `In simple words: a crash in ${esc(s.name)} is more likely to kill someone than the average crash in India.`
        : `In simple words: a crash in ${esc(s.name)} is less likely to kill someone than the average crash in India.`}</p>
      ${city ? `<a class="btn btn--primary btn--block detailbtn" href="#live" data-city="${city.id}">See live traffic in ${esc(city.name)}</a>` : ''}
      <p class="footnote">Source: ${esc(D.source)}.</p>`,
    mount(el) { wireCityButton(el); },
  };
}

function cityPage(name) {
  const c = D.cities.find((x) => x.name === name);
  if (!c) return null;
  const all = [...D.cities].sort((a, b) => b.deaths - a.deaths);
  const ch = pct(c.deaths, c.deathsPrev), chA = pct(c.accidents, c.accidentsPrev);
  const city = state.cities.find((x) => x.name === c.name);
  return {
    title: c.name,
    back: 'Safety',
    html: `
      <h1 class="largetitle">${esc(c.name)}</h1>
      <p class="lede">Road accidents in ${D.year}. Rank ${all.indexOf(c) + 1} of India's 50 biggest cities by deaths.</p>
      <div class="tiles tiles--3">
        ${milestone({ cap: 'Deaths', value: fmt(c.deaths), label: `in ${D.year}`, tone: 'red' })}
        ${milestone({ cap: 'Accidents', value: fmt(c.accidents), label: `in ${D.year}` })}
        ${milestone({ cap: 'Injured', value: fmt(c.injured), label: `in ${D.year}`, tone: 'blue' })}
      </div>
      <h2 class="grouphead">Compared with ${D.year - 1}</h2>
      <div class="group">
        <div class="linkrow"><span class="linkrow__label">Deaths</span><span class="linkrow__value ${ch > 0 ? 'is-up' : 'is-down'}">${ch > 0 ? '▲' : '▼'} ${Math.abs(ch).toFixed(1)}% (${fmt(c.deathsPrev)} → ${fmt(c.deaths)})</span></div>
        <div class="linkrow"><span class="linkrow__label">Accidents</span><span class="linkrow__value ${chA > 0 ? 'is-up' : 'is-down'}">${chA > 0 ? '▲' : '▼'} ${Math.abs(chA).toFixed(1)}%</span></div>
        <div class="linkrow"><span class="linkrow__label">Deaths per 100 accidents</span><span class="linkrow__value">${sev(c).toFixed(1)}</span></div>
      </div>
      ${city ? `<a class="btn btn--primary btn--block detailbtn" href="#live" data-city="${city.id}">See live traffic in ${esc(city.name)}</a>` : ''}
      <p class="footnote">Source: ${esc(D.source)}.</p>`,
    mount(el) { wireCityButton(el); },
  };
}

function wireCityButton(el) {
  const b = el.querySelector('[data-city]');
  if (b) b.addEventListener('click', () => setCity(b.dataset.city));
}

function trend() {
  const rows = D.trend, W = 640, H = 220, pad = { l: 46, r: 12, t: 16, b: 26 };
  const vals = rows.map((r) => r[metric]);
  const max = Math.max(...vals) * 1.08, min = metric === 'severity' ? 0 : 0;
  const x = (i) => pad.l + (i / (rows.length - 1)) * (W - pad.l - pad.r);
  const y = (v) => H - pad.b - ((v - min) / (max - min)) * (H - pad.t - pad.b);
  const fmtAxis = (v) => (v === 0 ? '0' : metric === 'severity' ? v.toFixed(0) : v >= 100000 ? `${(v / 100000).toFixed(1)}L` : `${Math.round(v / 1000)}k`);
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => min + f * (max - min));
  const line = rows.map((r, i) => `${x(i)},${y(r[metric])}`).join(' ');
  const color = metric === 'deaths' ? '#FF453A' : metric === 'accidents' ? '#F2C230' : '#FF9F0A';
  const lastI = rows.length - 1;
  $('#trendChart').setAttribute('aria-label', `${metric} from ${rows[0].year} to ${rows[lastI].year}`);
  $('#trendChart').innerHTML = `<svg viewBox="0 0 ${W} ${H}">
    ${ticks.map((t) => `<line x1="${pad.l}" x2="${W - pad.r}" y1="${y(t)}" y2="${y(t)}" stroke="rgba(84,84,88,.5)" stroke-width="1"/>
      <text x="${pad.l - 8}" y="${y(t) + 4}" text-anchor="end">${fmtAxis(t)}</text>`).join('')}
    ${rows.map((r, i) => (i % 3 === 0 || i === lastI) ? `<text x="${x(i)}" y="${H - 6}" text-anchor="middle">${r.year}</text>` : '').join('')}
    <polyline points="${x(0)},${y(min)} ${line} ${x(lastI)},${y(min)}" fill="${color}" fill-opacity=".14" stroke="none"/>
    <polyline points="${line}" fill="none" stroke="${color}" stroke-width="2.5" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>
    ${rows.map((r, i) => `<circle cx="${x(i)}" cy="${y(r[metric])}" r="${i === lastI ? 4.5 : 2.5}" fill="${color}"><title>${r.year}: ${metric === 'severity' ? r.severity : fmt(r[metric])}</title></circle>`).join('')}
    <text class="trend__last" x="${x(lastI) - 6}" y="${y(rows[lastI][metric]) - 10}" text-anchor="end">${metric === 'severity' ? rows[lastI].severity : fmt(rows[lastI][metric])}</text>
  </svg>`;
}

function stateCard() {
  const s = D.states.find((x) => x.name === $('#stateSelect').value);
  if (!s) return;
  const byDeaths = [...D.states].sort((a, b) => b.deaths - a.deaths);
  const rank = byDeaths.indexOf(s) + 1;
  const ch = pct(s.deaths, s.deathsPrev);
  const india = D.trend[D.trend.length - 1].severity;
  const years = Object.entries(s.deathsByYear).filter(([, v]) => v != null);
  const max = Math.max(...years.map(([, v]) => v));
  $('#stateCard').innerHTML = `
    <div class="tiles tiles--3">
      ${milestone({ cap: 'Deaths', value: fmt(s.deaths), label: `rank ${rank} of ${D.states.length}`, tone: 'red' })}
      ${milestone({ cap: 'Accidents', value: fmt(s.accidents), label: `in ${D.year}` })}
      ${milestone({ cap: 'Per 100', value: sev(s).toFixed(1), label: `India: ${india}`, tone: sev(s) > india ? 'red' : 'green' })}
    </div>
    <div class="group group--pad statecard__trend">
      <p class="statecard__line"><b class="${ch > 0 ? 'is-up' : 'is-down'}">${ch > 0 ? '▲' : '▼'} ${Math.abs(ch).toFixed(1)}%</b> deaths compared with ${D.year - 1}</p>
      <div class="mini" aria-label="Deaths each year">
        ${years.map(([y, v]) => `<div class="mini__col"><span>${fmt(v)}</span><i style="height:${Math.max(6, (v / max) * 64)}px"></i><small>${y}</small></div>`).join('')}
      </div>
    </div>
    <div class="group"><a class="linkrow linkrow--go" href="#safety/state/${encodeURIComponent(s.name)}"><span class="linkrow__label">More about ${esc(s.name)}</span></a></div>`;
}

function stateList() {
  const key = { deaths: (s) => s.deaths, accidents: (s) => s.accidents, severity: (s) => (s.accidents >= 1000 ? sev(s) : -1) }[sortBy];
  const rows = [...D.states].sort((a, b) => key(b) - key(a)).filter((s) => sortBy !== 'severity' || s.accidents >= 1000);
  const shown = showAll ? rows : rows.slice(0, 10);
  const top = key(rows[0]);
  const mine = $('#stateSelect').value;
  $('#stateList').innerHTML = shown.map((s, i) => {
    const v = key(s);
    const val = sortBy === 'severity' ? v.toFixed(1) : fmt(v);
    const sub = sortBy === 'severity' ? `${fmt(s.deaths)} deaths in ${fmt(s.accidents)} accidents` : sortBy === 'deaths' ? `${fmt(s.accidents)} accidents` : `${fmt(s.deaths)} deaths`;
    return `<li><a class="rank rank--go${s.name === mine ? ' is-mine' : ''}" href="#safety/state/${encodeURIComponent(s.name)}"><span class="rank__n">${i + 1}</span>
      <span class="rank__body"><span class="rank__name">${esc(s.name)}</span><span class="rank__sub">${sub}</span>
      <span class="rank__bar"><i style="width:${(v / top) * 100}%"></i></span></span>
      <span class="rank__val">${val}</span></a></li>`;
  }).join('');
  $('#stateMore').textContent = showAll ? 'Show top 10 only' : `Show all ${rows.length} states and UTs`;
}

function cities() {
  const all = [...D.cities].sort((a, b) => b.deaths - a.deaths);
  const rows = T.focusCities.map((n) => D.cities.find((c) => c.name === n)).filter(Boolean).sort((a, b) => b.deaths - a.deaths);
  const top = rows[0].deaths;
  $('#cityList2').innerHTML = rows.map((c) => {
    const ch = pct(c.deaths, c.deathsPrev);
    return `<li><a class="rank rank--go" href="#safety/city/${encodeURIComponent(c.name)}"><span class="rank__n">${all.indexOf(c) + 1}</span>
      <span class="rank__body"><span class="rank__name">${esc(c.name)}</span>
      <span class="rank__sub">${fmt(c.accidents)} accidents · <span class="${ch > 0 ? 'is-up' : 'is-down'}">${ch > 0 ? '▲' : '▼'} ${Math.abs(ch).toFixed(1)}% deaths</span></span>
      <span class="rank__bar"><i style="width:${(c.deaths / top) * 100}%"></i></span></span>
      <span class="rank__val">${fmt(c.deaths)}<small>deaths</small></span></a></li>`;
  }).join('');
  const total = D.cities.reduce((s, c) => s + c.deaths, 0);
  $('#cityNote').textContent = `Number on the left: rank among India's 50 biggest cities by deaths. These 50 cities had ${fmt(total)} deaths in ${D.year}, and ${esc(all[0].name)} had the most.`;
}

function hours() {
  const rows = D.timeOfDay.filter((r) => r.slot !== 'Unknown');
  const total = D.timeOfDay.reduce((s, r) => s + r.accidents, 0);
  const max = Math.max(...rows.map((r) => r.accidents));
  const short = ['6–9a', '9–12', '12–3p', '3–6p', '6–9p', '9–12a', '12–3a', '3–6a'];
  $('#hourChart').setAttribute('aria-label', 'Accidents by time of day');
  $('#hourChart').innerHTML = rows.map((r, i) => `<div class="hours__col${r.accidents === max ? ' is-peak' : ''}" title="${esc(r.slot)}: ${fmt(r.accidents)}">
      <span>${((r.accidents / total) * 100).toFixed(0)}%</span><i style="height:${(r.accidents / max) * 100}px"></i><small>${short[i]}</small></div>`).join('');
  const peak = rows.find((r) => r.accidents === max);
  $('#hourNote').textContent = `${peak.slot} is the most dangerous time: ${fmt(peak.accidents)} accidents, ${((peak.accidents / total) * 100).toFixed(1)}% of the year's total.`;
}

function bars(sel, rows, total, note) {
  const max = Math.max(...rows.map((r) => r.value));
  $(sel).innerHTML = rows.map((r) => `<div class="barrow"><span>${esc(r.label)}<small>${fmt(r.value)}</small></span>
      <span class="barrow__track"><i style="width:${(r.value / max) * 100}%"></i></span>
      <span class="barrow__val">${((r.value / total) * 100).toFixed(1)}%</span></div>`).join('')
    + `<p class="footnote footnote--in">${esc(note)}</p>`;
}
