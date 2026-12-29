// Funções usadas pelas três páginas do painel.
// Registro de corrida vindo da API: [data "AAAA-MM-DD", km, segundos, 5k, 10k, 21k, 42k]

const SH = (() => {
  const DAY = 864e5;
  const iso = (d) => d.toISOString().slice(0, 10);
  const parse = (s) => new Date(s + "T00:00:00Z");
  const todayStr = () => { const n = new Date(); return iso(new Date(Date.UTC(n.getFullYear(), n.getMonth(), n.getDate()))); };
  const monday = (s) => { const d = parse(s); return iso(new Date(d - ((d.getUTCDay() + 6) % 7) * DAY)); };

  // Número da semana ISO
  function isoWeek(s) {
    const d = parse(s);
    const th = new Date(d.getTime() + (3 - ((d.getUTCDay() + 6) % 7)) * DAY); // quinta-feira da semana
    const y = th.getUTCFullYear();
    return { y, w: 1 + Math.floor((th - Date.UTC(y, 0, 1)) / DAY / 7) };
  }

  const fmt = {
    km: (v) => v.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 }),
    h: (s) => { const m = Math.round(s / 60); return Math.floor(m / 60) + "h" + String(m % 60).padStart(2, "0"); },
    t: (s) => { if (!s) return "—"; s = Math.round(s); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
      return (h ? h + ":" + String(m).padStart(2, "0") : m) + ":" + String(x).padStart(2, "0"); },
    pace: (s) => { if (!s) return "—"; const r = Math.round(s); return Math.floor(r / 60) + ":" + String(r % 60).padStart(2, "0"); },
    date: (s) => s.slice(8, 10) + "/" + s.slice(5, 7) + "/" + s.slice(0, 4),
  };
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  const workerOk = () => window.WORKER_URL && !window.WORKER_URL.includes("SEU-SUBDOMINIO");
  const norm = (n) => String(n).normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim().toLowerCase();

  // Fontes de dados:
  // - DATA_URL: arquivo extraído (todo o clube)
  // - WORKER_URL: quem se conectou pela API do Strava (atualiza sozinho)
  // Com as duas, quem está conectado usa os dados da API no lugar dos do arquivo.
  async function load() {
    if (!window.DATA_URL && !workerOk()) { const d = await (await fetch("demo.json")).json(); d.demo = true; return d; }
    const [file, api] = await Promise.all([
      window.DATA_URL ? fetch(window.DATA_URL + "?v=" + Date.now()).then((r) => r.json()).catch(() => null) : null,
      workerOk() ? fetch(window.WORKER_URL + "/api/data?t=" + Date.now()).then((r) => (r.ok ? r.json() : null)).catch(() => null) : null,
    ]);
    const d = file || api || { startYear: new Date().getFullYear(), athletes: [] };
    d.demo = false;
    d.connected = 0;
    if (file && api) {
      const live = api.athletes.filter((a) => a.r.length);
      const ids = new Set(live.map((a) => String(a.id))), names = new Set(live.map((a) => norm(a.n)));
      const keep = file.athletes.filter((a) => !(a.id && ids.has(String(a.id))) && !names.has(norm(a.n)));
      // Mantém o nome usado no arquivo quando o atleta já estava lá
      const byId = new Map(file.athletes.filter((a) => a.id).map((a) => [String(a.id), a.n]));
      const fileById = new Map(file.athletes.filter((a) => a.id).map((a) => [String(a.id), a]));
      live.forEach((a) => {
        const f = fileById.get(String(a.id));
        a.n = byId.get(String(a.id)) || a.n; a.api = true;
        // Se a coleta manual for mais recente que a última leitura da API, completa com as corridas novas
        if (f) { const last = a.r.reduce((m, r) => (r[0] > m ? r[0] : m), ""); const extra = f.r.filter((r) => r[0] > last); if (extra.length) a.r = a.r.concat(extra); }
      });
      d.athletes = keep.concat(live);
      d.connected = live.length;
      if (api.lastSync && (!d.lastSync || api.lastSync > d.lastSync)) d.apiSync = api.lastSync;
    } else if (api && !file) { d.athletes.forEach((a) => (a.api = true)); d.connected = d.athletes.length; }
    return d;
  }

  // Opções de período: YTD, acumulado de cada ano, janelas móveis e todo o período
  function periods(d) {
    const today = todayStr();
    const cy = +today.slice(0, 4);
    const first = d.startYear + "-01-01";
    const back = (months) => { // mesmo dia, N meses atrás (+1 dia), sem passar do início dos dados
      const t = parse(today); const x = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() - months, t.getUTCDate() + 1));
      const s = iso(x); return s < first ? first : s;
    };
    const list = [{ key: "ytd", label: "YTD " + cy + " (até hoje)", start: cy + "-01-01", end: today }];
    for (let y = cy; y >= d.startYear; y--) list.push({ key: String(y), label: "Acumulado " + y + (y === cy ? " (ano todo)" : ""), start: y + "-01-01", end: y + "-12-31" });
    list.push({ key: "12m", label: "Últimos 12 meses", start: back(12), end: today });
    list.push({ key: "24m", label: "Últimos 24 meses", start: back(24), end: today });
    list.push({ key: "all", label: "Todo o período (desde " + d.startYear + ")", start: first, end: today });
    list.forEach((p) => { if (p.start === first && (p.key === "12m" || p.key === "24m") && p.start !== back(0)) p.label += " · dados desde " + fmt.date(first).slice(0, 5) + "/" + d.startYear; });
    return list;
  }

  function periodSelect(el, d, onChange) {
    const ps = periods(d);
    const want = new URLSearchParams(location.search).get("p");
    el.innerHTML = ps.map((p) => `<option value="${p.key}">${p.label}</option>`).join("");
    el.value = ps.some((p) => p.key === want) ? want : ps[0].key;
    const get = () => ps.find((p) => p.key === el.value);
    el.onchange = () => {
      const u = new URL(location.href); u.searchParams.set("p", el.value); history.replaceState(null, "", u);
      document.querySelectorAll("a[data-keep]").forEach((a) => { const t = new URL(a.href); t.searchParams.set("p", el.value); a.href = t; });
      onChange(get());
    };
    document.querySelectorAll("a[data-keep]").forEach((a) => { const t = new URL(a.href); t.searchParams.set("p", el.value); a.href = t; });
    return get();
  }

  // Semanas (segunda a domingo) que tocam o período, até hoje
  function weeksOf(p) {
    const end = p.end < todayStr() ? p.end : todayStr();
    const out = [];
    const multi = p.start.slice(0, 4) !== end.slice(0, 4);
    for (let m = monday(p.start); m <= end; m = iso(new Date(parse(m).getTime() + 7 * DAY))) {
      const sun = iso(new Date(parse(m).getTime() + 6 * DAY));
      const { y, w } = isoWeek(m < p.start ? p.start : m);
      out.push({ mon: m, sun, closed: sun < todayStr(),
        label: multi ? "S" + String(w).padStart(2, "0") + "/" + String(y).slice(2) : "S" + String(out.length + 1).padStart(2, "0"),
        title: fmt.date(m < p.start ? p.start : m) + " a " + fmt.date(sun > p.end ? p.end : sun) });
    }
    return out;
  }

  // Estatísticas de cada atleta no período
  function stats(d, p) {
    const weeks = weeksOf(p);
    const idx = new Map(weeks.map((w, i) => [w.mon, i]));
    const A = d.athletes.map((a) => {
      const runs = a.r.filter((r) => r[0] >= p.start && r[0] <= p.end);
      const wk = new Array(weeks.length).fill(0);
      const best = [null, null, null, null], bestDate = [null, null, null, null];
      let km = 0, sec = 0, longest = 0, halves = 0, fulls = 0;
      for (const r of runs) {
        const i = idx.get(monday(r[0]));
        if (i !== undefined) wk[i] += r[1];
        km += r[1]; sec += r[2]; longest = Math.max(longest, r[1]);
        if (r[1] >= 21) halves++; if (r[1] >= 42) fulls++;
        for (let k = 0; k < 4; k++) if (r[3 + k] && (!best[k] || r[3 + k] < best[k])) { best[k] = r[3 + k]; bestDate[k] = r[0]; }
      }
      return { name: a.n, api: !!a.api, runs, wk: wk.map((v) => Math.round(v * 100) / 100), km: Math.round(km * 100) / 100, sec, n: runs.length,
        longest, halves, fulls, best, bestDate, pace: km ? sec / km : 0, active: wk.filter((v) => v > 0).length, firsts: 0 };
    }).filter((a) => a.n > 0);
    const leader = weeks.map((w, i) => {
      if (!w.closed) return 0;
      const m = Math.max(0, ...A.map((a) => a.wk[i]));
      if (m > 0) A.filter((a) => a.wk[i] === m).forEach((a) => a.firsts++);
      return m;
    });
    const closed = weeks.filter((w) => w.closed).length;
    A.forEach((a) => {
      a.avgWeek = weeks.length ? a.km / weeks.length : 0;
      if (closed >= 26) {
        const avg = (s, e) => a.wk.slice(s, e).reduce((x, y) => x + y, 0) / (e - s);
        a.evo = avg(closed - 13, closed) - avg(0, 13);
      }
    });
    return { A, weeks, leader, closed };
  }

  // Cabeçalho com o logo do clube ao fundo: junta tudo que vem antes do menu num bloco só
  function hero() {
    const navEl = document.getElementById("nav");
    if (!navEl || document.querySelector(".hero") || !navEl.previousElementSibling) return;
    const wrap = navEl.parentElement, box = document.createElement("header");
    box.className = "hero";
    while (wrap.firstElementChild && wrap.firstElementChild !== navEl) box.appendChild(wrap.firstElementChild);
    wrap.insertBefore(box, navEl);
  }

  const LOGO = "https://dgalywyr863hv.cloudfront.net/pictures/clubs/1890271/42501795/1/large.jpg";
  // Ícones (traço simples, estilo SF Symbols)
  const ICON = {
    "index.html": '<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"/>',
    "ranking.html": '<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0zM7 6H4v1a3 3 0 0 0 3 3M17 6h3v1a3 3 0 0 1-3 3"/>',
    "atleta.html": '<path d="M3 17l5-6 4 4 8-9M14 6h6v6"/>',
    "semanas.html": '<rect x="3" y="4" width="18" height="17" rx="2"/><path d="M3 9h18M8 2v4M16 2v4"/>',
    "registros.html": '<path d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01"/>',
    "calendario.html": '<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>',
  };
  const svg = (h) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[h]}</svg>`;
  const TABS = [["index.html", "Início"], ["ranking.html", "Ranking"], ["atleta.html", "Atleta"], ["semanas.html", "Km por semana", "Semanas"], ["registros.html", "Registros"], ["calendario.html", "Calendário", "Provas"]];

  function topbar(active) {
    if (document.querySelector(".topbar")) return;
    const bar = document.createElement("header");
    bar.className = "topbar";
    bar.innerHTML = `<div class="topbar-in">
      <a class="brand" href="index.html" data-keep><img src="${LOGO}" alt="Logo SH Runners"><span><b>SH Runners</b><small>AD Santa Helena</small></span></a>
      <nav class="topnav">${TABS.map(([h, t]) => `<a href="${h}" data-keep ${h === active ? 'aria-current="page"' : ""}>${t}</a>`).join("")}</nav>
      ${workerOk() ? `<a class="join${active === "conectar.html" ? " on" : ""}" href="conectar.html">Participar</a>` : ""}
    </div>`;
    document.body.insertBefore(bar, document.body.firstChild);
    const tab = document.createElement("nav");
    tab.className = "tabbar";
    tab.setAttribute("aria-label", "Seções");
    tab.innerHTML = TABS.map(([h, t, short]) => `<a href="${h}" data-keep ${h === active ? 'aria-current="page"' : ""}>${svg(h)}<span>${short || t}</span></a>`).join("");
    document.body.appendChild(tab);
    document.body.classList.add("has-tabbar");
  }
  function credit() {
    const f = document.querySelector("footer");
    if (!f || f.querySelector(".credit")) return;
    const c = document.createElement("div");
    c.className = "credit";
    c.innerHTML = 'Site feito por Andre Munhos com o Claude, da Anthropic · <button type="button" class="fale">Fale conosco</button>';
    // O e-mail é montado só no clique, para não ficar no código da página para robôs de spam
    c.querySelector(".fale").addEventListener("click", (ev) => {
      const e = ["andre.munhos.souza", "gmail.com"].join("@");
      const a = document.createElement("a");
      a.href = "mailto:" + e + "?subject=" + encodeURIComponent("Painel SH Runners");
      a.textContent = e;
      ev.currentTarget.replaceWith(a);
      location.href = a.href;
    });
    f.appendChild(c);
  }

  function nav(active) {
    topbar(active);
    hero();
    credit();
    document.querySelectorAll('a[href="conectar.html"].btn').forEach((b) => { if (!workerOk()) b.hidden = true; });
    const n = document.getElementById("nav");
    if (n) n.remove();
  }

  function status(d) {
    return (d.demo ? "Modo demonstração com dados fictícios. " : "") + d.athletes.length + (d.note ? " atletas" : " atletas conectados") +
      (d.lastSync ? " · atualizado em " + new Date(d.lastSync).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "") +
      (d.pendingMilestones ? " · marcas ainda sendo calculadas para " + d.pendingMilestones + " corridas" : "") +
      (d.note ? " · " + d.note : "") +
      (d.connected ? " · " + d.connected + (d.connected === 1 ? " atleta conectado" : " atletas conectados") + " pelo Strava, com atualização automática" : "");
  }

  // Tabela ordenável: cols = [[título, valorParaOrdenar, formato, menorÉmelhor]]
  function sortable(tbl, cols, rows, sortI = 2) {
    let dir = -1;
    function render() {
      const c = cols[sortI];
      const sorted = [...rows].sort((x, y) => {
        let a = c[1](x), b = c[1](y);
        if (a == null || a === 0) a = null; if (b == null || b === 0) b = null;
        if (a === null && b === null) return 0; if (a === null) return 1; if (b === null) return -1;
        const s = typeof a === "string" ? a.localeCompare(b) : a - b;
        return c[3] ? -s * dir : s * dir;
      });
      tbl.tHead.innerHTML = "<tr>" + cols.map((c, i) => `<th data-i="${i}" ${i === sortI ? `aria-sort="${dir < 0 ? "descending" : "ascending"}"` : ""}>${c[0]}</th>`).join("") + "</tr>";
      tbl.tBodies[0].innerHTML = sorted.map((r, n) => "<tr>" + cols.map((c, i) =>
        `<td>${i === 0 ? n + 1 : c[2] ? c[2](c[1](r), r) : esc(c[1](r))}</td>`).join("") + "</tr>").join("") ||
        `<tr><td colspan="${cols.length}" class="muted">Nenhuma corrida neste período.</td></tr>`;
      tbl.tHead.querySelectorAll("th").forEach((th) => (th.onclick = () => {
        const i = +th.dataset.i; if (!cols[i][1]) return;
        if (i === sortI) dir = -dir; else { sortI = i; dir = -1; }
        render();
      }));
    }
    render();
  }

  return { load, periods, periodSelect, weeksOf, stats, nav, status, sortable, fmt, esc, todayStr };
})();
