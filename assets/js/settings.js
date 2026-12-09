// Settings page (opens over any section, with a back button).
import { $, $$, esc, state, bus, mapTheme, setMapTheme } from './app.js';
import { isLive, keySource, live } from './tomtom.js';

const ICON = {
  live: '<svg viewBox="0 0 24 24"><path d="M2 12h3l3-8 4 16 3-8h7" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  pin: '<svg viewBox="0 0 24 24"><path d="M12 2a7 7 0 0 0-7 7c0 5 7 13 7 13s7-8 7-13a7 7 0 0 0-7-7zm0 9.5A2.5 2.5 0 1 1 12 6a2.5 2.5 0 0 1 0 5.5z"/></svg>',
  moon: '<svg viewBox="0 0 24 24"><path d="M20 15.3A8 8 0 0 1 8.7 4 8 8 0 1 0 20 15.3z"/></svg>',
  phone: '<svg viewBox="0 0 24 24"><rect x="6" y="2" width="12" height="20" rx="3"/></svg>',
  laptop: '<svg viewBox="0 0 24 24"><path d="M4 5h16v10H4zM2 17h20v2H2z"/></svg>',
  lock: '<svg viewBox="0 0 24 24"><path d="M7 10V7a5 5 0 0 1 10 0v3h1v12H6V10zm2 0h6V7a3 3 0 0 0-6 0z"/></svg>',
  doc: '<svg viewBox="0 0 24 24"><path d="M6 2h9l5 5v15H6zm8 1.5V8h4.5z"/></svg>',
  code: '<svg viewBox="0 0 24 24"><path d="M8.6 16.6L4 12l4.6-4.6L7.2 6 1.2 12l6 6zm6.8 0L20 12l-4.6-4.6L16.8 6l6 6-6 6z"/></svg>',
  person: '<svg viewBox="0 0 24 24"><path d="M12 12a5 5 0 1 0 0-10 5 5 0 0 0 0 10zm0 2c-4 0-8 2-8 5v3h16v-3c0-3-4-5-8-5z"/></svg>',
};
const icon = (k, bg) => `<span class="linkrow__icon" style="background:${bg}">${ICON[k]}</span>`;

function liveText() {
  if (isLive()) return keySource() === 'yours' ? 'On (your key)' : 'On';
  return keySource() === 'none' ? 'Off' : 'Quota used';
}

export function page() {
  const theme = mapTheme();
  return {
    title: 'Settings',
    back: { live: 'Live', plan: 'Directions', camera: 'AI Camera', challan: 'Challan', safety: 'Safety' }[state.view] || 'Back',
    html: `
      <div class="settings-hero">
        <img src="assets/icons/icon.svg" alt="" width="72" height="72">
        <div><h1 class="largetitle">Settings</h1><p class="lede">TrafficIQ for Indian roads</p></div>
      </div>

      <h2 class="grouphead">Traffic</h2>
      <div class="group">
        <button type="button" class="linkrow linkrow--go js-key">${icon('live', '#30B158')}<span class="linkrow__label">Live traffic<small>Jams, accidents and travel times from TomTom</small></span><span class="linkrow__value" id="setLive">${liveText()}</span></button>
        <button type="button" class="linkrow linkrow--go js-city">${icon('pin', '#0A84FF')}<span class="linkrow__label">City</span><span class="linkrow__value js-cityname">${esc(state.city?.name || '')}</span></button>
        <div class="linkrow">${icon('moon', '#5E5CE6')}<span class="linkrow__label">Map style</span>
          <div class="segmented segmented--small" role="radiogroup" aria-label="Map style">
            <label><input type="radio" name="mapTheme" value="night" ${theme === 'night' ? 'checked' : ''}><span>Dark</span></label>
            <label><input type="radio" name="mapTheme" value="day" ${theme === 'day' ? 'checked' : ''}><span>Light</span></label>
          </div></div>
      </div>

      <h2 class="grouphead">Use it like an app</h2>
      <div class="group">
        <details class="disclosure disclosure--row"><summary><span class="linkrow__inline">${icon('phone', '#FF9F0A')}iPhone or iPad</span></summary>
          <p>Open the site in Safari, tap the Share button, then <b>Add to Home Screen</b>. TrafficIQ then opens full screen with its own icon.</p></details>
        <details class="disclosure disclosure--row"><summary><span class="linkrow__inline">${icon('phone', '#30B158')}Android</span></summary>
          <p>Open the site in Chrome, tap the ⋮ menu, then <b>Install app</b> or <b>Add to Home screen</b>.</p></details>
        <details class="disclosure disclosure--row"><summary><span class="linkrow__inline">${icon('laptop', '#8E8E93')}Mac</span></summary>
          <p>In Safari, choose <b>File → Add to Dock</b>. In Chrome, use the install button at the right of the address bar.</p></details>
      </div>

      <h2 class="grouphead">Privacy</h2>
      <div class="group">
        <div class="linkrow">${icon('lock', '#636366')}<span class="linkrow__label">Photos and videos stay on your device<small>The AI camera runs inside your browser. Nothing is uploaded.</small></span></div>
        <div class="linkrow">${icon('pin', '#636366')}<span class="linkrow__label">Location only when you ask<small>Used only when you tap a location button, and never stored.</small></span></div>
      </div>

      <h2 class="grouphead">About</h2>
      <div class="group">
        <a class="linkrow linkrow--go" href="https://morth.gov.in/road-accident-in-india" target="_blank" rel="noopener">${icon('doc', '#FF453A')}<span class="linkrow__label">Road-safety data<small>Ministry of Road Transport and Highways</small></span></a>
        <a class="linkrow linkrow--go" href="https://echallan.parivahan.gov.in/" target="_blank" rel="noopener">${icon('doc', '#F2A81E')}<span class="linkrow__label">Pay or check challans<small>Parivahan e-Challan</small></span></a>
        <a class="linkrow linkrow--go" href="https://github.com/Shravaanii/trafficiq" target="_blank" rel="noopener">${icon('code', '#3A3A3C')}<span class="linkrow__label">Source code<small>Open source under AGPL-3.0</small></span></a>
        <a class="linkrow linkrow--go" href="https://github.com/Shravaanii" target="_blank" rel="noopener">${icon('person', '#0F5B3A')}<span class="linkrow__label">Made by Shravani Chavan</span></a>
      </div>
      <p class="footnote">Map and traffic data © TomTom and © OpenStreetMap contributors. Fines are a guide, not legal advice.</p>`,
    mount(el) {
      $$('input[name="mapTheme"]', el).forEach((r) => r.addEventListener('change', () => setMapTheme(r.value)));
      const repaint = () => { const v = $('#setLive', el); if (v) v.textContent = liveText(); };
      live.addEventListener('change', repaint);
      bus.addEventListener('live', repaint);
    },
  };
}
