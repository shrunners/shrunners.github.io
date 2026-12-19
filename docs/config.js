// De onde o painel lê os dados. Use UMA das opções:
//
// 1) Arquivo publicado junto com o site (atualizado por extração manual):
window.DATA_URL = "data.json";
//
// 2) Worker da Cloudflare com a API do Strava (ver README). Para usar, apague a linha acima
//    e coloque o endereço do Worker, sem barra no final:
window.WORKER_URL = "https://shrunners-api.andre-munhos-souza.workers.dev";
