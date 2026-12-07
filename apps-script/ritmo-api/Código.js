/**
 * Ritmo API — responde em JSON os números do Ritmo para o Life OS. SOMENTE LEITURA.
 *
 * Usa o projeto do Ritmo como biblioteca ("Ritmo"), sempre no código mais recente,
 * então os números são os mesmos que o app Ritmo mostra.
 *
 * Propriedades do script (Configurações do projeto → Propriedades do script):
 *   LIFEOS_TOKEN  — o mesmo valor do segredo RITMO_API_TOKEN no Supabase
 *   PLANILHA_ID   — ID da planilha do orçamento (o trecho da URL entre /d/ e /edit)
 *
 * Publicação: Implantar → Nova implantação → App da Web
 *   Executar como: Eu  ·  Quem pode acessar: Qualquer pessoa
 *   (sem o token certo a resposta é só { erro: 'não autorizado' })
 */
function doPost(e) {
  var corpo = {};
  try { corpo = JSON.parse((e && e.postData && e.postData.contents) || '{}'); } catch (x) { /* corpo inválido */ }

  var props = PropertiesService.getScriptProperties();
  var token = props.getProperty('LIFEOS_TOKEN');
  if (!token || token.length < 32 || !iguais_(String(corpo.token || ''), token)) {
    return json_({ erro: 'não autorizado' });
  }
  try {
    var planilha = props.getProperty('PLANILHA_ID');
    var dados = Ritmo.dadosLifeOS({
      planilha: planilha,
      data: /^\d{4}-\d{2}-\d{2}$/.test(corpo.data || '') ? corpo.data : null,
      mes: /^\d{4}-\d{2}$/.test(corpo.mes || '') ? corpo.mes : null
    });
    // Opcional: gasto de cada categoria entre duas datas (missões "dentro do ritmo" do Life OS)
    var periodo = periodoValido_(corpo.inicio, corpo.fim);
    if (periodo) dados.periodo = gastoNoPeriodo_(planilha, periodo.inicio, periodo.fim);
    return json_(dados);
  } catch (err) {
    return json_({ erro: String((err && err.message) || err) });
  }
}

/** { inicio, fim } se as duas datas forem válidas, em ordem e com no máximo 62 dias; senão null. */
function periodoValido_(inicio, fim) {
  var re = /^\d{4}-\d{2}-\d{2}$/;
  if (!re.test(inicio || '') || !re.test(fim || '') || inicio > fim) return null;
  var dias = (Date.parse(fim + 'T00:00:00Z') - Date.parse(inicio + 'T00:00:00Z')) / 864e5;
  return dias >= 0 && dias <= 62 ? { inicio: inicio, fim: fim } : null;
}

/**
 * Soma o gasto de cada categoria entre inicio e fim (datas inclusivas), lendo a aba "Gastos":
 * coluna A = data, B = categoria, H = valor. Só lê; não grava nada.
 */
function gastoNoPeriodo_(planilhaId, inicio, fim) {
  var ss = SpreadsheetApp.openById(planilhaId);
  var tz = ss.getSpreadsheetTimeZone();
  var g = ss.getSheetByName('Gastos');
  var categorias = {}, total = 0;
  var ultima = g ? g.getLastRow() : 0;
  if (ultima >= 2) {
    g.getRange(2, 1, ultima - 1, 8).getValues().forEach(function (r) {
      if (!(r[0] instanceof Date)) return;
      var dia = Utilities.formatDate(r[0], tz, 'yyyy-MM-dd');
      if (dia < inicio || dia > fim) return;
      var cat = String(r[1]).trim(), valor = Number(r[7]) || 0;
      if (!cat || !valor) return;
      categorias[cat] = (categorias[cat] || 0) + valor;
      total += valor;
    });
  }
  return { inicio: inicio, fim: fim, categorias: categorias, total: total };
}

function doGet() {
  return json_({ erro: 'use POST' });
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

/** Comparação sem atalho (não revela por tempo quantos caracteres batem). */
function iguais_(a, b) {
  if (a.length !== b.length) return false;
  var dif = 0;
  for (var i = 0; i < a.length; i++) dif |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return dif === 0;
}
