// Downloads em Excel (.xlsx) — planilha do clube e planilha individual
window.SHX = (() => {
  const LIB = "https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js";
  let loading = null;
  const lib = () => loading || (loading = new Promise((ok, err) => {
    if (window.XLSX) return ok(window.XLSX);
    const s = document.createElement("script"); s.src = LIB; s.onload = () => ok(window.XLSX); s.onerror = () => err(new Error("não carregou")); document.head.appendChild(s);
  }));

  const DAY = 86400;
  const r1 = (v) => Math.round(v * 10) / 10, r2 = (v) => Math.round(v * 100) / 100;
  const tm = (s) => (s ? s / DAY : null);            // segundos → fração de dia (formato de hora do Excel)
  const dt = (iso) => new Date(iso + "T12:00:00");  // data do Excel sem fuso
  const isRun = (r) => r[1] > 0 && r[2] / r[1] <= 720;

  // Monta uma aba a partir de linhas; formats: {coluna: "formato"}; widths: larguras
  function sheet(X, rows, formats = {}, widths = []) {
    const ws = X.utils.aoa_to_sheet(rows, { cellDates: true });
    const range = X.utils.decode_range(ws["!ref"]);
    for (let R = 1; R <= range.e.r; R++) for (const [c, z] of Object.entries(formats)) {
      const cell = ws[X.utils.encode_cell({ r: R, c: +c })]; if (cell && cell.v != null) cell.z = z;
    }
    ws["!cols"] = widths.map((w) => ({ wch: w }));
    ws["!freeze"] = { xSplit: 0, ySplit: 1 };
    return ws;
  }
  const save = (X, wb, name) => X.writeFile(wb, name, { compression: true });
  const slug = (s) => String(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "").toLowerCase();

  async function club(D, P) {
    const X = await lib();
    const { A, weeks } = SH.stats(D, P);
    const wb = X.utils.book_new();
    const rank = [...A].sort((a, b) => b.km - a.km);

    X.utils.book_append_sheet(wb, sheet(X, [
      ["#", "Atleta", "Km", "Corridas", "Semanas ativas", "Média km/semana", "Tempo total", "Pace médio (/km)", "Maior corrida (km)", "Vezes em 1º"],
      ...rank.map((a, i) => [i + 1, a.name, r1(a.km), a.n, a.active, r1(a.avgWeek), tm(a.sec), tm(a.pace), r1(a.longest), a.firsts]),
    ], { 6: "[h]:mm", 7: "m:ss" }, [4, 26, 9, 9, 14, 15, 12, 15, 16, 11]), "Ranking");

    const closed = weeks.map((w, i) => [w, i]).filter(([w]) => w.closed);
    X.utils.book_append_sheet(wb, sheet(X, [
      ["Semana", "De", "Até", "1º lugar", "Km", "2º lugar", "Km", "3º lugar", "Km", "Km do clube", "Atletas"],
      ...closed.map(([w, i]) => {
        const o = A.filter((a) => a.wk[i] > 0).sort((x, y) => y.wk[i] - x.wk[i]);
        const p = (k) => (o[k] ? [o[k].name, r1(o[k].wk[i])] : ["", null]);
        return [w.label, dt(w.mon), dt(w.sun), ...p(0), ...p(1), ...p(2), r1(o.reduce((s, a) => s + a.wk[i], 0)), o.length];
      }),
    ], { 1: "dd/mm/yyyy", 2: "dd/mm/yyyy" }, [9, 11, 11, 24, 7, 24, 7, 24, 7, 12, 9]), "Ranking semanal");

    X.utils.book_append_sheet(wb, sheet(X, [
      ["Atleta", "Total", ...weeks.map((w) => w.label + " (" + w.title.slice(0, 5) + ")")],
      ...rank.map((a) => [a.name, r1(a.km), ...a.wk.map((v) => (v ? r1(v) : null))]),
    ], {}, [26, 9, ...weeks.map(() => 13)]), "Km por semana");

    const runs = A.flatMap((a) => a.runs.map((r) => [dt(r[0]), a.name, r2(r[1]), tm(r[2]), r[1] ? tm(r[2] / r[1]) : null]))
      .sort((x, y) => y[0] - x[0]);
    X.utils.book_append_sheet(wb, sheet(X, [["Data", "Atleta", "Km", "Tempo", "Pace (/km)"], ...runs],
      { 0: "dd/mm/yyyy", 3: "[h]:mm:ss", 4: "m:ss" }, [11, 26, 8, 10, 10]), "Corridas");

    X.utils.book_append_sheet(wb, sheet(X, [
      ["SH Runners — AD Santa Helena"], ["Período", P.label], ["Gerado em", new Date().toLocaleString("pt-BR")],
      ["Fonte", "Strava (membros que aceitaram aparecer no painel)"], ["Site", "https://shrunners.github.io/"],
      ["Observação", "Pace médio considera todas as corridas do período; caminhadas acima de 12:00/km entram no km."],
    ], {}, [14, 70]), "Sobre");
    save(X, wb, `SH Runners - ${P.label.replace(/[()]/g, "")}.xlsx`.replace(/\s+/g, " "));
  }

  async function athlete(D, P, name) {
    const X = await lib();
    const { A, weeks } = SH.stats(D, P);
    const me = A.find((a) => a.name === name);
    if (!me) return alert("Nenhuma corrida neste período.");
    const wb = X.utils.book_new();
    const rs = [...me.runs].sort((x, y) => (x[0] < y[0] ? 1 : -1));
    const hasExtra = rs.some((r) => r[7] != null || r[9] != null);
    const corridas = rs.filter(isRun);

    X.utils.book_append_sheet(wb, sheet(X, [
      ["Indicador", "Valor"],
      ["Atleta", name], ["Período", P.label],
      ["Km no período", r1(me.km)], ["Corridas", me.n], ["Semanas ativas", me.active],
      ["Média km/semana", r1(me.avgWeek)], ["Tempo total", tm(me.sec)], ["Pace médio (/km)", tm(me.pace)],
      ["Maior corrida (km)", r1(me.longest)], ["Corridas de 21 km+", me.halves], ["Vezes em 1º da semana", me.firsts],
      ...(hasExtra ? [["Subida acumulada (m)", Math.round(rs.reduce((s, r) => s + (r[9] || 0), 0))],
        ["FC média (bpm)", (() => { const h = corridas.filter((r) => r[7] > 0); const t = h.reduce((s, r) => s + r[2], 0); return t ? Math.round(h.reduce((s, r) => s + r[7] * r[2], 0) / t) : null; })()]] : []),
    ], {}, [24, 30]), "Resumo");
    // formatos das linhas de tempo e pace
    const ws = wb.Sheets.Resumo; ws["B8"].z = "[h]:mm"; ws["B9"].z = "m:ss";

    X.utils.book_append_sheet(wb, sheet(X, [
      ["Semana", "De", "Até", "Km", "Corridas"],
      ...weeks.map((w, i) => [w.label, dt(w.mon), dt(w.sun), me.wk[i] ? r1(me.wk[i]) : 0,
        me.runs.filter((r) => r[0] >= w.mon && r[0] <= w.sun).length]),
    ], { 1: "dd/mm/yyyy", 2: "dd/mm/yyyy" }, [9, 11, 11, 8, 9]), "Semanas");

    const meses = {};
    for (const r of me.runs) { const k = r[0].slice(0, 7); (meses[k] = meses[k] || [0, 0, 0, 0])[0] += r[1]; meses[k][1]++; meses[k][2] += r[2]; meses[k][3] = Math.max(meses[k][3], r[1]); }
    X.utils.book_append_sheet(wb, sheet(X, [
      ["Mês", "Km", "Corridas", "Tempo", "Pace médio (/km)", "Maior corrida (km)"],
      ...Object.keys(meses).sort().map((k) => { const m = meses[k]; return [k.slice(5, 7) + "/" + k.slice(0, 4), r1(m[0]), m[1], tm(m[2]), tm(m[2] / m[0]), r1(m[3])]; }),
    ], { 3: "[h]:mm", 4: "m:ss" }, [9, 8, 9, 9, 15, 17]), "Meses");

    X.utils.book_append_sheet(wb, sheet(X, [
      ["Data", "Km", "Tempo", "Pace (/km)", ...(hasExtra ? ["FC média", "FC máx", "Subida (m)", "Esforço relativo"] : [])],
      ...rs.map((r) => [dt(r[0]), r2(r[1]), tm(r[2]), r[1] ? tm(r[2] / r[1]) : null, ...(hasExtra ? [r[7] || null, r[8] || null, r[9] ?? null, r[10] || null] : [])]),
    ], { 0: "dd/mm/yyyy", 2: "[h]:mm:ss", 3: "m:ss" }, [11, 8, 10, 10, 9, 8, 10, 15]), "Corridas");
    save(X, wb, `${name} - SH Runners - ${P.label.replace(/[()]/g, "")}.xlsx`.replace(/\s+/g, " "));
  }

  return { club, athlete, slug };
})();
