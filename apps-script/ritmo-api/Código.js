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
    return json_(Ritmo.dadosLifeOS({
      planilha: props.getProperty('PLANILHA_ID'),
      data: /^\d{4}-\d{2}-\d{2}$/.test(corpo.data || '') ? corpo.data : null,
      mes: /^\d{4}-\d{2}$/.test(corpo.mes || '') ? corpo.mes : null
    }));
  } catch (err) {
    return json_({ erro: String((err && err.message) || err) });
  }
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
