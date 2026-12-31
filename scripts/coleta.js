// Coleta das duas últimas semanas (rodar no console de uma página do strava.com, logado).
// 1) Na página /clubs/1890271/members, juntar os membros clicando em "Próxima página":
//    window.__M = [[id, nome], ...]   ("Meu perfil" = André Munhos)
// 2) Rodar o bloco abaixo; ao terminar, window.__C tem o JSON para scripts/merge.py.
(async () => {
  const RUN = new Set(["Run", "TrailRun", "VirtualRun", "Walk", "Hike"]);
  const strip = s => String(s || "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
  const km = s => { s = strip(s); const n = parseFloat(s.replace(/\./g, "").replace(",", ".")); return /\bm\b/.test(s) && !/km/.test(s) ? n / 1000 : n; };
  const sec = s => { s = strip(s); if (/^\d+:\d+(:\d+)?$/.test(s)) { const p = s.split(":").map(Number); return p.length == 3 ? p[0] * 3600 + p[1] * 60 + p[2] : p[0] * 60 + p[1]; }
    let t = 0; const h = s.match(/(\d+)\s*h/), m = s.match(/(\d+)\s*min/), x = s.match(/(\d+)\s*s\b/); if (h) t += h[1] * 3600; if (m) t += m[1] * 60; if (x) t += +x[1]; return t; };
  // Data no fuso de onde a corrida aconteceu: o Strava mostra "15 de fevereiro de 2026 às 07:05"
  // no horário local da atividade. Sem data completa ("Hoje", "Ontem"), usa o horário de Brasília.
  const MES = ["janeiro","fevereiro","março","abril","maio","junho","julho","agosto","setembro","outubro","novembro","dezembro"];
  const brt = iso => new Date(iso).toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
  const loc = (iso, txt) => { const m = String(txt || "").match(/(\d{1,2}) de (\S+) de (\d{4})/); const i = m ? MES.indexOf(m[2].toLowerCase()) : -1;
    return i >= 0 ? `${m[3]}-${String(i + 1).padStart(2, "0")}-${m[1].padStart(2, "0")}` : brt(iso); };
  const isoWeek = d => { d = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())); const day = d.getUTCDay() || 7; d.setUTCDate(d.getUTCDate() + 4 - day);
    const y = d.getUTCFullYear(); return "" + y + String(Math.ceil(((d - Date.UTC(y, 0, 1)) / 864e5 + 1) / 7)).padStart(2, "0"); };
  const stat = (st, sub) => { st = st || []; const k = (st.find(x => x.value === sub && /_subtitle$/.test(x.key)) || {}).key; return k ? (st.find(x => x.key === k.replace("_subtitle", "")) || {}).value : null; };
  const now = new Date(), weeks = [isoWeek(new Date(now - 7 * 864e5)), isoWeek(now)];
  const mon = new Date(now - 7 * 864e5); mon.setDate(mon.getDate() - ((mon.getDay() + 6) % 7));
  const out = [], errs = [];
  for (const [id, name0] of window.__M) {
    const name = name0 === "Meu perfil" ? "André Munhos" : name0.replace(/\s+A\+$/, "").replace(/\s+/g, " ").trim();
    const runs = new Map();
    for (const w of weeks) {
      try {
        const t = await fetch(`/athletes/${id}/interval?interval=${w}&interval_type=week&chart_type=miles&year_offset=0`,
          { headers: { "X-Requested-With": "XMLHttpRequest", Accept: "text/javascript, application/javascript" } }).then(r => { if (!r.ok) throw r.status; return r.text(); });
        const html = [...t.matchAll(/\.html\("((?:[^"\\]|\\.)*)"\)/g)].map(x => JSON.parse('"' + x[1].replace(/\\'/g, "'") + '"')).join("");
        const el = new DOMParser().parseFromString(html, "text/html").querySelector("[data-react-props]");
        if (el) for (const e of JSON.parse(el.getAttribute("data-react-props")).appContext.preFetchedEntries || []) {
          if (e.entity === "Activity") { const a = e.activity; if (a.athlete.athleteId === id && RUN.has(a.type)) runs.set(a.id, [loc(a.startDate, a.timeAndLocation && a.timeAndLocation.displayDateAtTime), km(stat(a.stats, "Distância")), sec(stat(a.stats, "Tempo"))]); }
          else if (e.entity === "GroupActivity") for (const a of (e.rowData && e.rowData.activities) || [])
            if (String(a.athlete_id) === id && RUN.has(a.type)) runs.set(String(a.activity_id || a.id), [String(e.rowData.start_date_local || "").slice(0, 10) || brt(a.start_date), km(stat(a.stats, "Distância")), sec(stat(a.stats, "Tempo"))]);
        }
      } catch (err) { errs.push(name + ":" + w + ":" + err); }
      await new Promise(r => setTimeout(r, 500));
    }
    out.push({ id, n: name, r: [...runs.values()] });
  }
  window.__X = { errs };
  window.__C = { from: mon.toLocaleDateString("sv-SE"), to: brt(now), athletes: out };
})();
