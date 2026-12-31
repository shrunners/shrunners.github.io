// Conversão das atividades do Strava para o formato compacto guardado no painel.
// Fica separado para poder ser testado sem Strava.

export const RUN_TYPES = new Set(["Run", "TrailRun", "VirtualRun", "Walk", "Hike"]);

// Marcas guardadas: nome do best effort no Strava -> índice no registro
export const EFFORTS = { "5k": 3, "10k": 4, "Half-Marathon": 5, "Marathon": 6 };
// Tempos abaixo destes são quase certamente erro de GPS (perto ou além do recorde mundial)
const MIN_EFFORT = { 3: 12 * 60 + 30, 4: 26 * 60, 5: 57 * 60, 6: 2 * 3600 };

// Registro de uma corrida: [data "AAAA-MM-DD", km, segundos em movimento, 5k, 10k, 21k, 42k, detalhe,
//                           FC média, FC máxima, ganho de altitude (m), esforço relativo]
// As marcas ficam null até o detalhe ser lido; "detalhe" = 1 quando já foi lido.
// FC, altimetria e esforço relativo vêm da própria lista de atividades (null quando não existem).
export function toRecord(a, old) {
  const type = a.sport_type || a.type;
  if (!RUN_TYPES.has(type) || !a.start_date_local || !a.distance || !a.moving_time) return null;
  const km = a.distance / 1000;
  const pace = a.moving_time / km;
  if (pace < 170) return null; // mais rápido que 2:50/km: erro de GPS. Corrida lenta ou caminhada marcada como corrida conta.
  const num = (v, d = 0) => (typeof v === "number" && isFinite(v) ? Math.round(v * 10 ** d) / 10 ** d : null);
  const rec = [a.start_date_local.slice(0, 10), Math.round(km * 100) / 100, a.moving_time, null, null, null, null, 0,
    a.has_heartrate ? num(a.average_heartrate, 1) : null, a.has_heartrate ? num(a.max_heartrate) : null,
    num(a.total_elevation_gain), num(a.suffer_score)];
  if (old && old[7]) for (let i = 3; i <= 7; i++) rec[i] = old[i];
  if (km < 4.9) rec[7] = 1; // corrida curta: não tem marca para buscar
  return rec;
}

// Preenche as marcas a partir do detalhe da atividade (/activities/{id})
export function applyEfforts(rec, detail) {
  for (const be of detail.best_efforts || []) {
    const i = EFFORTS[be.name];
    if (i && be.elapsed_time >= MIN_EFFORT[i]) rec[i] = be.elapsed_time;
  }
  rec[7] = 1;
  return rec;
}
