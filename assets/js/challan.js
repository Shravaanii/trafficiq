// Challan check: pick offences, see the fine under the central MV Act or Delhi's list.
import { $, $$, esc, inr } from './app.js';

let data, veh = 'twowheeler', rules = 'central', repeat = false, query = '';
const picked = new Set();
const qty = {};

export async function init() {
  data = await fetch('data/challan.json').then((r) => r.json());
  $$('input[name="veh"]').forEach((r) => r.addEventListener('change', () => { veh = r.value; paint(); }));
  $('#rulesSelect').addEventListener('change', (e) => { rules = e.target.value; paint(); });
  $('#totalBar').addEventListener('click', () => $('#totalBox').scrollIntoView({ behavior: 'smooth', block: 'start' }));
  $('#repeatToggle').addEventListener('change', (e) => { repeat = e.target.checked; paint(); });
  $('#offenceSearch').addEventListener('input', (e) => { query = e.target.value.trim().toLowerCase(); paint(); });
  $('#challanNotes').innerHTML = data.notes.map((n) => `<li>${esc(n)}</li>`).join('');
  const s = data.sources;
  $('#challanSources').innerHTML = `Sources: <a href="${s.central.url}" target="_blank" rel="noopener">${esc(s.central.name)}</a>; <a href="${s.delhi.url}" target="_blank" rel="noopener">${esc(s.delhi.name)}</a>. Amounts checked ${esc(data.updated)}. This is a guide, not legal advice.`;
  paint();
}

export function shown() {}

// Which amount applies for the chosen rules.
function amountFor(o) {
  const pick = (src, from) => {
    if (!src) return null;
    if (src.court) return { court: true, from };
    const r = repeat ? src.repeat : src.first;
    return { min: r[0], max: r[1], perUnit: src.perUnit, extra: src.extra, from };
  };
  if (rules === 'delhi') return pick(o.delhi, 'delhi') || pick(o.central, 'central') || { unknown: true };
  return pick(o.central, 'central') || { unknown: true, delhiHint: o.delhi && !o.delhi.court ? (repeat ? o.delhi.repeat : o.delhi.first)[1] : null };
}

function money(a, n = 0) {
  if (a.court) return 'Court';
  if (a.unknown) return 'Varies';
  const add = a.perUnit ? a.perUnit.amount * n : 0;
  if (a.min === null) return `Up to ${inr(a.max + add)}`;
  if (a.min === a.max) return inr(a.min + add);
  return `${inr(a.min + add)}–${inr(a.max + add).slice(1)}`;
}

function subline(o, a) {
  const bits = [`Section ${o.section}`];
  if (a.from === 'central' && rules === 'delhi') bits.push('central amount');
  if (a.perUnit) bits.push(`plus ${inr(a.perUnit.amount)} per ${a.perUnit.unit}`);
  if (a.unknown) bits.push(a.delhiHint ? `set by each state (Delhi: ${inr(a.delhiHint)})` : 'set by each state');
  if (a.extra) bits.push(a.extra.toLowerCase());
  return bits.join(', ');
}

function paint() {
  const list = data.offences.filter((o) => o.vehicles.includes(veh) && (!query || o.name.toLowerCase().includes(query) || o.section.includes(query)));
  // Drop picks that no longer apply to this vehicle.
  for (const id of [...picked]) if (!data.offences.find((o) => o.id === id).vehicles.includes(veh)) picked.delete(id);

  $('#offenceList').innerHTML = list.length ? list.map((o) => {
    const a = amountFor(o), on = picked.has(o.id);
    return `<li><label class="offence${on ? ' is-on' : ''}">
      <input type="checkbox" data-id="${o.id}" ${on ? 'checked' : ''}>
      <span><span class="offence__name">${esc(o.name)}</span><span class="offence__sec">${esc(subline(o, a))}</span></span>
      <span class="offence__amt">${money(a, qty[o.id] || 0)}${a.court ? '<small>judge decides</small>' : ''}</span>
      ${a.perUnit && on ? `<span class="offence__qty">How many ${esc(a.perUnit.unit)}s? <input type="number" min="0" max="99" value="${qty[o.id] || 0}" data-qty="${o.id}" aria-label="Number of ${esc(a.perUnit.unit)}s"></span>` : ''}
    </label></li>`;
  }).join('') : '<li class="empty">No offence matches that search for this vehicle.</li>';

  $$('#offenceList input[type="checkbox"]').forEach((c) => c.addEventListener('change', () => {
    if (c.checked) picked.add(c.dataset.id); else picked.delete(c.dataset.id);
    paint();
  }));
  $$('#offenceList input[data-qty]').forEach((q) => {
    q.addEventListener('input', () => { qty[q.dataset.qty] = Math.max(0, Math.min(99, +q.value || 0)); paintTotal(); });
  });
  paintTotal();
}

function paintTotal() {
  let min = 0, max = 0, court = 0, unknown = 0;
  const lines = [];
  for (const id of picked) {
    const o = data.offences.find((x) => x.id === id), a = amountFor(o), n = qty[id] || 0;
    if (a.court) court++;
    else if (a.unknown) unknown++;
    else {
      const add = a.perUnit ? a.perUnit.amount * n : 0;
      min += (a.min ?? 0) + add; max += a.max + add;
    }
    lines.push(`<li><span>${esc(o.name)}</span><b>${money(a, n)}</b></li>`);
  }
  $('#totalValue').textContent = min === max ? inr(max) : `${inr(min)}–${inr(max).slice(1)}`;
  $('#totalValue').classList.toggle('is-range', min !== max);
  $('#totalBarValue').textContent = $('#totalValue').textContent;
  $('#totalBar').hidden = !picked.size;
  const parts = [];
  if (!picked.size) parts.push('Tick the offences.');
  else {
    parts.push(`${picked.size} offence${picked.size > 1 ? 's' : ''}, ${repeat ? 'repeat' : 'first'} time, ${rules === 'delhi' ? 'Delhi rates' : 'all-India rates'}.`);
    if (court) parts.push(`Plus ${court} sent to court, where the judge sets the amount.`);
    if (unknown) parts.push(`${unknown} not included because each state sets its own amount.`);
  }
  $('#totalSub').textContent = parts.join(' ');
  $('#totalLines').innerHTML = lines.join('');
}
