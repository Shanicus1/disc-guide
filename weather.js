/* Course weather drop-down for the bag guide pages (shane, tyler, guide-template).
   Adds itself under the Conditions bar. Live data from Open-Meteo, fetched only when opened.
   Names and positions match COURSES in game.html; the two Fairgrounds layouts share one row. */
(() => {
  const COURSES = [
    ["NAD Park", "Bremerton", 47.5793, -122.6944],
    ["Kitsap Fairgrounds", "Bremerton", 47.6327, -122.6688],
    ["Fredericksen Wilderness Park", "Poulsbo", 47.7629, -122.6380],
    ["Chief Kitsap Academy", "Poulsbo", 47.73, -122.62],
    ["Van Zee Park", "Port Orchard", 47.5246, -122.6443],
    ["Horseshoe Lake", "Port Orchard", 47.4056, -122.6728],
    ["Battle Point Park", "Bainbridge Island", 47.66, -122.55],
    ["HJ Carroll Park", "Chimacum", 48.0188, -122.7761],
    ["Camas Prairie", "Port Townsend", 48.1164, -122.7747],
    ["Rainshadow Disc Golf Park", "Sequim", 48.0457, -122.9843],
    ["Fort Steilacoom", "Lakewood", 47.1833, -122.5628],
  ];
  const SKY = { 0: ["☀️", "Clear"], 1: ["🌤️", "Mostly clear"], 2: ["⛅", "Partly cloudy"], 3: ["☁️", "Overcast"], 45: ["🌫️", "Fog"], 48: ["🌫️", "Fog"],
    51: ["🌦️", "Drizzle"], 53: ["🌦️", "Drizzle"], 55: ["🌦️", "Drizzle"], 56: ["🌧️", "Freezing drizzle"], 57: ["🌧️", "Freezing drizzle"],
    61: ["🌧️", "Light rain"], 63: ["🌧️", "Rain"], 65: ["🌧️", "Heavy rain"], 66: ["🌧️", "Freezing rain"], 67: ["🌧️", "Freezing rain"],
    71: ["🌨️", "Light snow"], 73: ["🌨️", "Snow"], 75: ["🌨️", "Heavy snow"], 77: ["🌨️", "Snow"], 80: ["🌦️", "Showers"], 81: ["🌦️", "Showers"], 82: ["🌧️", "Heavy showers"],
    85: ["🌨️", "Snow showers"], 86: ["🌨️", "Snow showers"], 95: ["⛈️", "Thunderstorm"], 96: ["⛈️", "Thunderstorm"], 99: ["⛈️", "Thunderstorm"] };
  const KEY = "dg-course-weather-1", FRESH = 15 * 60e3, OLDEST = 3 * 3600e3;
  const bar = document.querySelector("details.settings");
  if (!bar) return;

  const css = document.createElement("style");
  css.textContent = `
  #course-weather{position:static}   /* only the Conditions bar sticks */
  #course-weather[open] .set-edit{display:inline}
  .wx-sum{flex:1;min-width:0;font-weight:600}
  .wx-row{display:flex;justify-content:space-between;gap:12px;padding:8px 0;border-top:1px solid var(--line);font-size:.9rem;line-height:1.35}
  .wx-row>div:first-child{min-width:0} .wx-row b{display:block}
  .wx-row span{color:var(--muted);font-size:.82rem}
  .wx-now{flex:none;max-width:66%;text-align:right;font-variant-numeric:tabular-nums}
  .wx-foot{padding-top:8px;border-top:1px solid var(--line)} .wx-foot a{color:var(--blue)}
  .wx-retry{font:inherit;color:var(--blue);background:none;border:0;padding:0;text-decoration:underline;cursor:pointer}`;
  document.head.appendChild(css);

  const box = document.createElement("details");
  box.className = "settings"; box.id = "course-weather";
  box.innerHTML = `<summary><span class="set-label">Course weather</span><span class="wx-sum">Live at ${COURSES.length} local courses</span><span class="set-edit">show</span></summary><div class="wx-body" aria-live="polite"></div>`;
  bar.after(box);
  const body = box.querySelector(".wx-body");

  const load = () => { try { const c = JSON.parse(localStorage.getItem(KEY)); return c && c.rows.length === COURSES.length ? c : null; } catch (e) { return null; } };
  const compass = d => ["N", "NE", "E", "SE", "S", "SW", "W", "NW"][Math.round(d / 45) % 8];

  async function fetchRows() {
    const u = "https://api.open-meteo.com/v1/forecast?latitude=" + COURSES.map(c => c[2]).join(",") + "&longitude=" + COURSES.map(c => c[3]).join(",")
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

  function draw(c, failed) {
    const at = new Date(c.at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
    body.innerHTML = c.rows.map((w, i) => {
      const [icon, sky] = SKY[w.code] || ["", "Weather"];
      const wind = w.mph < 1 ? "Calm" : `${compass(w.from)} ${w.mph} mph`, gust = w.gust >= w.mph + 5 ? `, gusts ${w.gust}` : "";
      return `<div class="wx-row"><div><b>${COURSES[i][0]}</b><span>${COURSES[i][1]}</span></div><div class="wx-now"><b>${icon} ${w.t}° ${sky}</b><span>${wind}${gust}${w.rain === null ? "" : ` · ${w.rain}% rain`}</span></div></div>`;
    }).join("") + `<p class="set-note wx-foot">${failed ? `Couldn't refresh, so this is from ${at}. <button type="button" class="wx-retry">Try again</button>` : `Updated ${at}.`} Wind is where it blows from. Rain is the chance over the next 6 hours. Weather from <a href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo</a>.</p>`;
  }

  let busy = false;
  async function refresh() {
    if (busy) return;
    const c = load(), age = c ? Date.now() - c.at : Infinity;
    if (age < OLDEST) draw(c);
    else body.innerHTML = `<p class="set-note">Checking the weather…</p>`;
    if (age < FRESH) return;
    busy = true;
    try {
      const fresh = { at: Date.now(), rows: await fetchRows() };
      try { localStorage.setItem(KEY, JSON.stringify(fresh)); } catch (e) {}
      draw(fresh);
    } catch (e) {
      console.warn("Couldn't load course weather", e);
      if (age < OLDEST) draw(c, true);
      else body.innerHTML = `<p class="set-note">Couldn't load the weather. <button type="button" class="wx-retry">Try again</button></p>`;
    } finally { busy = false; }
  }
  box.addEventListener("toggle", () => { box.querySelector(".set-edit").textContent = box.open ? "hide" : "show"; if (box.open) refresh(); });
  body.addEventListener("click", e => { if (e.target.closest(".wx-retry")) refresh(); });
})();
