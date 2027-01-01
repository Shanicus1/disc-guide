/* Course weather on the main page: a searchable list of the real local courses. Each course opens to show the wind on every hole.
   Live data from Open-Meteo. Names and positions match COURSES in game.html; the two Fairgrounds layouts share one entry.
   dirs = compass bearing from tee to basket for holes 1, 2, 3…, measured from OpenStreetMap (© contributors, ODbL).
   Only Fort Steilacoom has its holes mapped there (Jan 2027). Elsewhere the player picks each direction, saved on their device. */
(() => {
  const COURSES = [   // id, name, city, county, holes, lat, lon, dirs
    ["nad", "NAD Park", "Bremerton", "Kitsap", 18, 47.5793, -122.6944],
    ["fair", "Kitsap Fairgrounds", "Bremerton", "Kitsap", 18, 47.6327, -122.6688],
    ["fred", "Fredericksen Wilderness Park", "Poulsbo", "Kitsap", 18, 47.7629, -122.6380],
    ["cka", "Chief Kitsap Academy", "Poulsbo", "Kitsap", 9, 47.73, -122.62],
    ["vanzee", "Van Zee Park", "Port Orchard", "Kitsap", 9, 47.5246, -122.6443],
    ["horseshoe", "Horseshoe Lake", "Port Orchard", "Kitsap", 18, 47.4056, -122.6728],
    ["battle", "Battle Point Park", "Bainbridge Island", "Kitsap", 9, 47.66, -122.55],
    ["hjc", "HJ Carroll Park", "Chimacum", "Jefferson", 9, 48.0188, -122.7761],
    ["camas", "Camas Prairie", "Port Townsend", "Jefferson", 18, 48.1164, -122.7747],
    ["rainshadow", "Rainshadow Disc Golf Park", "Sequim", "Clallam", 18, 48.0457, -122.9843],
    ["ftsteil-nw", "Fort Steilacoom NW", "Lakewood", "Pierce", 18, 47.1833, -122.5628, [350, 343, 279, 113, 307, 220, 257, 98, 135, 287, 277, 65, 116, 290, 115, 16, 279, 118]],
  ].map(([id, name, city, county, holes, lat, lon, dirs]) => ({ id, name, city, county, holes, lat, lon, dirs }));
  const SKY = { 0: ["☀️", "Clear"], 1: ["🌤️", "Mostly clear"], 2: ["⛅", "Partly cloudy"], 3: ["☁️", "Overcast"], 45: ["🌫️", "Fog"], 48: ["🌫️", "Fog"],
    51: ["🌦️", "Drizzle"], 53: ["🌦️", "Drizzle"], 55: ["🌦️", "Drizzle"], 56: ["🌧️", "Freezing drizzle"], 57: ["🌧️", "Freezing drizzle"],
    61: ["🌧️", "Light rain"], 63: ["🌧️", "Rain"], 65: ["🌧️", "Heavy rain"], 66: ["🌧️", "Freezing rain"], 67: ["🌧️", "Freezing rain"],
    71: ["🌨️", "Light snow"], 73: ["🌨️", "Snow"], 75: ["🌨️", "Heavy snow"], 77: ["🌨️", "Snow"], 80: ["🌦️", "Showers"], 81: ["🌦️", "Showers"], 82: ["🌧️", "Heavy showers"],
    85: ["🌨️", "Snow showers"], 86: ["🌨️", "Snow showers"], 95: ["⛈️", "Thunderstorm"], 96: ["⛈️", "Thunderstorm"], 99: ["⛈️", "Thunderstorm"] };
  const KEY = "dg-course-weather-2", DIRS = "dg-hole-dirs-1", FRESH = 15 * 60e3, OLDEST = 3 * 3600e3;
  const root = document.getElementById("courses");
  if (!root) return;

  const css = document.createElement("style");
  css.textContent = `
  #courses .wx-c{background:var(--card);border:1px solid var(--line);border-radius:14px;margin:8px 0}
  #courses .wx-c[open]{border-color:var(--green)}
  #courses summary{list-style:none;cursor:pointer;display:flex;gap:12px;align-items:center;padding:11px 14px;line-height:1.35}
  #courses summary::-webkit-details-marker{display:none}
  #courses summary::after{content:"+";color:var(--muted);font-size:1.2rem;width:.7em;text-align:center;flex:none} #courses .wx-c[open] summary::after{content:"\\2212"}
  #courses summary>div{flex:1;min-width:0} #courses summary b{display:block;font-size:.95rem}
  #courses summary span,.wx-note{color:var(--muted);font-size:.82rem}
  #courses summary>.wx-now{flex:none;max-width:60%;text-align:right;font-variant-numeric:tabular-nums}
  .wx-in{padding:0 14px 12px} .wx-note{margin:4px 0 8px;line-height:1.45} .wx-note a{color:var(--green)}
  .wx-h{display:flex;align-items:center;gap:10px;min-height:44px;border-top:1px solid var(--line);font-size:.9rem}
  .wx-h>b{width:4.2em;flex:none} .wx-h>.wx-w{flex:1;text-align:right} .wx-h>.wx-d{color:var(--muted)}
  .wx-h select{font:inherit;min-height:36px;border-radius:8px;border:1px solid var(--line);background:var(--card);color:var(--ink);padding:0 6px}
  .wx-n{white-space:nowrap}
  .wx-a{display:inline-block;width:1.2em;text-align:center;color:var(--green);font-weight:800}
  .wx-retry{font:inherit;color:var(--green);background:none;border:0;padding:0;text-decoration:underline;cursor:pointer}`;
  document.head.appendChild(css);

  const get = k => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };
  const put = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
  const PTS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"], compass = d => PTS[Math.round(d / 45) % 8];
  // wind against the throw: 0 = blowing straight back at the tee, 90 = from the thrower's right
  const SIDE = ["Headwind", "Headwind from the right", "From the right", "Tailwind from the right", "Tailwind", "Tailwind from the left", "From the left", "Headwind from the left"];
  const dirs = get(DIRS) || {};
  let wx = null, loading = true, failed = false;

  const q = document.getElementById("cq"), list = document.createElement("div"), foot = document.createElement("p");
  foot.className = "wx-note"; foot.setAttribute("aria-live", "polite");
  const cards = COURSES.map(c => {
    const el = document.createElement("details");
    el.className = "wx-c"; el.id = "course-" + c.id;
    el.innerHTML = `<summary><div><b>${c.name}</b><span>${c.city}</span></div><div class="wx-now"></div></summary><div class="wx-in"></div>`;
    list.appendChild(el);
    return { c, el, now: el.querySelector(".wx-now"), body: el.querySelector(".wx-in") };
  });
  root.append(list, foot);

  function windAt(w, heading) {
    if (!w) return "";
    if (w.mph < 3) return "Little or no wind";
    const rel = ((w.from - heading) % 360 + 360) % 360;
    return `${SIDE[Math.round(rel / 45) % 8]} <span class="wx-n">${w.mph} mph <span class="wx-a" style="transform:rotate(${Math.round(rel + 180)}deg)" aria-hidden="true">↑</span></span>`;
  }
  function drawHoles({ c, body }, w) {
    const mine = dirs[c.id] || {};
    body.innerHTML = `<p class="wx-note">${c.dirs ? "Hole directions are from OpenStreetMap." : "These holes aren't mapped yet. Stand on the tee, check your phone's compass and pick the direction you throw. It's saved on this device."} Arrows show where the wind pushes your disc, with the basket straight up.</p>`
      + Array.from({ length: c.holes }, (_, i) => {
        const h = c.dirs ? c.dirs[i] : mine[i + 1], set = Number.isFinite(h);
        const pick = c.dirs ? `<span class="wx-d">plays ${compass(h)}</span>`
          : `<select data-hole="${i + 1}" aria-label="Direction hole ${i + 1} plays"><option value="">Direction</option>${PTS.map((p, k) => `<option value="${k * 45}"${set && h === k * 45 ? " selected" : ""}>Plays ${p}</option>`).join("")}</select>`;
        return `<div class="wx-h"><b>Hole ${i + 1}</b>${pick}<span class="wx-w">${set ? windAt(w, h) : ""}</span></div>`;
      }).join("");
  }
  function draw() {
    cards.forEach((k, i) => {
      const w = wx && wx.rows[i];
      if (w) {
        const [icon, sky] = SKY[w.code] || ["", "Weather"];
        const wind = w.mph < 1 ? "Calm" : `${compass(w.from)} ${w.mph} mph`, gust = w.gust >= w.mph + 5 ? `, gusts ${w.gust}` : "";
        k.now.innerHTML = `<b>${icon} ${w.t}° ${sky}</b><span>${wind}${gust}${w.rain === null ? "" : ` · ${w.rain}% rain`}</span>`;
      } else k.now.innerHTML = `<span>${loading ? "Checking…" : "No weather"}</span>`;
      if (k.el.open) drawHoles(k, w);
    });
    const at = wx && new Date(wx.at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }), again = `<button type="button" class="wx-retry">Try again</button>`;
    foot.innerHTML = (wx ? (failed ? `Couldn't refresh, so this is from ${at}. ${again} ` : `Updated ${at}. `) + "Wind is where it blows from, and trees can block or bend it. Rain is the chance over the next 6 hours. "
      : loading ? "Checking the weather… " : `Couldn't load the weather. ${again} `)
      + `Weather from <a href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo</a>, hole map © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors.`;
  }

  async function fetchRows() {
    const u = "https://api.open-meteo.com/v1/forecast?latitude=" + COURSES.map(c => c.lat).join(",") + "&longitude=" + COURSES.map(c => c.lon).join(",")
      + "&current=temperature_2m,weather_code,wind_speed_10m,wind_direction_10m,wind_gusts_10m&hourly=precipitation_probability&forecast_hours=6"
      + "&wind_speed_unit=mph&temperature_unit=fahrenheit&timezone=America%2FLos_Angeles";
    const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), 10000);
    try {
      const r = await fetch(u, { signal: ctl.signal });
      if (!r.ok) throw new Error("weather " + r.status);
      const list = await r.json();
      if (!Array.isArray(list) || list.length !== COURSES.length) throw new Error("weather: unexpected reply");
      return list.map(({ current: k, hourly }) => {
        const p = ((hourly && hourly.precipitation_probability) || []).filter(Number.isFinite);
        return { t: Math.round(k.temperature_2m), code: k.weather_code, mph: Math.round(k.wind_speed_10m), gust: Math.round(k.wind_gusts_10m), from: k.wind_direction_10m, rain: p.length ? Math.max(...p) : null };
      });
    } finally { clearTimeout(to); }
  }

  async function refresh() {
    const c = get(KEY), ok = c && Array.isArray(c.rows) && c.rows.length === COURSES.length, age = ok ? Date.now() - c.at : Infinity;
    wx = age < OLDEST ? c : null; failed = false; loading = age >= FRESH;
    draw();
    if (!loading) return;
    try { wx = { at: Date.now(), rows: await fetchRows() }; put(KEY, wx); }
    catch (e) { console.warn("Couldn't load course weather", e); failed = true; }
    loading = false; draw();
  }

  cards.forEach((k, i) => {
    k.el.addEventListener("toggle", () => { if (k.el.open) drawHoles(k, wx && wx.rows[i]); });
    k.body.addEventListener("change", e => {
      const hole = e.target.dataset.hole, v = e.target.value; if (!hole) return;
      const d = dirs[k.c.id] ||= {};
      if (v === "") delete d[hole]; else d[hole] = +v;
      put(DIRS, dirs);
      e.target.closest(".wx-h").querySelector(".wx-w").innerHTML = v === "" ? "" : windAt(wx && wx.rows[i], +v);
    });
  });
  foot.addEventListener("click", e => { if (e.target.closest(".wx-retry") && !loading) refresh(); });
  function search() {
    const words = q.value.trim().toLowerCase().split(/\s+/).filter(Boolean); let n = 0;
    cards.forEach(({ c, el }) => { const t = `${c.name} ${c.city} ${c.county} county`.toLowerCase(), hit = words.every(w => t.includes(w)); el.hidden = !hit; n += hit; });
    document.getElementById("cc").textContent = `${n} course${n === 1 ? "" : "s"}`;
    document.getElementById("cnone").hidden = n > 0;
  }
  q.addEventListener("input", search);
  search(); refresh();
})();
