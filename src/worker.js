import { DATA } from "./data.js";
import { ASSETS } from "./assets.js";
import { FONTS } from "./fonts.js";

const GOVS = DATA.governorates;
const STORE = DATA.pharmacies || {};
const SHARKIA_URL = "http://www.sharkia.gov.eg/services/Health_services/pharmacy.aspx";

const JSON_HEADERS = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store",
};

function json(body, status) {
  return new Response(JSON.stringify(body), { status: status || 200, headers: JSON_HEADERS });
}

function norm(s) {
  return String(s || "")
    .toLowerCase()
    .replace(/[\u064B-\u0652\u0640\u0670]/g, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function haversine(lat1, lon1, lat2, lon2) {
  const R = 6371000;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return Math.round(2 * R * Math.asin(Math.sqrt(a)));
}

function stripTags(s) {
  return String(s || "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

function parseSharkia(html) {
  const rows = html.match(/<tr[\s\S]*?<\/tr>/gi) || [];
  const out = [];
  for (const row of rows) {
    const cells = [];
    const re = /<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi;
    let m;
    while ((m = re.exec(row))) cells.push(stripTags(m[1]));
    if (cells.length < 4) continue;
    if (!/^\d+$/.test(cells[0])) continue;
    const name = cells[1];
    const area = cells[2];
    const address = cells[3];
    const phone = (cells[4] || "").replace(/[^\d+]/g, "");
    if (!name || !area) continue;
    out.push({ name: name, area: area, address: address, phone: phone });
  }
  return out;
}

async function liveSharkia() {
  try {
    const cache = caches.default;
    const key = new Request("https://manaweb.internal/live-sharkia-v2");
    const hit = await cache.match(key);
    if (hit) return await hit.json();

    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 7000);
    const res = await fetch(SHARKIA_URL, {
      signal: ctrl.signal,
      headers: { "user-agent": "Mozilla/5.0 (compatible; manaweb/1.0)", accept: "text/html" },
      cf: { cacheTtl: 900, cacheEverything: true },
    });
    clearTimeout(timer);
    if (!res.ok) return null;
    const html = await res.text();
    const parsed = parseSharkia(html);
    if (parsed.length < 5) return null;

    const result = { rows: parsed, fetched_at: new Date().toISOString() };
    const put = new Response(JSON.stringify(result), {
      headers: { "content-type": "application/json", "cache-control": "max-age=1800" },
    });
    await cache.put(key, put);
    return result;
  } catch (e) {
    return null;
  }
}

// A governorate only has a real roster when it publishes a duty table with a
// date and a place. An undated night-pharmacy list or a general directory is
// not a roster: it never proves a pharmacy is on duty tonight.
// Egypt runs on Africa/Cairo, and a UTC date is still yesterday for the first
// two hours of every Cairo day, which marked tonight's roster as out of date.
function cairoToday() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Cairo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function rosterInfo(g) {
  if (g.roster === "dated" && g.roster_date) {
    const date = String(g.roster_date).slice(0, 10);
    return { roster: "dated", date, tonight: date === cairoToday() };
  }
  if (g.kind === "duty") return { roster: "undated", date: null, tonight: false };
  return { roster: "none", date: null, tonight: false };
}

function govMeta(g) {
  const r = rosterInfo(g);
  return {
    id: g.id,
    name: g.name,
    kind: g.kind,
    count: g.count,
    source_label: g.source_label,
    source_url: g.source_url,
    checked_at: g.checked_at,
    note: g.note,
    roster: r.roster,
    roster_date: r.date,
    tonight: r.tonight,
    coverage: "partial",
  };
}

function isValidPhone(p) {
  const d = String(p || "").replace(/\D/g, "");
  return /^01[0125]\d{8}$/.test(d) || /^0[2-9]\d{7,8}$/.test(d);
}

function dutyItems(gov, live) {
  const src = gov.kind === "duty" ? "official" : "directory";
  const items = live && gov.id === "sharkia" ? liveItems(gov, live) : (STORE[gov.id] || []);
  return items.map((it) => {
    const out = { ...it, src: src };
    if (out.phone && !isValidPhone(out.phone)) out.phone_unverified = true;
    return out;
  });
}

// Rows backed by an official duty table always come before directory rows.
function srcRank(it) {
  return it.src === "official" ? 0 : 1;
}

function liveItems(gov, live) {
  const base = STORE[gov.id] || [];
  const byName = new Map();
  for (const it of base) {
    byName.set(norm(it.name.replace(/^صيدلية\s+/, "")), it);
  }
  return live.rows.map((r, i) => {
    const known = byName.get(norm(r.name));
    return {
      id: "live-" + i,
      name: /^صيدلية/.test(r.name) ? r.name : "صيدلية " + r.name,
      area: r.area,
      address: r.address,
      phone: r.phone || (known && known.phone) || "",
      lat: known ? known.lat : null,
      lng: known ? known.lng : null,
      geo: known ? known.geo : "none",
    };
  });
}

async function handleDuty(url) {
  const id = url.searchParams.get("gov");
  const gov = GOVS.find((g) => g.id === id);
  if (!gov) return json({ error: "unknown governorate" }, 400);

  const lat = parseFloat(url.searchParams.get("lat"));
  const lng = parseFloat(url.searchParams.get("lng"));
  const hasLoc = isFinite(lat) && isFinite(lng);
  const n = Math.min(Math.max(parseInt(url.searchParams.get("n") || "40", 10) || 40, 1), 120);
  const q = norm(url.searchParams.get("q") || "");

  let live = null;
  if (gov.id === "sharkia") live = await liveSharkia();

  let items = dutyItems(gov, live);

  if (q) {
    items = items.filter((it) => {
      const hay = norm([it.name, it.area, it.address].join(" "));
      return hay.indexOf(q) !== -1;
    });
  }

  if (hasLoc) {
    items = items
      .map((it) => (it.lat != null && it.lng != null ? { ...it, dist: haversine(lat, lng, it.lat, it.lng) } : { ...it, dist: null }))
      .sort((a, b) => srcRank(a) - srcRank(b) || (a.dist == null ? 1 : b.dist == null ? -1 : a.dist - b.dist));
  } else if (gov.kind !== "duty") {
    items = items.slice().sort((a, b) => srcRank(a) - srcRank(b) || a.name.localeCompare(b.name, "ar"));
  }

  const total = items.length;
  const meta = govMeta(gov);
  meta.total = total;
  meta.live = !!(live && gov.id === "sharkia");
  if (meta.live) meta.fetched_at = live.fetched_at;
  if (!hasLoc) meta.no_location = true;

  return json({ items: items.slice(0, n), meta: meta });
}

export default {
  async fetch(request) {
    const url = new URL(request.url);
    const path = url.pathname;
    if (path.startsWith("/f/")) {
      const b64 = FONTS[path.slice(3)];
      if (b64) {
        const bin = atob(b64);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        return new Response(bytes, {
          headers: { "content-type": "font/woff2", "cache-control": "public, max-age=31536000, immutable" },
        });
      }
    }

    if (path === "/api/health") {
      const total = GOVS.reduce((s, g) => s + g.count, 0);
      return json({ ok: true, governorates: GOVS.length, pharmacies: total, generated_at: DATA.generated_at });
    }

    if (path === "/api/govs") {
      return json({ governorates: GOVS.map(govMeta), generated_at: DATA.generated_at });
    }

    if (path === "/api/duty") {
      return handleDuty(url);
    }

    let key = path;
    if (key === "/" || key === "") key = "/index.html";
    if (key === "/app" || key === "/app/") key = "/app.html";

    const asset = ASSETS[key];
    if (!asset) return new Response("Not found", { status: 404, headers: { "content-type": "text/plain; charset=utf-8" } });

    const isHtml = asset.type.indexOf("text/html") === 0;
    return new Response(asset.body, {
      headers: {
        "content-type": asset.type,
        "cache-control": "no-cache",
        "x-content-type-options": "nosniff",
      },
    });
  },
};
