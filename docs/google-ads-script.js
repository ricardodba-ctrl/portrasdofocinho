// Script do Google Ads: envia o gasto das campanhas "PTF" para o painel de gestão da loja.
// Onde colar: Google Ads > Ferramentas > Ações em massa > Scripts > + > Novo script.
// Frequência: Diariamente (ou De hora em hora). Só campanhas com nome começando por "PTF" são enviadas.
// O TOKEN é o mesmo valor do segredo ADS_SYNC_TOKEN do Worker (a sua cópia já preenchida fica em Documentos).
var ENDPOINT = 'https://ptf-loja.ptf-loja-api.workers.dev/api/integracoes/google-ads';
var TOKEN = 'COLE_AQUI_O_TOKEN';

function main() {
  var hoje = Utilities.formatDate(new Date(), AdsApp.currentAccount().getTimeZone(), 'yyyy-MM-dd');
  var consulta = "SELECT campaign.id, campaign.name, campaign.status, metrics.cost_micros, metrics.clicks, " +
    "metrics.impressions, metrics.conversions FROM campaign WHERE campaign.name LIKE 'PTF%' " +
    "AND segments.date BETWEEN '2026-01-01' AND '" + hoje + "'";
  var linhas = AdsApp.search(consulta);
  var campanhas = [];
  while (linhas.hasNext()) {
    var r = linhas.next();
    campanhas.push({
      id: String(r.campaign.id), nome: r.campaign.name, ativa: r.campaign.status === 'ENABLED',
      custo: Number(r.metrics.costMicros || 0) / 1e6, cliques: Number(r.metrics.clicks || 0),
      impressoes: Number(r.metrics.impressions || 0), conversoes: Number(r.metrics.conversions || 0)
    });
  }
  var resp = UrlFetchApp.fetch(ENDPOINT, {
    method: 'post', contentType: 'text/plain', payload: JSON.stringify({ campanhas: campanhas }),
    headers: { Authorization: 'Bearer ' + TOKEN }, muteHttpExceptions: true
  });
  Logger.log(campanhas.length + ' campanha(s) enviada(s). Resposta: ' + resp.getResponseCode() + ' ' + resp.getContentText());
}
