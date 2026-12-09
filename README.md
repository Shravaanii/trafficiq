# TrafficIQ

<img src="assets/icons/icon-512.png" alt="TrafficIQ app icon: a road that loops into a Q around a glowing amber eye" width="120">

**Traffic intelligence for Indian roads.** Live jams and accidents, a commute planner that knows today's traffic, an AI traffic camera that runs on your phone, a challan fine checker and road-safety facts. It covers India only, with ready-made views for Mumbai, Delhi, Bengaluru, Chennai, Kolkata, Hyderabad and Pune.

**Live site:** https://shravaanii.github.io/trafficiq/

It looks and works like an iPhone app: a bottom tab bar, large titles, Apple Maps-style sheets you drag up and down, pages that slide in with a back button (swipe from the left edge to go back), a Settings screen, and iOS lists, switches and segmented controls. On a Mac or a wide screen the tab bar becomes a macOS-style sidebar. On a phone, tap **Share → Add to Home Screen** (iPhone) or **Install app** (Android) and it opens full screen with its own icon, like a native app.

![TrafficIQ on a phone: AI camera, challan check and road safety](docs/images/phone.png)

![AI traffic camera counting vehicles on a jammed Indian road](docs/images/ai-camera.png)

## What it does

| Section | What you get | Powered by |
|---|---|---|
| **Live** | Traffic colours on every road, plus a list of jams, accidents, closures and road works with the delay each one adds. Filter by type, jump to any incident, or check the area around you. | TomTom Traffic Flow and Incident Details |
| **Directions** | Up to 3 routes with live travel time, arrival time, delay caused by traffic, fuel cost in ₹ and CO₂. **Best time to leave** checks the same trip for the next 3 hours. | TomTom Search and Routing |
| **AI camera** | Point your phone at a road (photo, video or live camera). It counts cars, two-wheelers, buses and trucks, works out passenger car units (PCU) and how packed the road is. Runs fully on your device; nothing is uploaded. | YOLO11n + ONNX Runtime Web |
| **Challan** | Tick offences and see the fine under the all-India Motor Vehicles Act or Delhi Traffic Police's list, first time or repeat, with a link to pay on Parivahan. | MV (Amendment) Act 2019, Delhi Traffic Police |
| **Safety** | One-tap emergency numbers (112, 108, 1033); deaths and accidents every year since 2005; your state's numbers and 5-year trend; all 36 states and UTs ranked, each with its own page; India's big cities; the most dangerous time of day; causes of death; who gets killed; and the Good Samaritan law. | MoRTH *Road Accidents in India 2024* |

![Challan fine checker](docs/images/challan-check.png)

![Road-safety facts for India](docs/images/road-safety.png)

## The logo

A road that loops into a **Q** (for IQ) and doubles as a magnifying glass. In the middle, an amber "eye" watches the traffic; a streak of light races round the loop like a car, and faint radar rings show it is sensing live. Colours come from Indian highway signs (green) and signal amber. The source is `assets/icons/icon.svg`.

## How the AI camera works

1. The photo or video frame is resized to 640 × 640 with grey padding (the same letterboxing the model was trained with).
2. **YOLO11n**, exported to ONNX, runs in the browser through **ONNX Runtime Web** (WebAssembly). One frame takes about 0.4 seconds on a laptop.
3. Boxes below 25% confidence are dropped, then overlapping boxes of the same class are merged (non-maximum suppression, IoU 0.45).
4. Each vehicle is converted to **passenger car units** using the Indian Roads Congress urban values (IRC:86): car 1, two-wheeler 0.5, bicycle 0.5, bus 3, truck 3.
5. The **road status** comes from how much of the picture is covered by vehicles (overlaps counted once), capped by the vehicle count so one bus close to the camera is not called a jam:

| Picture covered | Status | Needs at least |
|---|---|---|
| under 8% | Free-flowing | 1 vehicle |
| 8–18% | Light | 1 vehicle |
| 18–30% | Moderate | 3 vehicles |
| 30–45% | Heavy | 8 vehicles |
| 45% and more | Gridlock | 15 vehicles |

**Tested:** the browser detector gives exactly the same counts as the Python Ultralytics reference on all test photos (`tests/detector_test.html`).

**Known limits:** the model was trained on the COCO dataset, which has no auto-rickshaw class, so autos are counted as cars, trucks or motorcycles. It works best on a wide daytime view of the road from above.

## Live traffic and demo mode

Live data needs a free TomTom key. Without one the site still works in **demo mode**: the map shows clearly labelled sample incidents, and routes come from OpenStreetMap (OSRM) without traffic. If the daily free quota runs out, the site switches to demo mode by itself.

**To turn on live traffic for everyone:**

1. Make a free account at [my.tomtom.com](https://my.tomtom.com) (no card needed).
2. Open **API & SDK Keys** and copy your key (or click **Create Key**). Make sure it includes Map Display API, Traffic API, Search API and Routing API.
3. Open `assets/js/config.js` and paste the key between the quotes: `TOMTOM_KEY: 'your-key'`.
4. In the TomTom dashboard, limit the key to `https://shravaanii.github.io` so other sites cannot use it.

Visitors can also paste their own key from the **Demo / Live traffic** button at the top. It is saved only in their browser.

The free plan gives 50,000 map tiles and 2,500 other requests a day. TrafficIQ saves quota by reusing answers for 3 minutes and by refreshing the live map only while the page is open.

## Run it on your computer

The site is plain HTML, CSS and JavaScript with no build step. Browsers block data files when you double-click `index.html`, so start a small local server:

```bash
git clone https://github.com/Shravaanii/trafficiq.git
cd trafficiq
python -m http.server 8000
```

Then open http://localhost:8000.

## Project structure

```
trafficiq/
├── index.html              # the whole app shell
├── manifest.webmanifest    # lets phones install it like an app
├── sw.js                   # offline app shell (live traffic is never cached)
├── assets/
│   ├── css/style.css       # iPhone-style design system (iOS dark mode)
│   ├── icons/              # app logo (SVG) and home-screen icons
│   ├── js/
│   │   ├── app.js          # tab bar, draggable sheets, city picker, key, toasts
│   │   ├── config.js       # TomTom key and refresh settings
│   │   ├── tomtom.js       # TomTom + OpenStreetMap fallbacks, caching, errors
│   │   ├── live.js         # live map and incident list
│   │   ├── planner.js      # routes, costs, best time to leave
│   │   ├── detector.js     # YOLO11n in the browser, PCU and road status
│   │   ├── camera.js       # photo, video and live camera
│   │   ├── challan.js      # fine calculator
│   │   ├── safety.js       # road-safety section and state/city pages
│   │   ├── settings.js     # settings page
│   │   └── signs.js        # Indian road-sign map markers and stat tiles
│   └── vendor/leaflet/     # Leaflet 1.9.4 map library
├── data/
│   ├── cities.json         # city centres and India bounds
│   ├── challan.json        # offences, sections and fines with sources
│   ├── road_accidents.json # numbers from MoRTH's report (made by tools/build_safety_data.py)
│   └── safety.json         # key facts, tips and emergency numbers
├── models/yolo11n.onnx     # vehicle detector (10 MB)
├── samples/                # sample road photos for the AI camera
├── tools/
│   ├── build_safety_data.py # reads MoRTH's PDF report and checks every table
│   ├── export_model.py     # exports YOLO11n to ONNX
│   └── reference_counts.py # Python reference counts for testing
└── tests/                  # detector test page, photos and reference counts
```

## Built with

- **HTML, CSS, JavaScript** (ES modules, no framework) for the website
- **Python** (Ultralytics, pdfplumber) to export the model, make reference counts and pull the road-safety numbers out of the government PDF
- [Leaflet](https://leafletjs.com) for maps, [TomTom APIs](https://developer.tomtom.com) for live traffic, search and routing
- [ONNX Runtime Web](https://onnxruntime.ai) to run [YOLO11n](https://docs.ultralytics.com/models/yolo11/) in the browser
- [OpenStreetMap](https://www.openstreetmap.org/copyright), [Nominatim](https://nominatim.org) and [OSRM](https://project-osrm.org) for demo mode
- The phone's own system font (San Francisco on iPhone), so it feels native

## Data sources

- Fines: [Motor Vehicles (Amendment) Act 2019 penalty table, PIB](https://pib.gov.in/PressReleasePage.aspx?PRID=1580971) and [Delhi Traffic Police notice of fines](https://traffic.delhipolice.gov.in/en/node/24). Many states have notified their own amounts, so check your state's traffic police site or [Parivahan e-Challan](https://echallan.parivahan.gov.in/).
- Road safety: [Road Accidents in India 2024, Ministry of Road Transport and Highways](https://morth.gov.in/road-accident-in-india), released June 2026. The data builder also reads the 2023 edition.

The challan checker is a guide, not legal advice.

### Updating the road-safety numbers

The ministry publishes a new *Road Accidents in India* report every year. To update the site:

```bash
pip install pdfplumber
python tools/build_safety_data.py path/to/Road-Accidents-in-India-<year>.pdf
```

The script reads seven tables (long-term trend, states, cities, time of day, causes and road users), checks that every table adds up to the report's all-India totals, and writes `data/road_accidents.json`. If any table does not add up, it stops and says which one.

## Licence

TrafficIQ is released under the **GNU AGPL-3.0**, because it ships the YOLO11n model, which Ultralytics publishes under AGPL-3.0. Leaflet (BSD-2-Clause) keeps its own licence, included in its folder. Map and traffic data belong to TomTom and OpenStreetMap contributors; follow their terms when you use your own keys.

---

Made by **Shravani Chavan** · [GitHub](https://github.com/Shravaanii) · [LinkedIn](https://linkedin.com/in/shravani-chavan-)
