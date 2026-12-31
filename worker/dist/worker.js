// src/aggregate.js
var RUN_TYPES = /* @__PURE__ */ new Set(["Run", "TrailRun", "VirtualRun", "Walk", "Hike"]);
var EFFORTS = { "5k": 3, "10k": 4, "Half-Marathon": 5, "Marathon": 6 };
var MIN_EFFORT = { 3: 12 * 60 + 30, 4: 26 * 60, 5: 57 * 60, 6: 2 * 3600 };
function toRecord(a, old) {
  const type = a.sport_type || a.type;
  if (!RUN_TYPES.has(type) || !a.start_date_local || !a.distance || !a.moving_time) return null;
  const km = a.distance / 1e3;
  const pace = a.moving_time / km;
  if (pace < 170) return null;
  const num = (v, d = 0) => typeof v === "number" && isFinite(v) ? Math.round(v * 10 ** d) / 10 ** d : null;
  const rec = [
    a.start_date_local.slice(0, 10),
    Math.round(km * 100) / 100,
    a.moving_time,
    null,
    null,
    null,
    null,
    0,
    a.has_heartrate ? num(a.average_heartrate, 1) : null,
    a.has_heartrate ? num(a.max_heartrate) : null,
    num(a.total_elevation_gain),
    num(a.suffer_score)
  ];
  if (old && old[7]) for (let i = 3; i <= 7; i++) rec[i] = old[i];
  if (km < 4.9) rec[7] = 1;
  return rec;
}
function applyEfforts(rec, detail) {
  for (const be of detail.best_efforts || []) {
    const i = EFFORTS[be.name];
    if (i && be.elapsed_time >= MIN_EFFORT[i]) rec[i] = be.elapsed_time;
  }
  rec[7] = 1;
  return rec;
}

// src/index.js
var STRAVA = "https://www.strava.com";
var LIST_EVERY_H = 1;
var DETAIL_PER_RUN = 40;
var DETAIL_PER_DAY = 500;
var index_default = {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    try {
      switch (url.pathname) {
        case "/conectar":
          return connect(url, env, "join");
        case "/desconectar":
          return connect(url, env, "leave");
        case "/callback":
          return await callback(url, env, ctx);
        case "/api/data":
          return await apiData(env);
        case "/atualizar":
          return await refreshOne(url, env);
        case "/admin/sync":
          if (url.searchParams.get("key") !== env.ADMIN_KEY) return new Response("N\xE3o autorizado", { status: 401 });
          return new Response(JSON.stringify(await syncAll(env, true)), { headers: { "Content-Type": "application/json" } });
        default:
          return Response.redirect(env.PAGES_URL, 302);
      }
    } catch (e) {
      return new Response("Erro: " + e.message, { status: 500 });
    }
  },
  // Cron a cada 15 minutos (ver wrangler.toml)
  async scheduled(event, env, ctx) {
    ctx.waitUntil(syncAll(env, false));
  }
};
function connect(url, env, mode) {
  const auth = new URL(STRAVA + "/oauth/authorize");
  auth.searchParams.set("client_id", env.STRAVA_CLIENT_ID);
  auth.searchParams.set("redirect_uri", new URL("/callback", url.origin).toString());
  auth.searchParams.set("response_type", "code");
  auth.searchParams.set("approval_prompt", "auto");
  auth.searchParams.set("scope", "activity:read");
  auth.searchParams.set("state", mode);
  return Response.redirect(auth.toString(), 302);
}
async function callback(url, env, ctx) {
  const back = (q) => Response.redirect(env.PAGES_URL + "/conectar.html?" + q, 302);
  if (url.searchParams.get("error")) return back("status=cancelado");
  const code = url.searchParams.get("code");
  const mode = url.searchParams.get("state");
  if (!code) return back("status=erro");
  const tok = await tokenRequest(env, { grant_type: "authorization_code", code });
  const a = tok.athlete;
  if (mode === "leave") {
    await deauthorize(tok.access_token);
    await removeAthlete(env, a.id);
    return back("status=removido");
  }
  if (!(url.searchParams.get("scope") || "").includes("activity:read")) {
    await deauthorize(tok.access_token);
    return back("status=sem-permissao");
  }
  const name = [a.firstname, a.lastname].filter(Boolean).join(" ").replace(/\s+/g, " ").trim();
  await env.DB.put("tok:" + a.id, JSON.stringify({
    id: a.id,
    name,
    refresh_token: tok.refresh_token,
    access_token: tok.access_token,
    expires_at: tok.expires_at,
    joined: (/* @__PURE__ */ new Date()).toISOString()
  }));
  ctx.waitUntil(syncList(env, a.id).catch(() => {
  }));
  return back("status=ok&nome=" + encodeURIComponent(a.firstname || ""));
}
async function removeAthlete(env, id) {
  await env.DB.delete("tok:" + id);
  await env.DB.delete("log:" + id);
}
async function tokenRequest(env, extra) {
  const r = await fetch(STRAVA + "/oauth/token", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ client_id: env.STRAVA_CLIENT_ID, client_secret: env.STRAVA_CLIENT_SECRET, ...extra })
  });
  if (!r.ok) {
    const e = new Error("token " + r.status);
    e.status = r.status;
    throw e;
  }
  return r.json();
}
async function deauthorize(accessToken) {
  await fetch(STRAVA + "/oauth/deauthorize", { method: "POST", headers: { Authorization: "Bearer " + accessToken } }).catch(() => {
  });
}
var RateLimited = class extends Error {
};
async function getRec(env, id) {
  const raw = await env.DB.get("tok:" + id);
  return raw ? JSON.parse(raw) : null;
}
async function freshToken(env, rec) {
  if (rec.expires_at > Date.now() / 1e3 + 300) return rec.access_token;
  try {
    const t = await tokenRequest(env, { grant_type: "refresh_token", refresh_token: rec.refresh_token });
    rec.access_token = t.access_token;
    rec.refresh_token = t.refresh_token;
    rec.expires_at = t.expires_at;
    await env.DB.put("tok:" + rec.id, JSON.stringify(rec));
    return rec.access_token;
  } catch (e) {
    if (e.status === 400 || e.status === 401) await removeAthlete(env, rec.id);
    throw e;
  }
}
async function api(token, path) {
  const r = await fetch(STRAVA + "/api/v3" + path, { headers: { Authorization: "Bearer " + token } });
  if (r.status === 429) throw new RateLimited("limite da API do Strava");
  if (!r.ok) {
    const e = new Error("api " + r.status);
    e.status = r.status;
    throw e;
  }
  return r.json();
}
async function syncList(env, id) {
  const rec = await getRec(env, id);
  if (!rec) return 0;
  const token = await freshToken(env, rec);
  const after = Math.floor(Date.UTC(+env.START_YEAR, 0, 1) / 1e3) - 86400;
  const old = await env.DB.get("log:" + id, "json") || { runs: {} };
  const runs = {};
  let calls = 0;
  for (let page = 1; page <= 20; page++) {
    const list = await api(token, `/athlete/activities?after=${after}&per_page=200&page=${page}`);
    calls++;
    for (const a of list) {
      const r = toRecord(a, old.runs[a.id]);
      if (r && r[0] >= env.START_YEAR + "-01-01") runs[a.id] = r;
    }
    if (list.length < 200) break;
  }
  await env.DB.put("log:" + id, JSON.stringify({ name: rec.name, listedAt: Date.now(), runs }));
  return calls;
}
async function syncDetails(env, id, budget) {
  const rec = await getRec(env, id);
  const log = await env.DB.get("log:" + id, "json");
  if (!rec || !log) return 0;
  const pending = Object.entries(log.runs).filter(([, r]) => !r[7]).sort((x, y) => x[1][0] < y[1][0] ? 1 : -1);
  if (!pending.length) return 0;
  const token = await freshToken(env, rec);
  let used = 0;
  try {
    for (const [aid, r] of pending) {
      if (used >= budget) break;
      used++;
      try {
        applyEfforts(r, await api(token, `/activities/${aid}`));
      } catch (e) {
        if (e instanceof RateLimited) throw e;
        r[7] = 1;
      }
    }
  } finally {
    await env.DB.put("log:" + id, JSON.stringify(log));
  }
  return used;
}
async function syncAll(env, force) {
  const today = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
  const day = await env.DB.get("meta:day", "json") || { day: today, details: 0 };
  if (day.day !== today) {
    day.day = today;
    day.details = 0;
  }
  const { keys } = await env.DB.list({ prefix: "tok:" });
  const ids = keys.map((k) => k.name.slice(4));
  let lists = 0, details = 0;
  try {
    for (const id of ids) {
      const log = await env.DB.get("log:" + id, "json");
      const oldFormat = log && Object.values(log.runs || {}).some((r) => r.length < 12);
      if (force || !log || oldFormat || Date.now() - (log.listedAt || 0) > LIST_EVERY_H * 36e5) {
        try {
          lists += await syncList(env, id);
        } catch (e) {
          if (e instanceof RateLimited) throw e;
        }
      }
    }
    let budget = Math.min(DETAIL_PER_RUN, DETAIL_PER_DAY - day.details);
    for (const id of ids) {
      if (budget <= 0) break;
      try {
        const u = await syncDetails(env, id, budget);
        budget -= u;
        details += u;
      } catch (e) {
        if (e instanceof RateLimited) throw e;
      }
    }
  } catch (e) {
    if (!(e instanceof RateLimited)) throw e;
  } finally {
    if (lists || details) {
      day.details += details;
      await env.DB.put("meta:day", JSON.stringify(day));
      await env.DB.put("meta:lastSync", (/* @__PURE__ */ new Date()).toISOString());
    }
  }
  return { lists, details, detailsToday: day.details };
}
async function refreshOne(url, env) {
  const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: {
    "Content-Type": "application/json; charset=utf-8",
    "Access-Control-Allow-Origin": new URL(env.PAGES_URL).origin,
    "Cache-Control": "no-store"
  } });
  const id = (url.searchParams.get("id") || "").replace(/\D/g, "");
  if (!id || !await env.DB.get("tok:" + id)) return json({ ok: false, erro: "atleta n\xE3o conectado" }, 404);
  const log = await env.DB.get("log:" + id, "json");
  if (log && Date.now() - (log.listedAt || 0) < 5 * 6e4) return json({ ok: true, recente: true, listedAt: log.listedAt });
  try {
    await syncList(env, id);
  } catch (e) {
    return json({ ok: false, erro: e.message }, e instanceof RateLimited ? 429 : 500);
  }
  await env.DB.put("meta:lastSync", (/* @__PURE__ */ new Date()).toISOString());
  return json({ ok: true, listedAt: Date.now() });
}
async function apiData(env) {
  const { keys } = await env.DB.list({ prefix: "log:" });
  const athletes = [];
  let pending = 0;
  for (const k of keys) {
    const l = await env.DB.get(k.name, "json");
    if (!l) continue;
    const r = Object.values(l.runs).sort((x, y) => x[0] < y[0] ? -1 : 1);
    pending += r.filter((x) => !x[7]).length;
    athletes.push({ id: k.name.slice(4), n: l.name, r: r.map((x) => x.slice(0, 7).concat([x[8] ?? null, x[9] ?? null, x[10] ?? null, x[11] ?? null])) });
  }
  const body = JSON.stringify({ startYear: +env.START_YEAR, lastSync: await env.DB.get("meta:lastSync"), pendingMilestones: pending, athletes });
  return new Response(body, {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Access-Control-Allow-Origin": new URL(env.PAGES_URL).origin,
      "Cache-Control": "public, max-age=60"
    }
  });
}
export {
  index_default as default
};
