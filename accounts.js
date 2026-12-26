/* Player accounts for the disc guide.
   Backed by Supabase when config.js has a project URL + publishable key; ?mock=1 uses a local fake for testing. */
const CFG = window.DG_SUPABASE || {};
export const ready = !!(CFG.url && CFG.key) || /[?&]mock=1/.test(location.search);
const MOCK = /[?&]mock=1/.test(location.search) || !(CFG.url && CFG.key);

let sb = null;
async function client() {
  if (sb || MOCK) return sb;
  const { createClient } = await import("https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm");
  sb = createClient(CFG.url, CFG.key, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });
  return sb;
}

/* ---------- mock backend (localStorage) so the pages can be tried without a project ---------- */
const M = {
  db() { try { return JSON.parse(localStorage.getItem("dg-mock") || "{}"); } catch (e) { return {}; } },
  save(d) { localStorage.setItem("dg-mock", JSON.stringify(d)); },
  init() { const d = this.db(); d.users ||= {}; d.players ||= {}; d.discs ||= []; d.next ||= 1; d.art ||= {}; return d; },
};

export const api = {
  async user() {
    if (MOCK) { const d = M.init(); return d.session ? { id: d.session, email: d.users[d.session]?.email } : null; }
    const c = await client(); const { data } = await c.auth.getSession(); return data.session ? data.session.user : null;
  },
  // Supabase holds a lock while this callback runs: calling it again from inside would hang, so hand off to the next tick.
  async onAuth(fn) { if (MOCK) return; const c = await client(); c.auth.onAuthStateChange((_e, s) => { const u = s ? s.user : null; setTimeout(() => fn(u), 0); }); },
  async signUp(email, password) {
    if (MOCK) { const d = M.init(); const id = "u" + Date.now(); d.users[id] = { email, password }; d.session = id; M.save(d); return { user: { id, email }, needsConfirm: false }; }
    const c = await client();
    const { data, error } = await c.auth.signUp({ email, password, options: { emailRedirectTo: location.origin + location.pathname.replace(/[^/]*$/, "") + "account.html" } });
    if (error) throw error; return { user: data.user, needsConfirm: !data.session };
  },
  async signIn(email, password) {
    if (MOCK) { const d = M.init(); const id = Object.keys(d.users).find(k => d.users[k].email === email && d.users[k].password === password); if (!id) throw new Error("Wrong email or password"); d.session = id; M.save(d); return { id, email }; }
    const c = await client(); const { data, error } = await c.auth.signInWithPassword({ email, password }); if (error) throw error; return data.user;
  },
  async resetPassword(email) {
    if (MOCK) return; const c = await client();
    const { error } = await c.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname.replace(/[^/]*$/, "") + "account.html?reset=1" }); if (error) throw error;
  },
  async setPassword(password) { if (MOCK) return; const c = await client(); const { error } = await c.auth.updateUser({ password }); if (error) throw error; },
  async signOut() { if (MOCK) { const d = M.init(); delete d.session; M.save(d); return; } const c = await client(); await c.auth.signOut(); },

  async players() {   // everyone, with disc counts, for the landing page and the game
    if (MOCK) { const d = M.init(); return Object.values(d.players).map(p => ({ ...p, discs: d.discs.filter(x => x.player_id === p.id).length })); }
    const c = await client(); const { data, error } = await c.from("players").select("id,name,color,arm_ft,bag_discs(count)").order("created_at");
    if (error) throw error; return data.map(p => ({ ...p, discs: (p.bag_discs && p.bag_discs[0] && p.bag_discs[0].count) || 0 }));
  },
  async player(id) {
    if (MOCK) { const d = M.init(); return d.players[id] || null; }
    const c = await client(); const { data, error } = await c.from("players").select("*").eq("id", id).maybeSingle(); if (error) throw error; return data;
  },
  async savePlayer(p) {
    if (MOCK) { const d = M.init(); d.players[p.id] = { ...(d.players[p.id] || { created_at: new Date().toISOString() }), ...p }; M.save(d); return d.players[p.id]; }
    const c = await client(); const { data, error } = await c.from("players").upsert(p).select().single(); if (error) throw error; return data;
  },
  async discs(pid) {
    if (MOCK) { const d = M.init(); return d.discs.filter(x => x.player_id === pid).sort((a, b) => a.sort - b.sort || a.id - b.id); }
    const c = await client(); const { data, error } = await c.from("bag_discs").select("*").eq("player_id", pid).order("sort").order("id"); if (error) throw error; return data;
  },
  async allBags() {   // for the game: every player with their discs
    if (MOCK) { const d = M.init(); return Object.values(d.players).map(p => ({ ...p, bag_discs: d.discs.filter(x => x.player_id === p.id) })); }
    const c = await client(); const { data, error } = await c.from("players").select("id,name,arm_ft,color,bag_discs(mold,speed,glide,turn,fade,color,art_path,sort)").order("created_at");
    if (error) throw error; return data;
  },
  async addDisc(row) {
    if (MOCK) { const d = M.init(); const r = { id: d.next++, art_path: null, ...row }; d.discs.push(r); M.save(d); return r; }
    const c = await client(); const { data, error } = await c.from("bag_discs").insert(row).select().single(); if (error) throw error; return data;
  },
  async updateDisc(id, patch) {
    if (MOCK) { const d = M.init(); const r = d.discs.find(x => x.id === id); Object.assign(r, patch); M.save(d); return r; }
    const c = await client(); const { data, error } = await c.from("bag_discs").update(patch).eq("id", id).select().single(); if (error) throw error; return data;
  },
  async deleteDisc(id) {
    if (MOCK) { const d = M.init(); d.discs = d.discs.filter(x => x.id !== id); M.save(d); return; }
    const c = await client(); const { error } = await c.from("bag_discs").delete().eq("id", id); if (error) throw error;
  },
  async uploadArt(uid, discId, blob) {   // returns a public URL
    if (MOCK) { const d = M.init(); const url = await new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(blob); }); d.art[discId] = url; M.save(d); return url; }
    const c = await client(); const path = `${uid}/${discId}-${Date.now()}.jpg`;
    const { error } = await c.storage.from("disc-art").upload(path, blob, { contentType: "image/jpeg", upsert: true }); if (error) throw error;
    return c.storage.from("disc-art").getPublicUrl(path).data.publicUrl;
  },
  /* ---------- course leaderboards ---------- */
  async postRound(row) {
    if (MOCK) { const d = M.init(); d.rounds ||= []; const r = { id: d.next++, created_at: new Date().toISOString(), ...row }; d.rounds.push(r); M.save(d); return r; }
    const c = await client(); const { data, error } = await c.from("rounds").insert(row).select().single(); if (error) throw error; return data;
  },
  async board(course) {   // every posted round on a course, newest first is fine: ranking happens on the client
    if (MOCK) { const d = M.init(); return (d.rounds || []).filter(r => r.course_id === course).map(r => ({ ...r, players: d.players[r.player_id] ? { name: d.players[r.player_id].name, color: d.players[r.player_id].color } : null })); }
    const c = await client(); const { data, error } = await c.from("rounds").select("id,player_id,course_id,holes,strokes,to_par,longest_throw_ft,longest_putt_ft,weather,created_at,players(name,color)").eq("course_id", course).limit(1000);
    if (error) throw error; return data;
  },
  mock: MOCK,
};
/* best entry per player, ranked */
export function ranked(rows, key, dir) {
  const best = new Map();
  for (const r of rows) { if (r[key] == null) continue; const b = best.get(r.player_id); if (!b || (dir < 0 ? r[key] < b[key] : r[key] > b[key]) || (r[key] === b[key] && r.created_at < b.created_at)) best.set(r.player_id, r); }
  return [...best.values()].sort((a, b) => dir < 0 ? a[key] - b[key] || a.strokes - b.strokes : b[key] - a[key]);
}

/* ---------- mold catalog: live from the DiscIt API (Marshall Street flight guide data), cached for a week ---------- */
export const FALLBACK = [
  ["Aviar","Innova","Putter",2,3,0,1],["Luna","Discraft","Putter",3,3,0,3],["Zone","Discraft","Putter",4,3,0,3],["Envy","Axiom","Putter",3,3,0,2],["Berg","Kastaplast","Putter",1,1,0,2],
  ["Buzzz","Discraft","Midrange",5,4,-1,1],["Buzzz OS","Discraft","Midrange",5,4,0,3],["Roc3","Innova","Midrange",5,4,0,3],["Mako3","Innova","Midrange",5,5,0,0],["Gator3","Innova","Midrange",5,2,0,3],
  ["Athena","Discraft","Control Driver",7,5,0,2],["Teebird3","Innova","Control Driver",8,4,0,2],["Leopard3","Innova","Control Driver",7,5,-2,1],["River","Latitude 64","Control Driver",7,7,-1,1],
  ["Firebird","Innova","Distance Driver",9,3,0,4],["Thunderbird","Innova","Distance Driver",9,5,0,2],["Undertaker","Discraft","Distance Driver",9,5,-1,2],
  ["Zeus","Discraft","Distance Driver",12,5,-1,3],["Destroyer","Innova","Distance Driver",12,5,-1,3],["Wraith","Innova","Distance Driver",11,5,-1,3],["Mamba","Innova","Distance Driver",11,6,-5,1],
].map(([name, brand, category, speed, glide, turn, fade]) => ({ name, brand, category, speed, glide, turn, fade, color: "", link: "" }));
export async function catalog() {
  try { const c = JSON.parse(localStorage.getItem("dg-catalog") || "null"); if (c && Date.now() - c.t < 7 * 864e5 && c.list.length > 200) return c.list; } catch (e) {}
  try {
    const r = await fetch("https://discit-api.fly.dev/disc", { cache: "force-cache" }); if (!r.ok) throw new Error(r.status);
    const raw = await r.json();
    const list = raw.map(d => ({ name: d.name, brand: d.brand, category: d.category, speed: +d.speed, glide: +d.glide, turn: +d.turn, fade: +d.fade, color: d.background_color || d.color || "", link: d.link || "" }))
      .filter(d => d.name && isFinite(d.speed));
    try { localStorage.setItem("dg-catalog", JSON.stringify({ t: Date.now(), list })); } catch (e) {}
    return list;
  } catch (e) { return FALLBACK; }
}
export const typeOf = (cat, speed) => /putt/i.test(cat || "") ? "putter" : /mid/i.test(cat || "") ? "mid" : /distance/i.test(cat || "") || speed >= 10 ? "distance" : speed <= 3 ? "putter" : speed <= 5.5 ? "mid" : "fairway";

/* ---------- build a guide config (same shape as the hand-made bags) ---------- */
const SUGG = {
  putter: [["Aviar","Innova",2,3,0,1,"The classic putter: straight with a gentle finish."],["Luna","Discraft",3,3,0,3,"Firm, stable putter that holds lines in wind."]],
  mid: [["Buzzz","Discraft",5,4,-1,1,"The do-everything straight midrange."],["Roc3","Innova",5,4,0,3,"Stable mid with a dependable fade."]],
  osmid: [["Buzzz OS","Discraft",5,4,0,3,"Wind and forehand mid that still glides."],["Gator3","Innova",5,2,0,3,"Very overstable: forehand approaches, headwinds, skips."]],
  fairway: [["Teebird3","Innova",8,4,0,2,"Point-and-shoot control driver: straight, then a reliable fade."],["Athena","Discraft",7,5,0,2,"A bit slower and glidier, easy to power."]],
  usfair: [["Leopard3","Innova",7,5,-2,1,"Easy turnover and hyzer-flip disc."],["River","Latitude 64",7,7,-1,1,"Huge glide for long, floaty lines."]],
  distance: [["Zeus","Discraft",12,5,-1,3,"Stable distance driver once you can power it."],["Destroyer","Innova",12,5,-1,3,"The benchmark overstable distance driver."]],
};
export function guideConfig(player, discs) {
  const D = discs.map(d => ({ n: d.mold, s: +d.speed, g: +d.glide, t: +d.turn, f: +d.fade, c: d.color || "#ff7a1a", type: typeOf(d.category, +d.speed), ...(d.art_path ? { img: d.art_path } : {}) }));
  const has = fn => D.some(fn), gaps = [], sug = [];
  const need = (key, ok, gap, label) => { if (!ok) { gaps.push(gap); SUGG[key].forEach(([n, brand, s, g, t, f, why]) => sug.push({ gap: label, brand, n, s, g, t, f, c: "#c9a227", why, url: "https://www.marshallstreetdiscgolf.com/flightguide" })); } };
  need("putter", has(d => d.s <= 3), { s0: 1, s1: 3.5, st0: 0, st1: 2.5, label: "putter" }, "Putter");
  need("mid", has(d => d.s >= 4 && d.s <= 6 && d.t + d.f <= 2.2), { s0: 4.4, s1: 5.6, st0: -.5, st1: 2.2, label: "straight mid" }, "Straight midrange");
  need("osmid", has(d => d.s >= 4 && d.s <= 6 && d.t + d.f >= 2.4), { s0: 4.4, s1: 5.6, st0: 2.4, st1: 3.6, label: "OS mid" }, "Overstable midrange");
  need("fairway", has(d => d.s >= 6.5 && d.s <= 9.5 && d.t + d.f >= .6 && d.t + d.f <= 2.6), { s0: 6.5, s1: 9.5, st0: .6, st1: 2.6, label: "straight fairway" }, "Straight fairway driver");
  need("usfair", has(d => d.s >= 6 && d.s <= 10 && d.t <= -2), { s0: 6, s1: 10, st0: -3, st1: 0, label: "understable fairway" }, "Understable fairway");
  need("distance", has(d => d.s >= 10), { s0: 10, s1: 13, st0: 1, st1: 3, label: "distance" }, "Distance driver");
  const pick = D.filter(d => d.type !== "putter").map(d => d.n);
  return { name: player.name, armFt: player.arm_ft || 280, default3d: (D.find(d => d.type === "mid") || D[0] || {}).n, selected: pick.slice(0, 5).length ? pick.slice(0, 5) : D.slice(0, 5).map(d => d.n), discs: D, gaps: gaps.slice(0, 3), suggestions: sug.slice(0, 6) };
}

/* ---------- live matches: a broadcast channel per match code, with presence (who's in the room) ----------
   handlers: { msg(payload, fromId), presence(list of {id,name,color}) }. Test mode uses BroadcastChannel between tabs. */
export async function realtime(code, me, handlers) {
  const room = "dg-match-" + String(code).toUpperCase();
  if (MOCK) {
    const bc = new BroadcastChannel(room), seen = new Map(); let alive = true;
    const emitP = () => handlers.presence([me, ...[...seen.values()].filter(p => Date.now() - p.at < 4000)]);
    bc.onmessage = e => { const d = e.data; if (!d || d.from === me.id) return;
      if (d.hb) { const had = seen.has(d.from); seen.set(d.from, { ...d.hb, at: Date.now() }); if (!had) emitP(); return; }
      if (d.bye) { seen.delete(d.from); emitP(); return; }
      handlers.msg(d.p, d.from); };
    const hb = () => { if (alive) bc.postMessage({ from: me.id, hb: me }); };
    hb(); const iv = setInterval(() => { hb(); emitP(); }, 1500); setTimeout(emitP, 50);
    return { send: p => bc.postMessage({ from: me.id, p }), leave: () => { alive = false; clearInterval(iv); bc.postMessage({ from: me.id, bye: 1 }); bc.close(); } };
  }
  const c = await client();
  const ch = c.channel(room, { config: { broadcast: { self: false, ack: false }, presence: { key: me.id } } });
  ch.on("broadcast", { event: "m" }, ({ payload }) => handlers.msg(payload.p, payload.from));
  ch.on("presence", { event: "sync" }, () => { const st = ch.presenceState(); handlers.presence(Object.values(st).map(a => a[0]).filter(Boolean)); });
  await new Promise((res, rej) => { const t = setTimeout(() => rej(new Error("Couldn't connect to the match server.")), 12000);
    ch.subscribe(s => { if (s === "SUBSCRIBED") { clearTimeout(t); ch.track(me); res(); } else if (s === "CHANNEL_ERROR" || s === "TIMED_OUT") { clearTimeout(t); rej(new Error("Couldn't connect to the match server (" + s + ").")); } }); });
  return { send: p => ch.send({ type: "broadcast", event: "m", payload: { from: me.id, p } }), leave: () => { ch.untrack(); c.removeChannel(ch); } };
}
