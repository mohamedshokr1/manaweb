(function () {
  var state = { govs: [], gov: null, items: [], meta: null, loc: null, q: "" };
  var $ = function (id) { return document.getElementById(id); };
  var listEl = $("list"), emptyEl = $("empty"), noteEl = $("note"), srcEl = $("src");

  function arDate(d) {
    try {
      return d.toLocaleDateString("ar-EG-u-nu-latn", { weekday: "long", day: "numeric", month: "long" });
    } catch (e) {
      return d.toISOString().slice(0, 10);
    }
  }

  function fmtDist(m) {
    if (m == null) return "";
    if (m < 950) return Math.round(m / 10) * 10 + " م";
    var km = m / 1000;
    return (km < 10 ? km.toFixed(1) : Math.round(km)) + " كم";
  }

  function telHref(p) {
    if (!p) return "";
    var d = String(p).replace(/[^\d+]/g, "");
    if (d.indexOf("+") === 0) return "tel:" + d;
    if (d.indexOf("00") === 0) return "tel:+" + d.slice(2);
    if (d.indexOf("0") === 0) return "tel:+20" + d.slice(1);
    return "tel:" + d;
  }

  function mapHref(it) {
    if (it.lat && it.lng) return "https://www.google.com/maps/search/?api=1&query=" + it.lat + "," + it.lng;
    var q = [it.name, it.address, it.area].filter(Boolean).join(" ");
    return "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(q);
  }

  function renderNote() {
    var m = state.meta;
    if (!m) { noteEl.hidden = true; return; }
    var html = "";
    if (m.kind === "duty") {
      html = "<div>" + m.note + (m.live ? " القائمة دي متقروءة من المصدر دلوقتي." : "") + "</div>";
    } else {
      html = "<div><strong>مش قائمة مناوبة.</strong> " + m.note + "</div>";
    }
    noteEl.innerHTML = html;
    noteEl.hidden = false;
  }

  function render() {
    var items = state.items;
    listEl.innerHTML = "";
    $("count").textContent = (state.meta ? state.meta.total : items.length).toLocaleString("en-US");
    $("countLabel").textContent = state.meta && state.meta.kind === "duty" ? "صيدلية ليلية" : "صيدلية في الدليل";
    renderNote();

    if (!items.length) { emptyEl.hidden = false; return; }
    emptyEl.hidden = true;

    var frag = document.createDocumentFragment();
    items.forEach(function (it, i) {
      var li = document.createElement("li");
      li.className = "row enter";
      li.style.animationDelay = Math.min(i * 24, 240) + "ms";

      var main = document.createElement("div");
      main.className = "main";
      var nm = document.createElement("div");
      nm.className = "name";
      nm.textContent = it.name;
      var meta = document.createElement("div");
      meta.className = "meta";
      var bits = [];
      if (it.area) bits.push(it.area);
      if (it.address) bits.push(it.address);
      meta.textContent = bits.join(" · ");

      var phoneEl = document.createElement("div");
      phoneEl.className = "phone";
      if (it.phone) {
        var ph = document.createElement("span");
        ph.className = "num";
        ph.setAttribute("dir", "ltr");
        ph.textContent = it.phone;
        phoneEl.appendChild(ph);
        if (it.phone_unverified) {
          var un = document.createElement("span");
          un.className = "unverified";
          un.textContent = "رقم غير مؤكد";
          phoneEl.appendChild(un);
        }
      }
      main.appendChild(nm);

      var dist = document.createElement("div");
      dist.className = "dist";
      if (it.dist != null) {
        dist.innerHTML = (it.geo === "rooftop" ? "" : '<span class="approx">≈ </span>') + fmtDist(it.dist);
      } else {
        dist.hidden = true;
      }

      var acts = document.createElement("div");
      acts.className = "acts";
      if (it.phone && !it.phone_unverified) {
        var call = document.createElement("a");
        call.className = "act primary";
        call.href = telHref(it.phone);
        call.textContent = "اتصال";
        acts.appendChild(call);
      }
      var map = document.createElement("a");
      map.className = "act";
      map.href = mapHref(it);
      map.target = "_blank";
      map.rel = "noopener";
      map.textContent = "الخريطة";
      acts.appendChild(map);

      li.appendChild(main);
      li.appendChild(meta);
      li.appendChild(phoneEl);
      li.appendChild(dist);
      li.appendChild(acts);
      frag.appendChild(li);
    });
    listEl.appendChild(frag);
  }

  function renderSource() {
    var m = state.meta;
    if (!m) { srcEl.innerHTML = ""; return; }
    var parts = [];
    parts.push('المصدر: <a href="' + m.source_url + '" target="_blank" rel="noopener">' + m.source_label + "</a>");
    parts.push("آخر تحديث: " + m.checked_at);
    if (m.kind !== "duty") parts.push("الأرقام والعناوين من دليل عام، مش مضمونة. اتصل قبل ما تنزل.");
    srcEl.innerHTML = parts.join(" · ");
  }

  function load() {
    if (!state.gov) return;
    var url = "/api/duty?gov=" + encodeURIComponent(state.gov) + "&n=40";
    if (state.loc) url += "&lat=" + state.loc.lat + "&lng=" + state.loc.lng;
    if (state.q) url += "&q=" + encodeURIComponent(state.q);
    fetch(url)
      .then(function (r) { return r.json(); })
      .then(function (d) {
        state.items = d.items || [];
        state.meta = d.meta || null;
        render();
        renderSource();
      })
      .catch(function () {
        listEl.innerHTML = "";
        emptyEl.hidden = false;
        emptyEl.textContent = "حصلت مشكلة في التحميل. جرّب تحديث الصفحة.";
      });
  }

  function init() {
    $("today").textContent = arDate(new Date());
    fetch("/api/govs")
      .then(function (r) { return r.json(); })
      .then(function (d) {
        state.govs = d.governorates || [];
        var sel = $("gov");
        state.govs.forEach(function (g) {
          var o = document.createElement("option");
          o.value = g.id;
          o.textContent = g.name + " — " + g.count.toLocaleString("en-US");
          sel.appendChild(o);
        });
        var params = new URLSearchParams(location.search);
        var fromUrl = params.get("gov");
        if (fromUrl && state.govs.some(function (g) { return g.id === fromUrl; })) {
          state.gov = fromUrl;
        } else {
          var saved = null;
          try { saved = localStorage.getItem("manaweb.gov"); } catch (e) {}
          state.gov = state.govs.some(function (g) { return g.id === saved; }) ? saved : (state.govs[0] && state.govs[0].id);
        }
        var plat = parseFloat(params.get("lat")), plng = parseFloat(params.get("lng"));
        if (isFinite(plat) && isFinite(plng)) {
          state.loc = { lat: plat.toFixed(5), lng: plng.toFixed(5) };
          $("geoBtn").textContent = "موقعك متسجل";
        }
        var q0 = params.get("q");
        if (q0) { state.q = q0; $("q").value = q0; }
        sel.value = state.gov;
        sel.addEventListener("change", function () {
          state.gov = sel.value;
          try { localStorage.setItem("manaweb.gov", state.gov); } catch (e) {}
          load();
        });
        load();
      })
      .catch(function () {});

    var timer = null;
    $("q").addEventListener("input", function (e) {
      var v = e.target.value.trim();
      clearTimeout(timer);
      timer = setTimeout(function () { state.q = v; load(); }, 260);
    });

    $("geoBtn").addEventListener("click", function () {
      if (!navigator.geolocation) return;
      $("geoBtn").textContent = "بنجيب موقعك…";
      navigator.geolocation.getCurrentPosition(
        function (pos) {
          state.loc = { lat: pos.coords.latitude.toFixed(5), lng: pos.coords.longitude.toFixed(5) };
          $("geoBtn").textContent = "موقعك متسجل";
          load();
        },
        function () {
          $("geoBtn").textContent = "استخدم موقعي";
          noteEl.hidden = false;
          noteEl.innerHTML = "<div>مقدرناش نجيب موقعك. اختار المحافظة يدوي، وهنعرض الصيدليات بالترتيب الرسمي.</div>";
        },
        { enableHighAccuracy: false, timeout: 8000, maximumAge: 60000 }
      );
    });
  }

  init();
})();
