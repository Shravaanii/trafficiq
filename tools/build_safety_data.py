"""Build data/road_accidents.json from MoRTH's yearly "Road Accidents in India" PDF.

    pip install pdfplumber
    python tools/build_safety_data.py path/to/Road-Accidents-in-India-<year>.pdf

Works with the 2023 report and later editions that keep the same table layout.
Reads seven tables, checks every table against the all-India totals printed in
the report, and stops with an error if anything does not add up.

Tables used
  1.6  Long-term trends since 2005 (accidents, deaths, injuries, severity)
  3.1  Accidents and deaths by traffic-rule violation
  4.5  Deaths by road-user category
  5.1  Accidents by State/UT, last 5 years
  5.6  Deaths by State/UT, last 5 years
  6.2  Accidents and deaths in the 50 million-plus cities
  7.3  Accidents by time of day
"""
from __future__ import annotations

import json
import re
import sys
from pathlib import Path

import pdfplumber

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "data" / "road_accidents.json"

# Canonical State/UT names and the words that identify them in any edition of the report.
STATES = {
    "Andhra Pradesh": ["andhra"], "Arunachal Pradesh": ["arunachal"], "Assam": ["assam"], "Bihar": ["bihar"],
    "Chhattisgarh": ["chhattisgarh"], "Goa": ["goa"], "Gujarat": ["gujarat"], "Haryana": ["haryana"],
    "Himachal Pradesh": ["himachal"], "Jharkhand": ["jharkhand"], "Karnataka": ["karnataka"], "Kerala": ["kerala"],
    "Madhya Pradesh": ["madhya"], "Maharashtra": ["maharashtra"], "Manipur": ["manipur"], "Meghalaya": ["meghalaya"],
    "Mizoram": ["mizoram"], "Nagaland": ["nagaland"], "Odisha": ["odisha"], "Punjab": ["punjab"],
    "Rajasthan": ["rajasthan"], "Sikkim": ["sikkim"], "Tamil Nadu": ["tamil"], "Telangana": ["telangana"],
    "Tripura": ["tripura"], "Uttarakhand": ["uttarakhand", "uttrakhand"], "Uttar Pradesh": ["uttar pradesh"],
    "West Bengal": ["west bengal"], "Andaman & Nicobar Islands": ["andaman"], "Chandigarh": ["chandigarh"],
    "Dadra & Nagar Haveli and Daman & Diu": ["haveli"], "Daman & Diu": ["daman and diu", "daman & diu"],
    "Delhi": ["delhi"], "Jammu & Kashmir": ["j & k", "j&k", "jammu"], "Ladakh": ["ladakh"],
    "Lakshadweep": ["lakshadweep"], "Puducherry": ["puducherry"],
}
UNION_TERRITORIES = set(list(STATES)[28:])

# Filled in from Table 1.6 (the report's own all-India totals for the latest year).
TOTAL = {"year": 0, "accidents": 0, "deaths": 0}


def num(tok: str) -> int | None:
    tok = tok.replace(",", "")
    return int(tok) if re.fullmatch(r"-?\d+", tok) else None


def is_num(tok: str) -> bool:
    return bool(re.fullmatch(r"-?[\d,]+(\.\d+)?", tok)) or tok in {"NA", "Na"}


def page_with(pdf, *needles: str) -> str:
    """Text of the first page that contains every needle, ignoring case and spacing (skips the contents pages)."""
    squash = lambda t: re.sub(r"\s+", " ", t).lower()
    pages = pdf.pages
    for i in range(20, len(pages)):
        text = pages[i].extract_text() or ""
        if all(squash(n) in squash(text) for n in needles):
            # Long tables continue on the next page ("table contd..."): read that page too.
            if "contd" in text.lower() and i + 1 < len(pages):
                text += "\n" + (pages[i + 1].extract_text() or "")
            return text
    raise SystemExit(f"Could not find a page containing: {needles}")


def check(name: str, got: int, want: int) -> None:
    if got != want:
        raise SystemExit(f"{name}: rows add up to {got:,} but the report's total is {want:,}")
    print(f"  ok  {name}: {got:,}")


def trends(pdf) -> list[dict]:
    text = page_with(pdf, "Long term trends in major parameters", "Severity", "2005")
    rows = []
    for m in re.finditer(r"^(20\d\d) ([\d,]+) ([\d,]+) \(([\d.]+)\) ([\d,]+) ([\d,]+) ([\d.]+)$", text, re.M):
        y, acc, fatal, _, killed, injured, sev = m.groups()
        rows.append({"year": int(y), "accidents": num(acc), "fatalAccidents": num(fatal),
                     "deaths": num(killed), "injured": num(injured), "severity": float(sev)})
    years = [r["year"] for r in rows]
    if not years or years != list(range(2005, years[-1] + 1)):
        raise SystemExit("Table 1.6: expected every year from 2005 to the report year")
    TOTAL.update(year=years[-1], accidents=rows[-1]["accidents"], deaths=rows[-1]["deaths"])
    print(f"  ok  Table 1.6: {years[0]}-{years[-1]}, {TOTAL['accidents']:,} accidents and {TOTAL['deaths']:,} deaths in {years[-1]}")
    return rows


def canonical(name: str) -> str | None:
    n = " ".join(name.lower().replace("*", " ").replace("#", " ").split())
    if "haveli" in n:  # merged UT; must be checked before "daman and diu"
        return "Dadra & Nagar Haveli and Daman & Diu"
    if "uttar pradesh" in n:
        return "Uttar Pradesh"
    for canon, keys in STATES.items():
        if any(k in n for k in keys):
            return canon
    return None


def state_table(pdf, extra_cols: int, *needles: str) -> dict[str, list[int | None]]:
    """Rows: S.No, name, 5 yearly values, `extra_cols` change/rank columns. Names may wrap onto the lines around."""
    lines = page_with(pdf, *needles).splitlines()
    out = {}
    for i, line in enumerate(lines):
        toks = line.split()
        if not toks or not toks[0].isdigit() or not 1 <= int(toks[0]) <= 40:
            continue
        rest = toks[1:]
        k = next((j for j, t in enumerate(rest) if is_num(t)), len(rest))
        name, nums = " ".join(rest[:k]), rest[k:]
        if not all(is_num(t) for t in nums) or len(nums) < extra_cols + 2:
            continue
        if not name:  # name wrapped onto the lines above and below (those lines hold only words)
            around = [lines[j] for j in (i - 1, i + 1) if 0 <= j < len(lines) and not re.search(r"\d", lines[j])]
            name = " ".join(around)
        canon = canonical(name)
        if not canon or canon in out:
            continue
        years = nums[: len(nums) - extra_cols][-5:]
        years = [None] * (5 - len(years)) + [num(t) if t not in {"NA", "Na"} else None for t in years]
        out[canon] = years
    return out


def states(pdf) -> list[dict]:
    acc = state_table(pdf, 7, "wise distribution of number of road accidents during", "Andhra Pradesh")
    dea = state_table(pdf, 6, "number of persons killed in", "and ranking", "Andhra Pradesh")
    # Daman & Diu was merged into Dadra & Nagar Haveli in 2020, so its own row is not used.
    rows = []
    for name in STATES:
        if name == "Daman & Diu":
            continue
        if name not in acc or name not in dea:
            raise SystemExit(f"Tables 5.1/5.6: no row found for {name}")
        a, d = acc[name], dea[name]
        rows.append({
            "name": name, "ut": name in UNION_TERRITORIES,
            "accidents": a[4], "accidentsPrev": a[3],
            "deaths": d[4], "deathsPrev": d[3],
            "deathsByYear": dict(zip(range(TOTAL["year"] - 4, TOTAL["year"] + 1), d)),
        })
    check("Table 5.1 accidents", sum(r["accidents"] for r in rows), TOTAL['accidents'])
    check("Table 5.6 deaths", sum(r["deaths"] for r in rows), TOTAL['deaths'])
    return rows


def cities(pdf) -> list[dict]:
    text = page_with(pdf, "Million-Plus Cities", "Agra", "Ahmedabad", "Total")
    rows = []
    for line in text.splitlines():
        toks = line.split()
        if len(toks) < 14 or not toks[0].isdigit():
            continue
        tail = toks[-12:]
        if not all(is_num(t) for t in tail):
            continue
        name = " ".join(toks[1:-12])
        a22, a23, _, _, k22, k23, _, rank, i22, i23, _, _ = (num(t) for t in tail)
        rows.append({"name": name, "accidents": a23, "accidentsPrev": a22,
                     "deaths": k23, "deathsPrev": k22, "deathRank": rank, "injured": i23})
    if len(rows) != 50:
        raise SystemExit(f"Table 6.2: expected 50 cities, found {len(rows)}")
    m = re.search(r"^Total ([\d,]+) ([\d,]+) ([\d,]+) ([\d,]+)", text, re.M)
    check("Table 6.2 city deaths", sum(r["deaths"] for r in rows), num(m.group(4)))
    return rows


def time_of_day(pdf) -> list[dict]:
    text = page_with(pdf, "Number of Road Accidents by time interval of day")
    labels = ["6 am to 9 am", "9 am to noon", "Noon to 3 pm", "3 pm to 6 pm",
              "6 pm to 9 pm", "9 pm to midnight", "Midnight to 3 am", "3 am to 6 am", "Unknown"]
    counts = []
    for line in text.splitlines():
        toks = line.replace("hrs", "").split()
        nums = [t for t in toks if is_num(t)]
        if len(nums) >= 10 and all(is_num(t) for t in toks[-10:]):
            counts.append(num(toks[-2]))  # latest year is the 9th of 10 values
        if len(counts) == len(labels):
            break
    rows = [{"slot": l, "accidents": c} for l, c in zip(labels, counts)]
    check("Table 7.3 accidents", sum(r["accidents"] for r in rows), TOTAL['accidents'])
    return rows


def violations(pdf) -> list[dict]:
    text = page_with(pdf, "traffic rules violation during", "Over-speeding", "% share of total")
    names = [("Over-speeding", "Over-speeding"), ("Drunken driving", "Drunk driving or drugs"),
             ("Driving on wrong side", "Wrong side or lane indiscipline"),
             ("Jumping red light", "Jumping a red light"), ("Use of mobile phone", "Using a mobile phone"),
             ("Others", "Other causes")]
    lines = text.splitlines()
    rows = []
    for key, label in names:
        for i, line in enumerate(lines):
            if not line.lower().startswith(key.lower()):
                continue
            nums = [t for t in line.split() if is_num(t)]
            if len(nums) < 9:  # numbers on the next line (long labels wrap)
                nums = [t for t in lines[i + 1].split() if is_num(t)]
            if len(nums) >= 9:
                rows.append({"cause": label, "accidents": num(nums[3]), "deaths": num(nums[4])})
                break
    check("Table 3.1 accidents", sum(r["accidents"] for r in rows), TOTAL['accidents'])
    check("Table 3.1 deaths", sum(r["deaths"] for r in rows), TOTAL['deaths'])
    return rows


def road_users(pdf) -> list[dict]:
    text = page_with(pdf, "Persons killed in Accidents Classified by the type of impacting", "Pedestrian")
    keys = [("pedestrian", "Pedestrians"), ("bicycles", "Cyclists"), ("twowheelers", "Two-wheeler riders"),
            ("autorickshaws", "Auto-rickshaw users"), ("carstaxis", "Car, taxi and van users"),
            ("truckslorries", "Truck users"), ("buses", "Bus users"),
            ("othernon", "E-rickshaws and other non-motor"), ("othersothermotor", "Others")]
    squeeze = lambda t: re.sub(r"[^a-z]", "", t.lower())
    lines = text.splitlines()
    rows = []
    for key, label in keys:
        for i, line in enumerate(lines):
            if not squeeze(line).startswith(key):
                continue
            found = None
            # numbers sit on the label's own line, or on a nearby line when the label wraps
            for cand in [line] + lines[i + 1:i + 3]:
                nums = [t for t in cand.split() if is_num(t)]
                if cand is not line and re.search(r"[a-z]{3}", cand.lower()) and "share" in cand.lower():
                    break
                if len(nums) >= 9:
                    found = num(nums[8])
                    break
            if found is not None:
                rows.append({"user": label, "deaths": found})
                break
    check("Table 4.5 deaths", sum(r["deaths"] for r in rows), TOTAL['deaths'])
    return rows


def main() -> None:
    if len(sys.argv) != 2:
        raise SystemExit(__doc__)
    with pdfplumber.open(sys.argv[1]) as pdf:
        print("Reading and checking tables:")
        trend = trends(pdf)
        data = {
            "year": TOTAL["year"],
            "source": f"Road Accidents in India {TOTAL['year']}, Transport Research Wing, Ministry of Road Transport and Highways",
            "sourceUrl": "https://morth.gov.in/road-accident-in-india",
            "trend": trend,
            "states": states(pdf),
            "cities": cities(pdf),
            "timeOfDay": time_of_day(pdf),
            "causes": violations(pdf),
            "roadUsers": road_users(pdf),
        }
    OUT.write_text(json.dumps(data, indent=1, ensure_ascii=False))
    print(f"Saved {OUT.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
