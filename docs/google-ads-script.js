// Script do Google Ads "PTF - painel da loja": envia gasto, cliques e impressões das campanhas "PTF"
// para o painel de gestão da loja, uma vez por dia. Não tem token colado: na primeira execução o script
// cria a própria chave, guarda no seu Google Drive (arquivo ptf-painel-google-ads.chave) e se registra na
// loja, enquanto o pareamento estiver aberto no painel (Ecossistema > Campanhas > Conectar Google Ads).
var API = 'https://ptf-loja.ptf-loja-api.workers.dev/api/integracoes/google-ads';
var ARQUIVO = 'ptf-painel-google-ads.chave';

function chave() {
  var arqs = DriveApp.getFilesByName(ARQUIVO);
  if (arqs.hasNext()) return arqs.next().getBlob().getDataAsString();
  var nova = Utilities.getUuid() + Utilities.getUuid().replace(/-/g, '');
  var r = UrlFetchApp.fetch(API + '/parear', { method: 'post', contentType: 'text/plain',
    payload: JSON.stringify({ chave: nova }), muteHttpExceptions: true });
  if (r.getResponseCode() !== 200) throw new Error('Pareamento recusado: ' + r.getContentText());
  DriveApp.createFile(ARQUIVO, nova, 'text/plain');
  Logger.log('Script pareado com a loja.');
  return nova;
}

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
  var resp = UrlFetchApp.fetch(API, { method: 'post', contentType: 'text/plain',
    payload: JSON.stringify({ campanhas: campanhas }), headers: { Authorization: 'Bearer ' + chave() },
    muteHttpExceptions: true });
  Logger.log(campanhas.length + ' campanha(s) enviada(s). Resposta: ' + resp.getResponseCode() + ' ' + resp.getContentText());
}
