# -*- coding: utf-8 -*-
"""Build data/pharmacies.json from verified sources."""
import csv, json, re, unicodedata
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "data" / "pharmacies.json"

# --- Sharkia: official night-pharmacy list, transcribed from the governorate page
#     http://www.sharkia.gov.eg/services/Health_services/pharmacy.aspx (checked 2026-12-08)
SHARKIA = [
    ("الأمانة", "ههيا", "شارع الجمهورية", "0552564933", 30.674626, 31.5865269, "center"),
    ("منيا القمح الجديدة", "منيا القمح", "شارع هندسة الري", "0122090022", 30.5187171, 31.3421884, "rooftop"),
    ("الزهور", "فاقوس", "ترعة المنيا بفاقوس", "0553974502", 30.7292723, 31.7977797, "approx"),
    ("السيد يوسف", "كفر صقر", "حي النصر", "0115225110", 30.7952668, 31.6283047, "rooftop"),
    ("يونس", "أبو حماد", "كوبري المركز", "0553407776", 30.5444506, 31.6798484, "rooftop"),
    ("عمرو", "القرين - أبو حماد", "الشيخ حمدة", "0553405370", 30.5492172, 31.6860921, "rooftop"),
    ("نبيل مجاهد", "الزقازيق", "المنتزة", "0552302436", 30.5884216, 31.5072857, "rooftop"),
    ("هبة الرحمن", "الزقازيق", "بجوار مستشفى الجامعة", "0552309525", 30.5854649, 31.4896059, "rooftop"),
    ("مينا", "الزقازيق", "مساكن التجنيد", "0552270272", 30.5762855, 31.5141013, "rooftop"),
]

def norm_phone(p):
    """Return (local_number, is_valid). Egyptian mobile: 01x + 8 digits. Landline: 0 + area code + 7-8 digits."""
    d = re.sub(r"\D", "", p or "")
    if d.startswith("0020"):
        d = d[2:]
    if d.startswith("20") and len(d) in (11, 12):
        d = "0" + d[2:]
    if re.fullmatch(r"01[0125]\d{8}", d):
        return d, True
    if re.fullmatch(r"0[2-9]\d{7,8}", d):
        return d, True
    return d, False

def clean_name(n):
    n = re.sub(r"[\ue000-\uf8ff\u200b-\u200f]", "", n or "")
    n = re.sub(r"[()]", " ", n)
    n = re.sub(r"\s{2,}", " ", n).strip(" -–")
    return n


def tidy_pharmacy_name(n):
    n = clean_name(n)
    if not n:
        return ""
    ar_runs = [r.strip(" -–/,") for r in re.findall(r"[\u0600-\u06FF][\u0600-\u06FF\s\d./-]*", n)]
    ar_runs = [r for r in ar_runs if r and len(r) > 1]
    name = ""
    if ar_runs:
        ar_runs.sort(key=len, reverse=True)
        name = ar_runs[0]
        if name.strip() in ("صيدلية", "صيدليه", "صيدليات") and len(ar_runs) > 1:
            name = ar_runs[1]
    if len(name) < 4:
        latin = re.findall(r"[A-Za-z][A-Za-z0-9 .&'/-]*", n)
        latin = [l.strip() for l in latin if len(l.strip()) > 2]
        if latin:
            latin.sort(key=len, reverse=True)
            name = latin[0]
    name = re.sub(r"\s{2,}", " ", name).strip(" -–/,")
    if not name or name.lower() in ("pharmacy", "صيدلية", "صيدليه"):
        name = re.sub(r"\s{2,}", " ", n).strip(" -–/,")[:60]
    if not name:
        return ""
    if not name.lower().startswith(("صيدلي", "pharmacy")):
        name = "صيدلية " + name
    return name


def arabic_share(s):
    if not s:
        return 0.0
    ar = sum(1 for ch in s if "\u0600" <= ch <= "\u06ff")
    letters = sum(1 for ch in s if ch.isalpha())
    return ar / letters if letters else 0.0

sharkia = []
for i, (name, area, addr, phone, lat, lng, geo) in enumerate(SHARKIA, 1):
    local, ok = norm_phone(phone)
    item = {
        "id": f"sh-{i:02d}",
        "name": f"صيدلية {name}",
        "area": area,
        "address": addr,
        "phone": local,
        "lat": lat,
        "lng": lng,
        "geo": geo,
    }
    if not ok:
        item["phone_unverified"] = True
    sharkia.append(item)

# --- Greater Cairo: public snapshot of maps listings (MIT-licensed Space data)
SRC = Path("/tmp/mw/hf.csv")
cairo = []
if SRC.exists():
    seen = set()
    for row in csv.DictReader(open(SRC, encoding="utf-8-sig")):
        phone, phone_ok = norm_phone(row.get("phone"))
        lat, lon = row.get("lat"), row.get("lon")
        if not phone_ok or not lat or not lon:
            continue
        name = tidy_pharmacy_name(row.get("name_ar") or row.get("name") or "")
        if not name or "veterinar" in name.lower() or "بيطر" in name:
            continue
        key = (name, phone)
        if key in seen:
            continue
        seen.add(key)
        addr = clean_name(row.get("address") or "")
        cairo.append({
            "id": "gc-%d" % len(cairo),
            "name": name,
            "area": "",
            "address": addr,
            "phone": phone,
            "lat": round(float(lat), 5),
            "lng": round(float(lon), 5),
            "geo": "rooftop",
        })

payload = {
    "generated_at": "2026-12-08",
    "governorates": [
        {
            "id": "sharkia",
            "name": "الشرقية",
            "kind": "duty",
            "count": len(sharkia),
            "source_label": "محافظة الشرقية — دليل الصيدليات الليلية",
            "source_url": "http://www.sharkia.gov.eg/services/Health_services/pharmacy.aspx",
            "checked_at": "2026-12-08",
            "note": "قائمة رسمية منشورة على بوابة محافظة الشرقية.",
        },
        {
            "id": "greater-cairo",
            "name": "القاهرة والجيزة",
            "kind": "directory",
            "count": len(cairo),
            "source_label": "دليل صيدليات عام (لقطة ديسمبر ٢٠٢٦)",
            "source_url": "https://huggingface.co/spaces/mohamedahenedy/cairo-pharmacies",
            "checked_at": "2026-12-01",
            "note": "أرقام وعناوين من دليل عام، مش قائمة مناوبة مؤكدة. اتصل قبل ما تنزل.",
        },
    ],
    "pharmacies": {"sharkia": sharkia, "greater-cairo": cairo},
}

OUT.parent.mkdir(parents=True, exist_ok=True)
OUT.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
print("sharkia", len(sharkia), "cairo", len(cairo), "bytes", OUT.stat().st_size)
