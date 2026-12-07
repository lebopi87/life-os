// Life OS — Missões: regras puras (sem tela, sem banco), para testar com facilidade.
// Pontos ☀️ são fictícios: medem o esforço do casal; não há dinheiro guardado.
import { ymd, deYmd, somaDias, inicioSemana } from './nucleo.js';

export const MAX_MISSOES = 3;
export const FREQS = [['semanal', 'Semanal'], ['quinzenal', 'Quinzenal'], ['mensal', 'Mensal'], ['unica', 'Única']];
export const ROT_FREQ = Object.fromEntries(FREQS);

/** Início do período em que "hoje" cai (mesma regra do banco: semana começa na segunda; quinzenas 1–15 e 16–fim). */
export function periodoInicio(freq, hoje, inicio) {
  const d = deYmd(hoje);
  if (freq === 'semanal') return ymd(inicioSemana(d));
  if (freq === 'quinzenal') return ymd(new Date(d.getFullYear(), d.getMonth(), d.getDate() <= 15 ? 1 : 16));
  if (freq === 'mensal') return ymd(new Date(d.getFullYear(), d.getMonth(), 1));
  return inicio; // única: um período só
}

/** Quando a missão recorrente pode ser cumprida de novo. */
export function proximoPeriodo(freq, hoje) {
  const d = deYmd(hoje);
  if (freq === 'semanal') return ymd(somaDias(inicioSemana(d), 7));
  if (freq === 'quinzenal') return ymd(d.getDate() <= 15 ? new Date(d.getFullYear(), d.getMonth(), 16) : new Date(d.getFullYear(), d.getMonth() + 1, 1));
  if (freq === 'mensal') return ymd(new Date(d.getFullYear(), d.getMonth() + 1, 1));
  return null;
}

/** Já foi cumprida neste período? (para "única": já foi cumprida alguma vez?) */
export function feitaAgora(m, pontos, hoje) {
  const per = periodoInicio(m.frequencia, hoje, m.inicio);
  return pontos.some((p) => p.missao_id === m.id && (m.frequencia === 'unica' || p.periodo === per));
}

export const vezes = (m, pontos) => pontos.filter((p) => p.missao_id === m.id).length;
export const pontosDoProjeto = (pid, pontos) => pontos.reduce((s, p) => s + (p.projeto_id === pid ? Number(p.pontos) : 0), 0);
export const ativasDoProjeto = (pid, missoes) => missoes.filter((m) => m.projeto_id === pid && m.ativa !== false).length;

/** Metas de pontos sugeridas a partir do preço do projeto: 25%, 50% e 100% (1 ponto por real). */
export function sugestoesPontos(valor) {
  const v = Math.round(Number(valor) || 0);
  if (v <= 0) return [];
  const redondo = (n) => Math.max(1, n >= 1000 ? Math.round(n / 50) * 50 : n >= 100 ? Math.round(n / 10) * 10 : Math.round(n));
  return [['tranquila', redondo(v * 0.25)], ['equilibrada', redondo(v * 0.5)], ['1 ponto por real', v]];
}

// ---------- automáticas "dentro do ritmo" ----------
/** Limite do período = meta mensal da categoria × dias do período ÷ 30 (em centavos redondos). */
export const limitePeriodo = (metaMes, dias) => Math.round(((Number(metaMes) || 0) * dias) / 30 * 100) / 100;

/** Limite de uma automática: ciclo "mes" (mês do calendário) usa a meta do mês inteira. */
export const limiteDaMissao = (m, metaMes) => (m.ciclo === 'mes' ? Math.round((Number(metaMes) || 0) * 100) / 100 : limitePeriodo(metaMes, m.dias));

/** Período atual de uma automática: blocos de `dias` dias contados a partir do início da missão,
 *  ou (ciclo "mes") o mês do calendário, de 1º ao último dia. */
export function periodoRitmo(m, hoje) {
  if (m.ciclo === 'mes') {
    const d = deYmd(hoje), fim = new Date(d.getFullYear(), d.getMonth() + 1, 0);
    return { ini: ymd(new Date(d.getFullYear(), d.getMonth(), 1)), fim: ymd(fim), dia: d.getDate(), n: fim.getDate() };
  }
  const passou = Math.max(0, Math.round((deYmd(hoje) - deYmd(m.inicio)) / 864e5));
  const k = Math.floor(passou / m.dias);
  const ini = ymd(somaDias(deYmd(m.inicio), k * m.dias));
  return { ini, fim: ymd(somaDias(deYmd(ini), m.dias - 1)), dia: (passou % m.dias) + 1, n: m.dias };
}

const PERIODOS_RITMO = [[7, '1 semana', 50], [15, '1 quinzena', 100], [30, '1 mês', 200]];
const FREQ_DIAS = { 7: 'semanal', 15: 'quinzenal', 30: 'mensal' };
export const freqDosDias = (dias) => FREQ_DIAS[dias] || 'mensal';
/** As 3 automáticas de uma categoria: semana, quinzena e mês "dentro do ritmo". */
export function opcoesRitmo(categoria, metaMes) {
  return [...PERIODOS_RITMO.map(([dias, nome, pontos]) => ({
    nivel: 'auto', auto: true, dias, ciclo: 'corrido', categoria, pontos, frequencia: freqDosDias(dias), limite: limitePeriodo(metaMes, dias),
    titulo: `${nome} de gastos em ${categoria} dentro do ritmo`,
  })), { // mês do calendário: de 1º ao último dia, com a meta do mês
    nivel: 'auto', auto: true, dias: 30, ciclo: 'mes', categoria, pontos: 200, frequencia: 'mensal', limite: limiteDaMissao({ ciclo: 'mes' }, metaMes),
    titulo: `Finalizar o mês dentro do ritmo na categoria ${categoria}`,
  }];
}

/** Períodos já fechados (fim antes de hoje), do mais antigo ao mais novo — mesma regra do servidor. */
export function periodosFechados(m, hoje) {
  const out = [];
  let ini = m.ciclo === 'mes' ? `${m.inicio.slice(0, 8)}01` : m.inicio;
  for (let i = 0; i < 1000; i++) {
    const p = periodoRitmo(m, ini);
    if (p.fim >= hoje) break;
    out.push({ ini: p.ini, fim: p.fim });
    ini = ymd(somaDias(deYmd(p.fim), 1));
  }
  return out;
}

export const fmtPts =(n) => Math.round(Number(n) || 0).toLocaleString('pt-BR');

/** Campo "Pontos necessários ☀️" com as sugestões (usado no formulário do projeto e nas Missões). */
export const campoPontos = (atual, preco) => `<div class="campo ms-campo-pontos"><label for="ms-pontos-meta">Pontos necessários ☀️ <small>(para as Missões)</small></label>
  <input id="ms-pontos-meta" name="pontos_meta" inputmode="numeric" value="${atual ? Math.round(atual) : ''}" placeholder="Ex.: 1.500" autocomplete="off">
  <div class="ms-sug" data-preco="${Number(preco) || ''}">${chipsSugestao(preco)}</div></div>`;
const chipsSugestao = (preco) => sugestoesPontos(preco).map(([rot, n]) =>
  `<button type="button" class="ms-chip" data-pts="${n}">${rot}: ${fmtPts(n)} ☀️</button>`).join('');
/** liga os chips (e acompanha o campo de valor, se o formulário tiver um) */
export function ligarCampoPontos(form) {
  const caixa = form.querySelector('.ms-sug'); if (!caixa) return;
  caixa.addEventListener('click', (ev) => { const b = ev.target.closest('[data-pts]'); if (b) { form.pontos_meta.value = b.dataset.pts; form.pontos_meta.focus(); } });
  form.valor?.addEventListener('input', () => { caixa.innerHTML = chipsSugestao(lerNumero(form.valor.value)); });
}
/** "1.500" / "1500" / "R$ 3.000,00" → número (ou null) */
export function lerNumero(s) {
  let t = String(s ?? '').replace(/R\$|\s|☀️/g, '');
  if (!t) return null;
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
  else if ((t.match(/\./g) || []).length > 1 || /^\d{1,3}\.\d{3}$/.test(t)) t = t.replace(/\./g, '');
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

/** "Mercado" → "mercado"; "Alimentação" → "alimentacao" */
export const chaveCategoria = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

// Ideias de missões manuais por categoria do Ritmo (leve, média, desafio). Pontos sugeridos ≈ esforço.
const IDEIAS = {
  alimentacao: ['semanal', ['No máximo 2 pedidos de delivery na semana', 30], ['Só 1 delivery na semana', 60], ['7 dias sem delivery', 120]],
  almoco: ['semanal', ['Levar marmita 2 dias na semana', 30], ['Levar marmita 4 dias na semana', 60], ['Semana inteira de marmita', 100]],
  mercado: ['semanal', ['Ir ao mercado com lista e seguir a lista', 25], ['Uma compra grande na semana, sem idas extras', 50], ['Semana cozinhando com o que já tem em casa', 100]],
  lazer: ['quinzenal', ['Um programa gratuito na quinzena', 40], ['Metade dos programas da quinzena gratuitos', 80], ['Quinzena só de programas gratuitos', 160]],
  cachaca: ['semanal', ['Trocar o bar por uma cerveja em casa uma vez', 30], ['Só uma saída para o bar na semana', 50], ['Semana sem bar', 90]],
  transporte: ['semanal', ['Uber só à noite ou com chuva', 25], ['Metrô ou ônibus em 3 dias da semana', 50], ['Semana sem Uber', 90]],
  'cuidados pessoais': ['mensal', ['Esperar 48h antes de comprar cosmético ou perfume', 30], ['Usar até o fim antes de comprar outro', 60], ['Mês sem cosmético novo', 120]],
  pets: ['mensal', ['Comparar preço da ração antes de comprar', 30], ['Um banho do pet em casa no mês', 50], ['Mês sem petisco ou brinquedo novo', 80]],
  extras: ['mensal', ['Esperar 48h antes de comprar online', 40], ['Compras online só do que estava na lista', 100], ['Mês sem compras online não essenciais', 200]],
};
const NIVEIS = ['leve', 'média', 'desafio'];

/** Opções manuais para uma categoria: [{ nivel, titulo, pontos, frequencia }] */
export function opcoesManuais(categoria) {
  const k = chaveCategoria(categoria);
  const nome = String(categoria || '').toLowerCase();
  const [freq, ...lista] = IDEIAS[k] || ['semanal',
    [`Pensar 24h antes de gastar com ${nome}`, 25], [`Gastar com ${nome} só 2 vezes na semana`, 50], [`Semana sem gastos com ${nome}`, 100]];
  return lista.map(([titulo, pontos], i) => ({ nivel: NIVEIS[i], titulo, pontos, frequencia: freq }));
}

/** Missão livre: ideias sem categoria da planilha. */
export const IDEIAS_LIVRES = [
  { nivel: 'ideia', titulo: 'Vender uma coisa parada em casa', pontos: 150, frequencia: 'unica' },
  { nivel: 'ideia', titulo: 'Cancelar uma assinatura que não usa', pontos: 40, frequencia: 'unica' },
  { nivel: 'ideia', titulo: 'Renegociar um plano (celular, internet)', pontos: 60, frequencia: 'unica' },
];
