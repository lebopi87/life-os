// Life OS — núcleo sem interface: datas, recorrência e o interpretador do registro rápido.
// Não depende do navegador, para poder ser testado no Node.

// ---------- datas (sempre no fuso local) ----------
export const pad = (n) => String(n).padStart(2, '0');
export const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const deYmd = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
export const somaDias = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
export const diasNoMes = (y, m) => new Date(y, m + 1, 0).getDate(); // m = 0..11
export const diffDias = (a, b) => Math.round((deYmd(ymd(b)) - deYmd(ymd(a))) / 86400000);
export const inicioSemana = (d) => somaDias(d, -((d.getDay() + 6) % 7)); // segunda-feira
export const hm = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

export const DIAS_CURTOS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
export const DIAS_LONGOS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
export const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
export const MESES_CURTOS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

/** Monta o valor de `inicio` (ISO com fuso) a partir de data 'YYYY-MM-DD' e hora 'HH:MM' opcional. */
export function montarInicio(data, hora) {
  if (!data) return null;
  const [y, m, d] = data.split('-').map(Number);
  const [h, mi] = hora ? hora.split(':').map(Number) : [0, 0];
  return new Date(y, m - 1, d, h, mi).toISOString();
}

/** Datas ('YYYY-MM-DD') em que o item acontece dentro de [de, ate], inclusive. */
export function ocorrencias(item, de, ate) {
  if (!item.inicio) return [];
  // repetição com data final (ex.: remédio até o fim do tratamento)
  if (item.recorrencia && item.recorrencia !== 'nenhuma' && item.recorrencia_fim && item.recorrencia_fim < ate) ate = item.recorrencia_fim;
  const base = new Date(item.inicio);
  const baseY = ymd(base);
  const ini = de > baseY ? de : baseY;
  if (ini > ate) return [];
  const out = [];
  const rec = item.recorrencia || 'nenhuma';
  if (rec === 'nenhuma') {
    if (baseY >= de && baseY <= ate) out.push(baseY);
  } else if (rec === 'diaria') {
    for (let d = deYmd(ini); ymd(d) <= ate; d = somaDias(d, 1)) out.push(ymd(d));
  } else if (rec === 'semanal') {
    const salto = ((7 - (diffDias(base, deYmd(ini)) % 7)) % 7);
    for (let d = somaDias(deYmd(ini), salto); ymd(d) <= ate; d = somaDias(d, 7)) out.push(ymd(d));
  } else if (rec === 'mensal' || rec === 'anual') {
    const dia = base.getDate();
    const a = deYmd(ini), b = deYmd(ate);
    for (let y = a.getFullYear(), m = a.getMonth(); y < b.getFullYear() || (y === b.getFullYear() && m <= b.getMonth()); m++) {
      if (m > 11) { m = 0; y++; if (y > b.getFullYear()) break; }
      if (rec === 'anual' && m !== base.getMonth()) continue;
      const s = ymd(new Date(y, m, Math.min(dia, diasNoMes(y, m))));
      if (s >= ini && s <= ate) out.push(s);
    }
  }
  return out;
}

// ---------- registro rápido ----------
const DIA_SEMANA = { domingo: 0, segunda: 1, terca: 2, quarta: 3, quinta: 4, sexta: 5, sabado: 6 };
const MES_NUM = { janeiro: 0, fevereiro: 1, marco: 2, abril: 3, maio: 4, junho: 5, julho: 6, agosto: 7, setembro: 8, outubro: 9, novembro: 10, dezembro: 11 };
const NUM_PALAVRA = { um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10 };
const SEMANA_RE = '(segunda|terca|quarta|quinta|sexta|sabado|domingo)s?(?:-feiras?)?';
const MES_RE = '(janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro)';

/** Próximo dia da semana `alvo` (0..6). `incluiHoje` decide se hoje conta. */
function proximoDiaSemana(hoje, alvo, incluiHoje) {
  let n = (alvo - hoje.getDay() + 7) % 7;
  if (n === 0 && !incluiHoje) n = 7;
  return somaDias(hoje, n);
}

/**
 * Interpreta uma frase como "dentista amanhã 15h" ou "pagar luz dia 10 todo mês".
 * Retorna { titulo, tipo, data, hora, recorrencia, prioridade }.
 */
export function interpretar(texto, agora = new Date()) {
  const hoje = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate());
  let s = (texto || '').normalize('NFC');
  // versão sem acentos e minúscula, com o MESMO comprimento, para casar padrões
  // (por unidade UTF-16: emojis viram dois caracteres "neutros" e o alinhamento se mantém)
  let n = s.split('').map((c) => {
    const x = c.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
    return x.length === 1 ? x : '_';
  }).join('');
  const cortar = (re) => {
    const m = re.exec(n);
    if (!m) return null;
    const a = m.index, b = m.index + m[0].length;
    s = s.slice(0, a) + ' '.repeat(b - a) + s.slice(b);
    n = n.slice(0, a) + ' '.repeat(b - a) + n.slice(b);
    return m;
  };

  const r = { titulo: '', tipo: 'tarefa', data: null, hora: null, recorrencia: 'nenhuma', prioridade: 'media' };
  let diaSemanaRec = null, diaMesRec = null;

  // prioridade
  if (/!/.test(n)) { r.prioridade = 'alta'; while (cortar(/!+/)); }
  if (cortar(/\burgente\b/)) r.prioridade = 'alta';

  // recorrência
  let m;
  if ((m = cortar(/\btodo (?:santo )?dia (\d{1,2})\b/))) { r.recorrencia = 'mensal'; diaMesRec = +m[1]; }
  else if (cortar(/\b(?:todos os dias|todo dia|diariamente)\b/)) r.recorrencia = 'diaria';
  else if ((m = cortar(new RegExp(`\\b(?:toda|todas as) ${SEMANA_RE}\\b`)))) { r.recorrencia = 'semanal'; diaSemanaRec = DIA_SEMANA[m[1]]; }
  else if (cortar(/\b(?:toda semana|todas as semanas|semanalmente)\b/)) r.recorrencia = 'semanal';
  else if (cortar(/\b(?:todo mes|todos os meses|mensalmente)\b/)) r.recorrencia = 'mensal';
  else if (cortar(/\b(?:todo ano|todos os anos|anualmente)\b/)) r.recorrencia = 'anual';
  const aniversario = /\b(?:aniversario|niver|aniver)\b/.test(n);
  if (aniversario) r.recorrencia = 'anual';
  const recorrente = r.recorrencia !== 'nenhuma';

  // hora
  const hora = (h, mi = 0) => { if (h < 24 && mi < 60) r.hora = `${pad(h)}:${pad(mi)}`; };
  if ((m = cortar(/\b(?:as |a )?(\d{1,2})(?:[:h](\d{2}))?\s*h?\s+da (manha|tarde|noite)\b/))) {
    let h = +m[1]; if (m[3] !== 'manha' && h < 12) h += 12; hora(h, +(m[2] || 0));
  } else if ((m = cortar(/\b(?:as |a )?(\d{1,2})[:h](\d{2})\b/))) hora(+m[1], +m[2]);
  else if ((m = cortar(/\b(?:as |a )?(\d{1,2})\s?(?:h|hs|hrs?|horas?)\b/))) hora(+m[1]);
  else if (cortar(/\b(?:ao |as )?meio[- ]dia\b/)) hora(12);
  else if (cortar(/\b(?:a )?meia[- ]noite\b/)) hora(0);
  else if ((m = cortar(/\bas (\d{1,2})\b/))) hora(+m[1]);

  // data
  let data = null;
  const fixar = (y, mo, d, podeAvancarAno) => {
    if (mo < 0 || mo > 11 || d < 1 || d > diasNoMes(y, mo)) return;
    let dt = new Date(y, mo, d);
    if (podeAvancarAno && !recorrente && dt < hoje) dt = new Date(y + 1, mo, d);
    data = dt;
  };
  if (cortar(/\bdepois de amanha\b/)) data = somaDias(hoje, 2);
  else if (cortar(/\bhoje\b/)) data = hoje;
  else if (cortar(/\bamanha\b/)) data = somaDias(hoje, 1);
  else if ((m = cortar(/\b(?:em|daqui a|daqui)\s+(\d+|um|uma|dois|duas|tres|quatro|cinco|seis|sete|oito|nove|dez)\s+(dias?|semanas?|mes|meses)\b/))) {
    const q = NUM_PALAVRA[m[1]] ?? +m[1];
    data = m[2].startsWith('dia') ? somaDias(hoje, q) : m[2].startsWith('semana') ? somaDias(hoje, 7 * q)
      : new Date(hoje.getFullYear(), hoje.getMonth() + q, Math.min(hoje.getDate(), diasNoMes(hoje.getFullYear(), (hoje.getMonth() + q) % 12)));
  } else if (cortar(/\b(?:semana que vem|proxima semana)\b/)) data = proximoDiaSemana(hoje, 1, false);
  else if ((m = cortar(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/))) {
    const y = m[3] ? (m[3].length === 2 ? 2000 + +m[3] : +m[3]) : hoje.getFullYear();
    fixar(y, +m[2] - 1, +m[1], !m[3]);
  } else if ((m = cortar(new RegExp(`\\b(?:dia )?(\\d{1,2}) de ${MES_RE}(?: de (\\d{4}))?\\b`)))) {
    fixar(m[3] ? +m[3] : hoje.getFullYear(), MES_NUM[m[2]], +m[1], !m[3]);
  } else if ((m = cortar(new RegExp(`\\b(?:(?:n[ao]|nesta|neste|proxim[ao]|n[ao] proxim[ao]) )?${SEMANA_RE}\\b`)))) {
    data = proximoDiaSemana(hoje, DIA_SEMANA[m[1]], false);
  } else if ((m = cortar(/\bdia (\d{1,2})\b/))) {
    const d = +m[1];
    let y = hoje.getFullYear(), mo = hoje.getMonth();
    if (!recorrente && d < hoje.getDate()) { mo++; if (mo > 11) { mo = 0; y++; } }
    if (d >= 1 && d <= 31) data = new Date(y, mo, Math.min(d, diasNoMes(y, mo)));
  }

  // datas implícitas pela recorrência
  if (!data && diaSemanaRec !== null) data = proximoDiaSemana(hoje, diaSemanaRec, true);
  if (!data && diaMesRec !== null) {
    const y = hoje.getFullYear(), mo = hoje.getMonth();
    data = new Date(y, mo, Math.min(diaMesRec, diasNoMes(y, mo)));
  }
  if (!data && recorrente && !aniversario) data = hoje; // aniversário sem data: o usuário escolhe
  if (!data && r.hora) data = hoje; // "academia 18h" = hoje às 18h

  // tipo
  if (aniversario) { r.tipo = 'aniversario'; r.hora = null; }
  else if (r.hora) r.tipo = 'compromisso';

  r.data = data ? ymd(data) : null;

  // título: tira conectores que sobraram nas pontas
  let t = s.replace(/\s+/g, ' ').trim();
  const sobra = /^(?:às|as|à|a|no|na|nos|nas|em|de|do|da|dia|para|pra|pro|e|,|-|–)\s+|\s+(?:às|as|à|a|no|na|nos|nas|em|de|do|da|dia|para|pra|pro|e|,|-|–)$/i;
  for (let i = 0; i < 6 && sobra.test(t); i++) t = t.replace(sobra, '').trim();
  t = t.replace(/^[,;:\-–\s]+|[,;:\-–\s]+$/g, '').trim();
  r.titulo = t ? t.charAt(0).toUpperCase() + t.slice(1) : '';
  return r;
}

/** Texto amigável de uma data relativa a hoje: "hoje", "amanhã", "sex 27/11". */
export function dataAmigavel(dataYmd, agora = new Date()) {
  const d = deYmd(dataYmd);
  const dif = diffDias(agora, d);
  if (dif === 0) return 'hoje';
  if (dif === 1) return 'amanhã';
  if (dif === -1) return 'ontem';
  const base = `${DIAS_CURTOS[d.getDay()]} ${pad(d.getDate())}/${pad(d.getMonth() + 1)}`;
  return d.getFullYear() === agora.getFullYear() ? base : `${base}/${d.getFullYear()}`;
}

export const ROTULO_TIPO = { compromisso: 'Compromisso', tarefa: 'Tarefa', aniversario: 'Aniversário' };
export const ROTULO_REC = { nenhuma: '', diaria: 'todo dia', semanal: 'toda semana', mensal: 'todo mês', anual: 'todo ano' };
