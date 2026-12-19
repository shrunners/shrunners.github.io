"""Junta a coleta diária (coleta.json) ao docs/data.json.

coleta.json: {"from": "AAAA-MM-DD", "to": "AAAA-MM-DD",
              "athletes": [{"n": nome, "r": [[data, km, seg], ...]}]}
Para cada atleta coletado, as corridas entre from e to são substituídas pelas
coletadas (assim edições e exclusões no Strava também aparecem).
Mesmos filtros da extração original: só ritmo >= 170 s/km (abaixo disso é erro
de GPS); caminhadas entram.
"""
import json, sys, datetime as dt
from pathlib import Path

# Corridas descartadas à mão (erros de GPS confirmados): (nome, data, km aproximado)
EXCLUIR = [("Luiz Antonio de Oliveira", "2026-02-07", 50.95)]
def excluida(n, d, km):
    return any(n == a and d == b and abs(km - c) < 0.1 for a, b, c in EXCLUIR)

root = Path(__file__).resolve().parent.parent
data_p = root / "docs" / "data.json"
col = json.load(open(sys.argv[1]))
data = json.load(open(data_p))
lo, hi = col["from"], col["to"]
by_name = {a["n"]: a for a in data["athletes"]}
changed = 0
for a in col["athletes"]:
    runs = [[d, round(km, 2), int(s), None, None, None, None]
            for d, km, s in a["r"] if lo <= d <= hi and km > 0 and s / km >= 170 and not excluida(a["n"], d, km)]
    cur = by_name.get(a["n"])
    if cur is None:
        if not runs:
            continue
        cur = {"n": a["n"], "r": []}
        if a.get("id"): cur["id"] = str(a["id"])
        data["athletes"].append(cur); by_name[a["n"]] = cur
    if a.get("id") and cur.get("id") != str(a["id"]):
        cur["id"] = str(a["id"]); changed += 1
    keep = [r for r in cur["r"] if not (lo <= r[0] <= hi)]
    new = sorted(keep + runs, key=lambda r: r[0])
    if new != cur["r"]:
        cur["r"] = new; changed += 1
now = dt.datetime.now(dt.timezone.utc)
data["lastSync"] = now.strftime("%Y-%m-%dT%H:%M:%SZ")
data["note"] = "dados extraídos do Strava em " + (now - dt.timedelta(hours=3)).strftime("%d/%m/%Y")
json.dump(data, open(data_p, "w"), ensure_ascii=False, separators=(",", ":"))
print(f"{changed} atletas com mudanças; {len(data['athletes'])} no total")
