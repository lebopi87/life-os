// Life OS — Projetos de vida (do casal): sonhos, projetos em andamento, conquistas e visão de futuro.
// Etapas com data viram tarefa compartilhada na agenda (os gatilhos do banco cuidam disso).
import { ymd, deYmd, diffDias, montarInicio, interpretar, dataAmigavel } from './nucleo.js';
import { anel, cabCard, barraFina, visualNovo, icone, LISTRAS_TOPO, temaSol, festaSol } from './componentes.js';
import { campoPontos, ligarCampoPontos, lerNumero } from './missoes-nucleo.js';

let C; // contexto do app: { st, loja, render, abrirFolha, fecharFolha, toast, esc, agendaMudou, irPara }
export function initProjetos(ctx) {
  C = ctx;
  document.addEventListener('change', aoMudar);
  document.addEventListener('submit', aoEnviar);
}

const P = { carregou: false, carregando: false, erro: null, projetos: [], etapas: [], aportes: [], visao: null, sub: 'em_andamento', sel: null, arquivados: false };
/** os projetos carregados (as Missões usam a mesma lista) */
export const estadoProjetos = () => P;
const esc = (s) => C.esc(s);
const SUBS = [['sonho', 'Sonhos'], ['em_andamento', 'Em andamento'], ['concluido', 'Conquistas'], ['visao', 'Visão']];
const ESTAGIOS = [['sonho', 'Sonho'], ['em_andamento', 'Em andamento'], ['concluido', 'Concluído']];
const PRIO = { alta: 0, media: 1, baixa: 2 };
const ROT_PRIO = { alta: 'Alta', media: 'Média', baixa: 'Baixa' };
const HORIZ = [[1, 'Daqui a 1 ano'], [5, 'Daqui a 5 anos'], [10, 'Daqui a 10 anos']];

// ---------- utilidades ----------
const dataBR = (iso) => { if (!iso) return ''; const [y, m, d] = iso.slice(0, 10).split('-'); return `${d}/${m}/${y}`; };
const brl = (v) => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: Number(v) % 1 ? 2 : 0 });
/** "1.234,56", "1234.5", "R$ 500" → número */
function lerValor(s) {
  let t = String(s ?? '').replace(/R\$|\s/g, '');
  if (!t) return null;
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
  else if ((t.match(/\./g) || []).length > 1 || /^\d{1,3}\.\d{3}$/.test(t)) t = t.replace(/\./g, '');
  const n = Number(t);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : null;
}
const membros = () => C.st.membros || [];
const nomeMembro = (id) => { const m = membros().find((x) => x.id === id); return m ? m.apelido || m.nome : null; };
const quemFoi = (uid) => { const m = membros().find((x) => x.user_id === uid); return m ? m.apelido || m.nome : ''; };
const etapasDe = (pid) => P.etapas.filter((e) => e.projeto_id === pid).sort((a, b) => a.ordem - b.ordem || String(a.created_at || '').localeCompare(String(b.created_at || '')));
const aportesDe = (pid) => P.aportes.filter((a) => a.projeto_id === pid).sort((a, b) => a.data.localeCompare(b.data));
const guardado = (pid) => aportesDe(pid).reduce((s, a) => s + Number(a.valor), 0);
const projeto = (id) => P.projetos.find((p) => p.id === id);
function progresso(p) {
  const es = etapasDe(p.id), feitas = es.filter((e) => e.concluida).length;
  const g = guardado(p.id), est = Number(p.valor_estimado) || 0;
  return { total: es.length, feitas, pctE: es.length ? Math.round((feitas / es.length) * 100) : null, g, est, pctD: est ? Math.min(100, Math.round((g / est) * 100)) : null };
}
/** próxima etapa: a pendente com a data mais próxima; sem data vão por último, na ordem */
function proximaEtapa(pid) {
  return etapasDe(pid).filter((e) => !e.concluida)
    .sort((a, b) => (a.data ? 0 : 1) - (b.data ? 0 : 1) || String(a.data || '').localeCompare(String(b.data || '')) || a.ordem - b.ordem)[0] || null;
}
function quando(e) {
  if (!e.data) return 'sem data';
  return dataAmigavel(e.data) + (e.hora ? ` · ${e.hora.slice(0, 5)}` : '');
}
function prazoTxt(p) {
  if (!p.prazo) return '';
  const n = diffDias(new Date(), deYmd(p.prazo));
  if (p.status === 'concluido' || p.status === 'arquivado') return `prazo ${dataBR(p.prazo)}`;
  return n < 0 ? `prazo passou (${dataBR(p.prazo)})` : n === 0 ? 'prazo é hoje' : n <= 60 ? `faltam ${n} dias` : `até ${dataBR(p.prazo)}`;
}
const barra = (pct) => `<div class="fbar"><i style="width:${pct ?? 0}%"></i></div>`;

// ---------- dados ----------
export async function carregarProjetos() {
  P.carregando = true; if (C.st.tela === 'projetos') C.render();
  try {
    const [l, v] = await Promise.all([C.loja.projetos.listar(), C.loja.projetos.visao()]);
    Object.assign(P, l); P.visao = v; P.erro = null; P.carregou = true;
  } catch (e) {
    console.warn('Projetos', e);
    P.erro = 'Não consegui carregar os projetos. Verifique a internet.';
  }
  P.carregando = false;
  C.render();
}
/** depois de mexer em etapas/estágio: recarrega e avisa a agenda (e o Google) */
/** usado também pelas Missões: excluir de vez ou marcar como conquista (atualiza a lista e a agenda) */
export async function excluirProjetoDeFora(id) { await C.loja.projetos.excluirProjeto(id); if (P.sel === id) P.sel = null; await depois({ agenda: true }); }
export async function conquistarDeFora(id) { await C.loja.projetos.salvarProjeto({ id, status: 'concluido' }); P.sub = 'concluido'; await depois({ agenda: true }); }

async function depois({ agenda = false } = {}) {
  await carregarProjetos();
  if (agenda) C.agendaMudou();
}

// ---------- telas ----------
export function telaProjetos() {
  const p = P.sel && projeto(P.sel);
  const sub = SUBS.find(([k]) => k === P.sub) ? P.sub : 'em_andamento';
  let corpo;
  if (P.erro && !P.carregou) corpo = `<p class="ferro">${esc(P.erro)}</p>`;
  else if (!P.carregou) corpo = '<p class="vazio">Carregando…</p>';
  else if (p) corpo = telaDetalhe(p);
  else if (sub === 'visao') corpo = telaVisao();
  else corpo = telaLista(sub);
  const seg = p ? '' : `<div class="seg fseg sd-subs" role="tablist">${SUBS.map(([k, r]) =>
    `<button type="button" role="tab" data-acao="pj-sub" data-sub="${k}" aria-selected="${sub === k}">${r}</button>`).join('')}</div>`;
  const direita = P.carregando ? '<span class="icone girando" aria-label="Carregando">↻</span>'
    : !p && sub !== 'visao' && P.carregou ? `<button class="icone pj-mais" type="button" data-acao="pj-novo" aria-label="Novo projeto">+</button>` : '';
  return `${LISTRAS_TOPO}<header class="topo"><div><p class="sobre">Do casal</p><h1>Projetos</h1></div>${direita}</header>${seg}${corpo}`;
}

function cardProjeto(p) {
  const g = progresso(p);
  const meta = [p.status === 'concluido' && p.concluido_em ? `conquistado em ${dataBR(p.concluido_em)}` : prazoTxt(p), p.prioridade === 'alta' && p.status !== 'concluido' ? 'prioridade alta' : ''].filter(Boolean).join(' · ');
  return `<button type="button" class="pj-card" data-acao="pj-abrir" data-id="${esc(p.id)}">
    <span class="pj-emoji" aria-hidden="true">${esc(p.emoji || '🎯')}</span>
    <span class="pj-info"><span class="pj-tit">${esc(p.titulo)}</span>${meta ? `<span class="pj-meta">${esc(meta)}</span>` : ''}
      ${visualNovo() ? `<span class="pj-v2">${anel(g.pctE ?? 0, g.total ? `${g.pctE}%` : '—', { sub: 'etapas', tam: 62, rotulo: g.total ? `${g.feitas} de ${g.total} etapas` : 'sem etapas' })}
        <span class="pj-v2-din"><small>${g.est ? `${brl(g.g)} de ${brl(g.est)}` : g.g ? `${brl(g.g)} guardados` : 'Sem valor estimado'}</small>${barraFina(g.pctD ?? 0, { tom: 'ambar' })}</span></span>`
      : `<span class="pj-prog">
        <span><small>${g.total ? `Etapas ${g.feitas}/${g.total}` : 'Sem etapas'}</small>${barra(g.pctE)}</span>
        <span><small>${g.est ? `${brl(g.g)} de ${brl(g.est)}` : g.g ? `${brl(g.g)} guardados` : 'Sem valor'}</small>${barra(g.pctD)}</span>
      </span>`}</span></button>`;
}

function telaLista(sub) {
  const ordem = (a, b) => (sub === 'concluido' ? String(b.concluido_em || '').localeCompare(String(a.concluido_em || ''))
    : PRIO[a.prioridade] - PRIO[b.prioridade] || String(a.prazo || '9999').localeCompare(String(b.prazo || '9999')) || a.titulo.localeCompare(b.titulo, 'pt-BR'));
  const lista = P.projetos.filter((p) => p.status === sub).sort(ordem);
  const vazio = { sonho: 'Nenhum sonho anotado ainda. Toque em + e escreva um.', em_andamento: 'Nenhum projeto em andamento. Mova um sonho para cá quando começarem.', concluido: 'As conquistas de vocês aparecem aqui.' }[sub];
  let h = lista.length ? `<div class="pj-lista">${lista.map(cardProjeto).join('')}</div>` : `<p class="vazio" style="margin-top:14px">${vazio}</p>`;
  if (sub === 'concluido') {
    const arq = P.projetos.filter((p) => p.status === 'arquivado');
    if (arq.length) {
      h += `<button type="button" class="pilula" data-acao="pj-arquivados" style="margin-top:14px">${P.arquivados ? 'Esconder' : 'Ver'} arquivados (${arq.length})</button>`;
      if (P.arquivados) h += `<div class="pj-lista pj-arq">${arq.map(cardProjeto).join('')}</div>`;
    }
  }
  return h;
}

function telaDetalhe(p) {
  const g = progresso(p);
  const es = etapasDe(p.id), ap = aportesDe(p.id);
  const meta = [ROT_PRIO[p.prioridade] ? `prioridade ${ROT_PRIO[p.prioridade].toLowerCase()}` : '', prazoTxt(p), p.status === 'concluido' && p.concluido_em ? `conquistado em ${dataBR(p.concluido_em)}` : '']
    .filter(Boolean).join(' · ');
  let festa = '';
  if (P.festa && P.festa.id === p.id && Date.now() - P.festa.ini < 6000 && temaSol()) { festa = festaSol(P.festa.texto, !P.festa.animou); P.festa.animou = true; }
  let h = `<button type="button" class="pilula" data-acao="pj-voltar" style="margin-top:10px">‹ Projetos</button>${festa}
    <section class="fbox pj-cab"><div class="sd-cab"><span class="pj-emoji grande" aria-hidden="true">${esc(p.emoji || '🎯')}</span>
      <button type="button" class="pilula" data-acao="pj-editar">Editar</button></div>
      <h2 class="pj-titulo">${esc(p.titulo)}</h2>
      ${meta ? `<p class="fsub" style="margin:0">${esc(meta)}</p>` : ''}
      ${p.descricao ? `<p class="pj-desc">${esc(p.descricao)}</p>` : ''}
      ${p.status === 'arquivado' ? '<p class="fsub">Arquivado. Escolha um estágio para trazer de volta.</p>' : ''}
      <div class="seg fseg pj-estagio" role="group" aria-label="Estágio">${ESTAGIOS.map(([k, r]) =>
        `<button type="button" data-acao="pj-estagio" data-st="${k}" aria-selected="${p.status === k}">${r}</button>`).join('')}</div>
    </section>`;
  if (visualNovo()) {
    h += `<section class="fbox"><div class="pj-aneis">
      <div>${anel(g.pctE ?? 0, g.total ? `${g.pctE}%` : '—', { sub: 'etapas', tam: 88 })}<small>${g.total ? `${g.feitas} de ${g.total} concluídas` : 'nenhuma etapa'}</small></div>
      <div>${anel(g.pctD ?? 0, g.est ? `${Math.round((g.g / g.est) * 100)}%` : '—', { sub: 'dinheiro', tam: 88 })}<small>${g.est ? `${brl(g.g)} de ${brl(g.est)}` : `${brl(g.g)} · sem valor estimado`}</small></div>
    </div></section>`;
  } else h += `<section class="fbox"><div class="fkpis">
      <div><small>Etapas</small><b>${g.total ? `${g.pctE}%` : '—'}</b><small>${g.total ? `${g.feitas} de ${g.total} concluídas` : 'nenhuma etapa'}</small>${barra(g.pctE)}</div>
      <div><small>Dinheiro</small><b>${g.est ? `${Math.round((g.g / g.est) * 100)}%` : brl(g.g)}</b><small>${g.est ? `${brl(g.g)} de ${brl(g.est)}` : 'sem valor estimado'}</small>${barra(g.pctD)}</div>
    </div></section>`;
  h += `<section class="fbox"><h2>Etapas <span class="cont">${g.total ? `${g.feitas}/${g.total}` : ''}</span></h2>
    ${es.length ? `<ul class="pj-etapas">${es.map((e) => `<li class="${e.concluida ? 'feito' : ''}">
      <button type="button" class="check" data-acao="pj-etapa-ok" data-id="${esc(e.id)}" aria-pressed="${e.concluida}" aria-label="${e.concluida ? 'Reabrir' : 'Concluir'}: ${esc(e.titulo)}"></button>
      <button type="button" class="corpo" data-acao="pj-etapa" data-id="${esc(e.id)}"><span class="titulo">${esc(e.titulo)}</span>
        <span class="meta">${esc([e.data ? quando(e) : 'sem data · só no projeto', e.responsavel_id ? nomeMembro(e.responsavel_id) : 'os dois'].filter(Boolean).join(' · '))}</span></button></li>`).join('')}</ul>` : ''}
    <form class="pj-nova-etapa" data-pj="${esc(p.id)}"><input name="t" placeholder="Nova etapa (ex.: comprar passagens sexta 20h)" autocomplete="off" aria-label="Nova etapa">
      <button type="submit" class="primario" aria-label="Adicionar etapa">+</button></form>
    <p class="fsub">Com data, vira tarefa na agenda dos dois. Use @${esc(membros()[1]?.apelido || 'Dani')} para escolher o responsável.</p></section>`;
  h += `<section class="fbox"><div class="sd-cab"><h2>Dinheiro guardado</h2></div>
    <p class="pj-total"><b>${brl(g.g)}</b>${g.est ? ` <span class="fmuted">de ${brl(g.est)}</span>` : ''}</p>
    <button type="button" class="primario pj-guardei" data-acao="pj-guardar">${icone('moedas')} Guardei R$…</button>
    ${ap.length > 1 ? graficoAportes(ap, g.est) : ''}
    ${ap.length ? `<details class="pj-aportes"${ap.length <= 4 ? ' open' : ''}><summary>Registros (${ap.length})</summary><ul class="v-lt">${ap.slice().reverse().map((a) => `<li>
      <span><b class="${a.valor < 0 ? 'neg' : ''}">${a.valor < 0 ? '−' : '+'}${brl(Math.abs(a.valor))}</b> <small class="fmuted">${dataBR(a.data)}${quemFoi(a.quem) ? ` · ${esc(quemFoi(a.quem))}` : ''}${a.observacao ? ` · ${esc(a.observacao)}` : ''}</small></span>
      <button type="button" class="icone" data-acao="pj-aporte-rm" data-id="${esc(a.id)}" aria-label="Apagar registro">×</button></li>`).join('')}</ul></details>` : ''}
  </section>`;
  return h;
}

/** evolução do valor guardado (soma acumulada) */
function graficoAportes(ap, est) {
  let s = 0;
  const pts = ap.map((a) => ({ t: deYmd(a.data).getTime(), v: (s += Number(a.valor)) }));
  const W = 320, H = 150, ml = 8, mr = 8, mt = 14, mb = 22;
  const t0 = pts[0].t, t1 = pts[pts.length - 1].t;
  const hi = Math.max(est || 0, ...pts.map((p) => p.v)) * 1.05 || 1, lo = Math.min(0, ...pts.map((p) => p.v));
  const X = (t) => (t1 === t0 ? W / 2 : ml + ((t - t0) / (t1 - t0)) * (W - ml - mr));
  const Y = (v) => mt + (1 - (v - lo) / (hi - lo)) * (H - mt - mb);
  // degraus: o valor só muda no dia do registro
  let d = `M${X(pts[0].t).toFixed(1)},${Y(0).toFixed(1)}`;
  pts.forEach((p, i) => { if (i) d += ` H${X(p.t).toFixed(1)}`; d += ` V${Y(p.v).toFixed(1)}`; });
  const mes = (t) => { const x = new Date(t); return `${['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'][x.getMonth()]}/${String(x.getFullYear()).slice(2)}`; };
  return `<svg class="sd-grafico pj-graf" viewBox="0 0 ${W} ${H}" role="img" aria-label="Evolução do valor guardado">
    ${est ? `<line x1="${ml}" x2="${W - mr}" y1="${Y(est).toFixed(1)}" y2="${Y(est).toFixed(1)}" class="pj-meta-linha"/><text x="${W - mr}" y="${(Y(est) - 4).toFixed(1)}" text-anchor="end" class="sd-g-txt">meta ${esc(brl(est))}</text>` : ''}
    <path d="${d}" class="sd-g-linha"/>
    <circle cx="${X(pts[pts.length - 1].t).toFixed(1)}" cy="${Y(pts[pts.length - 1].v).toFixed(1)}" r="4" class="sd-g-ponto"/>
    <text x="${ml}" y="${H - 6}" class="sd-g-txt">${mes(t0)}</text><text x="${W - mr}" y="${H - 6}" text-anchor="end" class="sd-g-txt">${mes(t1)}</text>
  </svg>`;
}

function telaVisao() {
  const hs = P.visao?.horizontes || [];
  const lem = P.visao?.lembrete;
  let h = '<p class="fsub" style="margin:10px 2px 0">Onde vocês querem estar? Escrevam juntos; salva sozinho quando saírem do campo.</p>';
  for (const [k, rot] of HORIZ) {
    const v = hs.find((x) => x.horizonte === k);
    h += `<section class="fbox"><h2>${rot}</h2>
      <textarea id="pj-visao-${k}" class="pj-visao" rows="4" placeholder="Ex.: morar perto do mar, trabalhar 4 dias por semana…">${esc(v?.texto || '')}</textarea>
      ${v?.revisado_em ? `<p class="fsub">Revisado em ${dataBR(v.revisado_em)}</p>` : ''}</section>`;
  }
  h += `<section class="fbox"><h2>🔭 Revisão anual</h2>${lem
    ? `<label class="campo" style="margin:0"><span>Lembrete na agenda dos dois, todo ano em</span><input type="date" id="pj-visao-data" value="${esc(ymd(new Date(lem.inicio)))}"></label>`
    : '<p class="vazio">O lembrete anual entra na agenda dos dois quando vocês salvarem a visão pela primeira vez.</p>'}</section>`;
  return h;
}

/** cartão da tela Hoje: o projeto em andamento mais prioritário e a próxima etapa */
export function cardProjetoHoje() {
  if (!P.carregou) return '';
  const p = P.projetos.filter((x) => x.status === 'em_andamento')
    .sort((a, b) => PRIO[a.prioridade] - PRIO[b.prioridade] || String(a.prazo || '9999').localeCompare(String(b.prazo || '9999')))[0];
  if (!p) return '';
  const e = proximaEtapa(p.id), g = progresso(p);
  return `<section><h2>Projeto em foco</h2><button type="button" class="pj-card pj-hoje" data-acao="pj-ir" data-id="${esc(p.id)}">
    <span class="pj-emoji" aria-hidden="true">${esc(p.emoji || '🎯')}</span>
    <span class="pj-info"><span class="pj-tit">${esc(p.titulo)}</span>
      <span class="pj-meta">${e ? `Próxima etapa: ${esc(e.titulo)}${e.data ? ` · ${esc(quando(e))}` : ''}` : 'Sem etapas pendentes'}</span>
      <span class="pj-prog"><span><small>${g.total ? `Etapas ${g.feitas}/${g.total}` : 'Sem etapas'}</small>${barra(g.pctE)}</span>
        <span><small>${g.est ? `${brl(g.g)} de ${brl(g.est)}` : `${brl(g.g)} guardados`}</small>${barra(g.pctD)}</span></span></span></button></section>`;
}

/** cartão do Hoje no visual novo: anel com o progresso das etapas, barra do dinheiro */
export function cardProjetoHojeV2() {
  if (!P.carregou) return '';
  const p = P.projetos.filter((x) => x.status === 'em_andamento')
    .sort((a, b) => PRIO[a.prioridade] - PRIO[b.prioridade] || String(a.prazo || '9999').localeCompare(String(b.prazo || '9999')))[0];
  if (!p) return '';
  const e = proximaEtapa(p.id), g = progresso(p);
  return `<section class="v-card">${cabCard('alvo', 'ambar', 'Projeto em foco')}
    <button type="button" class="vh-card-botao" data-acao="pj-ir" data-id="${esc(p.id)}" style="border:0;background:none;padding:0">
      <span class="vh-num">${anel(g.pctE ?? 0, g.total ? `<span data-contar="${g.pctE}" data-fmt="pct">${g.pctE}%</span>` : '—', { sub: 'etapas', rotulo: g.total ? `${g.feitas} de ${g.total} etapas` : 'sem etapas' })}
        <span class="vh-num-txt"><b style="font-size:16px;font-weight:600">${esc(p.emoji || '🎯')} ${esc(p.titulo)}</b>
          <span class="vh-sub">${e ? `Próxima: ${esc(e.titulo)}${e.data ? ` · ${esc(quando(e))}` : ''}` : 'Sem etapas pendentes'}</span></span></span>
      <span class="vh-dupla"><span><small>${g.est ? `${brl(g.g)} de ${brl(g.est)}` : `${brl(g.g)} guardados`}</small>${barraFina(g.pctD ?? 0, { tom: 'ambar' })}</span>
        <span><small>${esc(prazoTxt(p) || 'sem prazo')}</small></span></span></button></section>`;
}

// ---------- folhas (formulários) ----------
const segRadio = (nome, opcoes, atual) => `<div class="seg">${opcoes.map(([v, r]) =>
  `<label><input type="radio" name="${nome}" value="${esc(v)}"${String(atual) === String(v) ? ' checked' : ''}><span>${esc(r)}</span></label>`).join('')}</div>`;

function abrirProjeto(p) {
  const novo = !p;
  p = p || { status: P.sub === 'sonho' ? 'sonho' : 'em_andamento', prioridade: 'media' };
  C.abrirFolha(`<form class="form-conf" novalidate><div class="alca"></div><h2 style="margin:0 0 10px">${novo ? 'Novo projeto' : 'Editar projeto'}</h2>
    <div class="pj-linha-tit"><input name="emoji" class="pj-in-emoji" value="${esc(p.emoji || '')}" placeholder="🎯" maxlength="8" aria-label="Emoji" autocomplete="off">
      <input name="titulo" value="${esc(p.titulo || '')}" placeholder="Ex.: Viagem para o Japão" aria-label="Título" autocomplete="off"></div>
    ${novo ? `<div class="campo"><span>Estágio</span>${segRadio('status', [['sonho', 'Sonho'], ['em_andamento', 'Em andamento']], p.status)}</div>` : ''}
    <details class="pj-mais-campos"${novo ? '' : ' open'}><summary>Prioridade, prazo, valor e descrição</summary>
      <div class="campo"><span>Prioridade</span>${segRadio('prioridade', [['baixa', 'Baixa'], ['media', 'Média'], ['alta', 'Alta']], p.prioridade)}</div>
      <div class="duas"><label class="campo"><span>Prazo</span><input type="date" name="prazo" value="${esc(p.prazo || '')}"></label>
        <label class="campo"><span>Valor estimado (R$)</span><input name="valor" inputmode="decimal" value="${p.valor_estimado != null ? esc(String(p.valor_estimado).replace('.', ',')) : ''}" placeholder="Ex.: 30.000" autocomplete="off"></label></div>
      ${campoPontos(p.pontos_meta, p.valor_estimado)}
      <label class="campo"><span>Descrição</span><textarea name="descricao" rows="3">${esc(p.descricao || '')}</textarea></label>
    </details>
    <div class="acoes">${novo ? '<span></span>' : `<span class="pj-acoes-sec"><button type="button" class="pilula" data-p="arquivar">${p.status === 'arquivado' ? 'Desarquivar' : 'Arquivar'}</button>
      <button type="button" class="pilula perigo" data-p="excluir">Excluir</button></span>`}<button type="submit" class="primario">Salvar</button></div></form>`, (folha) => {
    const f = folha.querySelector('form');
    if (novo) f.titulo.focus();
    ligarCampoPontos(f);
    f.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const titulo = f.titulo.value.trim();
      if (!titulo) return C.toast('Dê um nome ao projeto.');
      const valor = f.valor.value.trim() ? lerValor(f.valor.value) : null;
      if (f.valor.value.trim() && (valor == null || valor < 0)) return C.toast('Valor estimado inválido.');
      const pts = f.pontos_meta.value.trim() ? lerNumero(f.pontos_meta.value) : null;
      if (f.pontos_meta.value.trim() && !(pts >= 1 && pts <= 10000000)) return C.toast('Pontos necessários: use um número a partir de 1.');
      const row = { titulo, emoji: f.emoji.value.trim() || null, prioridade: f.prioridade.value, prazo: f.prazo.value || null, valor_estimado: valor,
        pontos_meta: pts ? Math.round(pts) : null, descricao: f.descricao.value.trim() || null };
      if (novo) row.status = f.status.value; else row.id = p.id;
      try {
        const s = await C.loja.projetos.salvarProjeto(row);
        C.fecharFolha(); C.toast(novo ? 'Projeto criado' : 'Salvo');
        if (novo) { P.sel = s.id; P.sub = s.status; }
        depois({ agenda: !novo });
      } catch { C.toast('Não consegui salvar.'); }
    });
    folha.addEventListener('click', async (ev) => {
      const b = ev.target.closest('[data-p]'); if (!b) return;
      try {
        if (b.dataset.p === 'arquivar') {
          await C.loja.projetos.salvarProjeto({ id: p.id, status: p.status === 'arquivado' ? 'em_andamento' : 'arquivado' });
          C.fecharFolha(); C.toast(p.status === 'arquivado' ? 'Projeto de volta em andamento' : 'Arquivado. Lembretes futuros saíram da agenda.');
          depois({ agenda: true });
        }
        if (b.dataset.p === 'excluir') {
          if (!confirm(`Excluir "${p.titulo}" com etapas e registros de dinheiro? Não dá para desfazer.`)) return;
          await C.loja.projetos.excluirProjeto(p.id);
          C.fecharFolha(); C.toast('Projeto excluído'); P.sel = null;
          depois({ agenda: true });
        }
      } catch { C.toast('Não consegui fazer isso agora.'); }
    });
  });
}

function abrirEtapa(e) {
  const ms = membros();
  const resp = [...ms.map((m) => [m.id, m.apelido || m.nome]), ['', 'Os dois']];
  C.abrirFolha(`<form class="form-conf" novalidate><div class="alca"></div><h2 style="margin:0 0 10px">Etapa</h2>
    <label class="campo"><span>O que fazer</span><input name="titulo" value="${esc(e.titulo)}" autocomplete="off"></label>
    <div class="duas"><label class="campo"><span>Data (opcional)</span><input type="date" name="data" value="${esc(e.data || '')}"></label>
      <label class="campo"><span>Hora (opcional)</span><input type="time" name="hora" value="${esc(e.hora ? e.hora.slice(0, 5) : '')}"></label></div>
    <div class="campo"><span>Responsável</span>${segRadio('resp', resp, e.responsavel_id || '')}</div>
    <p class="fsub" style="margin:0 0 4px">${e.data ? 'Está na agenda e no Google do responsável (ou dos dois).' : 'Sem data, fica só dentro do projeto.'}</p>
    <div class="acoes"><button type="button" class="pilula perigo" data-p="excluir">Excluir</button><button type="submit" class="primario">Salvar</button></div></form>`, (folha) => {
    const f = folha.querySelector('form');
    f.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const titulo = f.titulo.value.trim();
      if (!titulo) return C.toast('Escreva a etapa.');
      if (f.hora.value && !f.data.value) return C.toast('Para pôr hora, escolha a data.');
      try {
        await C.loja.projetos.salvarEtapa({ id: e.id, titulo, data: f.data.value || null, hora: f.hora.value || null, responsavel_id: f.resp.value || null });
        C.fecharFolha(); C.toast('Etapa salva'); depois({ agenda: true });
      } catch { C.toast('Não consegui salvar.'); }
    });
    folha.querySelector('[data-p="excluir"]').addEventListener('click', async () => {
      if (!confirm('Excluir esta etapa?')) return;
      try { await C.loja.projetos.excluirEtapa(e.id); C.fecharFolha(); C.toast('Etapa excluída'); depois({ agenda: true }); }
      catch { C.toast('Não consegui excluir.'); }
    });
  });
}

function abrirGuardar(p) {
  const hoje = ymd(new Date());
  C.abrirFolha(`<form class="form-conf" novalidate><div class="alca"></div><h2 style="margin:0 0 10px">${esc(p.emoji || '💰')} ${esc(p.titulo)}</h2>
    ${segRadio('sinal', [['1', 'Guardei'], ['-1', 'Retirei']], '1')}
    <label class="campo" style="margin-top:12px"><span>Valor (R$)</span><input name="valor" class="pj-in-valor" inputmode="decimal" placeholder="0,00" autocomplete="off"></label>
    <div class="pj-rapidos">${[100, 200, 500, 1000].map((v) => `<button type="button" class="pilula" data-v="${v}">${brl(v)}</button>`).join('')}</div>
    <details class="pj-mais-campos"><summary>Data e observação</summary>
      <label class="campo"><span>Data</span><input type="date" name="data" value="${hoje}"></label>
      <label class="campo"><span>Observação</span><input name="obs" autocomplete="off" placeholder="Ex.: 13º salário"></label></details>
    <div class="acoes"><span></span><button type="submit" class="primario">Salvar</button></div></form>`, (folha) => {
    const f = folha.querySelector('form');
    f.valor.focus();
    folha.querySelector('.pj-rapidos').addEventListener('click', (ev) => { const b = ev.target.closest('[data-v]'); if (b) { f.valor.value = b.dataset.v; f.requestSubmit(); } });
    f.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const v = lerValor(f.valor.value);
      if (!v || v <= 0) return C.toast('Digite o valor (ex.: 500 ou 1.250,50).');
      try {
        const antes = guardado(p.id), meta = Number(p.valor_estimado) || 0;
        await C.loja.projetos.salvarAporte({ projeto_id: p.id, valor: v * Number(f.sinal.value), data: f.data.value || hoje, observacao: f.obs.value.trim() || null });
        if (meta && antes < meta && antes + v * Number(f.sinal.value) >= meta) P.festa = { id: p.id, texto: 'Meta batida!', ini: Date.now() };
        C.fecharFolha(); C.toast(f.sinal.value === '1' ? `${brl(v)} guardados 💪` : `Retirada de ${brl(v)} registrada`); depois();
      } catch { C.toast('Não consegui salvar.'); }
    });
  });
}

// ---------- eventos ----------
async function novaEtapa(form) {
  const p = projeto(form.dataset.pj);
  let texto = form.t.value.trim();
  if (!p || !texto) return;
  // @nome escolhe o responsável (sem @ = os dois)
  let responsavel_id = null;
  texto = texto.replace(/(^|\s)@(\S+)/g, (m, sp, nome) => {
    const alvo = membros().find((x) => [x.apelido, x.nome].some((n) => n && n.toLowerCase().startsWith(nome.toLowerCase())));
    if (alvo) { responsavel_id = alvo.id; return ''; }
    return m;
  }).trim();
  const r = interpretar(texto);
  const titulo = (r.titulo || texto).trim();
  const ordem = Math.max(0, ...etapasDe(p.id).map((e) => e.ordem || 0)) + 1;
  form.t.value = '';
  try {
    await C.loja.projetos.salvarEtapa({ projeto_id: p.id, titulo, data: r.data || null, hora: r.data && r.hora ? r.hora : null, responsavel_id, ordem });
    C.toast(r.data ? `Etapa na agenda: ${dataAmigavel(r.data)}${r.hora ? ` ${r.hora}` : ''}` : 'Etapa adicionada');
    await depois({ agenda: !!r.data });
    document.querySelector('.pj-nova-etapa input')?.focus();
  } catch { form.t.value = texto; C.toast('Não consegui adicionar.'); }
}

function aoEnviar(ev) {
  const f = ev.target;
  if (f.classList?.contains('pj-nova-etapa')) { ev.preventDefault(); novaEtapa(f); }
}

async function aoMudar(ev) {
  const el = ev.target;
  const m = /^pj-visao-(\d+)$/.exec(el.id || '');
  if (m) {
    try {
      const v = await C.loja.projetos.salvarVisao(Number(m[1]), el.value.trim());
      const hs = P.visao.horizontes, k = hs.findIndex((x) => x.horizonte === v.horizonte);
      if (k >= 0) hs[k] = v; else hs.push(v);
      C.toast('Visão salva');
      if (!P.visao.lembrete) { const nv = await C.loja.projetos.visao(); P.visao = nv; C.agendaMudou(); C.render(); }
    } catch { C.toast('Não consegui salvar.'); }
    return;
  }
  if (el.id === 'pj-visao-data' && el.value && P.visao?.lembrete) {
    try {
      await C.loja.atualizar(P.visao.lembrete.id, { inicio: montarInicio(el.value, null) });
      P.visao.lembrete.inicio = montarInicio(el.value, null);
      C.toast(`Revisão anual em ${dataBR(el.value).slice(0, 5)}`); C.agendaMudou();
    } catch { C.toast('Não consegui mudar a data.'); }
  }
}

export function acaoProjetos(acao, b) {
  const p = P.sel && projeto(P.sel);
  switch (acao) {
    case 'pj-sub': P.sub = b.dataset.sub; P.sel = null; C.render(); break;
    case 'pj-novo': abrirProjeto(null); break;
    case 'pj-abrir': P.sel = b.dataset.id; C.render(); window.scrollTo(0, 0); break;
    case 'pj-ir': irPara(b.dataset.id); break;
    case 'pj-voltar': P.sel = null; C.render(); window.scrollTo(0, 0); break;
    case 'pj-arquivados': P.arquivados = !P.arquivados; C.render(); break;
    case 'pj-editar': if (p) abrirProjeto(p); break;
    case 'pj-guardar': if (p) abrirGuardar(p); break;
    case 'pj-estagio': {
      if (!p || p.status === b.dataset.st) break;
      const st = b.dataset.st;
      C.loja.projetos.salvarProjeto({ id: p.id, status: st }).then(() => {
        P.sub = st;
        if (st === 'concluido') P.festa = { id: p.id, texto: 'Conquista!', ini: Date.now() };
        if (!(st === 'concluido' && temaSol())) C.toast(st === 'concluido' ? 'Conquista! 🎉' : st === 'em_andamento' ? 'Mãos à obra!' : 'De volta aos sonhos');
        depois({ agenda: true });
      }).catch(() => C.toast('Não consegui mudar o estágio.'));
      break;
    }
    case 'pj-etapa': { const e = P.etapas.find((x) => x.id === b.dataset.id); if (e) abrirEtapa(e); break; }
    case 'pj-etapa-ok': {
      const e = P.etapas.find((x) => x.id === b.dataset.id); if (!e) break;
      e.concluida = !e.concluida; C.render();
      if (e.concluida && navigator.vibrate) navigator.vibrate(8);
      C.loja.projetos.salvarEtapa({ id: e.id, concluida: e.concluida }).then(() => depois({ agenda: !!e.data }))
        .catch(() => { e.concluida = !e.concluida; C.render(); C.toast('Não consegui salvar.'); });
      break;
    }
    case 'pj-aporte-rm':
      if (!confirm('Apagar este registro?')) break;
      C.loja.projetos.excluirAporte(b.dataset.id).then(() => { C.toast('Registro apagado'); depois(); }).catch(() => C.toast('Não consegui apagar.'));
      break;
  }
}

/** abre a tela Projetos já no projeto (ou na Visão) */
function irPara(id, sub) {
  P.sel = id || null;
  if (sub) P.sub = sub;
  else if (id && projeto(id)) P.sub = projeto(id).status === 'arquivado' ? 'concluido' : projeto(id).status;
  C.irPara('projetos');
  if (!P.carregou) carregarProjetos();
}

/** item da agenda que veio de Projetos: abre o projeto (ou a Visão) */
export function abrirNoProjeto(item) {
  if (item.origem_tipo === 'visao') return irPara(null, 'visao');
  const e = P.etapas.find((x) => x.id === item.origem_id);
  irPara(e?.projeto_id || item.projeto_id || null);
}
