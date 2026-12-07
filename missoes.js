// Life OS — Missões (aba de Finanças): missões de economia ligadas aos projetos de vida.
// A moeda é fictícia, "Pontos ☀️": não há dinheiro guardado nem transferências; os pontos medem o esforço do casal.
// Manuais: botão "Cumpri!". Automáticas "dentro do ritmo": o gasto da categoria no período tem de ficar até
// meta mensal × dias ÷ 30; no fim do período o servidor confere sozinho (função lifeos-missoes-conferir) e pontua.
// No máximo 3 missões ativas por projeto. Confete ao cumprir e ao completar um projeto.
import { ymd, deYmd, diffDias } from './nucleo.js';
import { festaSol } from './componentes.js';
import { estadoProjetos, carregarProjetos, excluirProjetoDeFora, conquistarDeFora } from './projetos.js';
import {
  MAX_MISSOES, FREQS, ROT_FREQ, proximoPeriodo, feitaAgora, vezes, pontosDoProjeto, ativasDoProjeto,
  opcoesManuais, IDEIAS_LIVRES, campoPontos, ligarCampoPontos, lerNumero, fmtPts,
  periodoRitmo, limiteDaMissao, opcoesRitmo, freqDosDias,
} from './missoes-nucleo.js';

let C; // { st, loja, render, abrirFolha, fecharFolha, toast, esc, carregarRitmo }
const M = { carregou: false, carregando: false, erro: null, missoes: [], pontos: [], conferencias: [], anim: null,
  gastos: {}, conferidoEm: 0, conferindo: false };
const automaticas = () => M.missoes.filter((m) => m.tipo === 'ritmo');
const temAcesso = () => !C.st.fin.semAcesso;
const esc = (s) => C.esc(s);
const hoje = () => ymd(new Date());
const semMovimento = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export function initMissoes(ctx) { C = ctx; }

// ---------- dados ----------
export async function carregarMissoes() {
  M.carregando = true;
  try {
    const [l] = await Promise.all([C.loja.missoes.listar(), estadoProjetos().carregou ? null : carregarProjetos()]);
    M.missoes = l.missoes; M.pontos = l.pontos; M.conferencias = l.conferencias || []; M.erro = null; M.carregou = true;
  } catch (e) {
    console.warn('Missões', e);
    M.erro = 'Não consegui carregar as missões. Verifique a internet.';
  }
  M.carregando = false;
  C.render();
  if (M.carregou && automaticas().length) { conferirFechados(); buscarGastos(); }
}

/** fim de período: o servidor confere no Ritmo e pontua sozinho (no máximo a cada 10 min, ao abrir as Missões) */
async function conferirFechados() {
  if (M.conferindo || !temAcesso() || Date.now() - M.conferidoEm < 10 * 60_000) return;
  M.conferindo = true;
  let r = null;
  try { r = await C.loja.missoes.conferir(); M.conferidoEm = Date.now(); } catch (e) { console.warn('Conferir missões', e); }
  M.conferindo = false;
  if (!r) return;
  if (r.semAcesso) { C.st.fin.semAcesso = true; return C.render(); }
  const novas = r.conferidas || [];
  if (!novas.length) return;
  const antes = Object.fromEntries(projetosVivos().map((p) => [p.id, pontosDoProjeto(p.id, M.pontos)]));
  try { const l = await C.loja.missoes.listar(); M.missoes = l.missoes; M.pontos = l.pontos; M.conferencias = l.conferencias || []; } catch { /* mostra na próxima */ }
  const ganhas = novas.filter((c) => c.dentro), soma = ganhas.reduce((t, c) => t + c.pontos, 0);
  const alvo = ganhas[0] && projeto(ganhas[0].projeto_id);
  if (alvo) M.anim = { pid: alvo.id, de: antes[alvo.id] ?? 0, para: pontosDoProjeto(alvo.id, M.pontos) };
  if (C.st.tela !== 'financas' || C.st.fin.sub !== 'missoes') return;
  C.render();
  if (ganhas.length) {
    const card = document.getElementById(`ms-p-${alvo?.id}`) || document.querySelector('.ms-proj');
    const ret = card ? card.getBoundingClientRect() : { left: innerWidth / 2, width: 0, top: innerHeight / 3 };
    confetePequeno(ret); voar(`+${fmtPts(soma)} ☀️`, ret);
    C.toast(ganhas.length === 1 ? `Dentro do ritmo! +${fmtPts(soma)} ☀️ (o app conferiu sozinho)` : `${ganhas.length} períodos dentro do ritmo! +${fmtPts(soma)} ☀️`);
    const completo = ganhas.map((c) => projeto(c.projeto_id)).find((p) => p?.pontos_meta && (antes[p.id] ?? 0) < p.pontos_meta && pontosDoProjeto(p.id, M.pontos) >= p.pontos_meta);
    if (completo) setTimeout(() => celebrar(completo), semMovimento() ? 0 : 900);
  } else {
    const m = M.missoes.find((x) => x.id === novas[0].missao_id);
    C.toast(`${m ? m.categoria : 'A categoria'} passou um pouco do ritmo desta vez. Sem problema: o próximo período começa do zero.`);
  }
}

/** gasto do período atual de cada automática (busca no Ritmo; guarda por 5 min) */
async function buscarGastos(forcar = false) {
  if (!temAcesso()) return;
  const h = hoje(), chaves = [...new Set(automaticas().map((m) => `${periodoRitmo(m, h).ini}|${h}`))];
  await Promise.all(chaves.map(async (k) => {
    const g = M.gastos[k];
    if (g && (g.buscando || (!forcar && Date.now() - g.em < 5 * 60_000))) return;
    M.gastos[k] = { ...(g || {}), buscando: true };
    const [inicio, fim] = k.split('|');
    try {
      const d = await C.loja.ritmo({ inicio, fim });
      M.gastos[k] = { cats: d.periodo?.categorias || {}, metas: Object.fromEntries((d.mes?.categorias || []).map((c) => [c.nome, c.meta])), em: Date.now() };
    } catch (e) {
      if (e.status === 403) C.st.fin.semAcesso = true;
      M.gastos[k] = { erro: true, em: Date.now() };
    }
    if (C.st.tela === 'financas' && C.st.fin.sub === 'missoes') C.render();
  }));
}

const membros = () => C.st.membros || [];
const nomeQuem = (id) => { if (!id) return 'Casal'; const m = membros().find((x) => x.id === id); return m ? m.apelido || m.nome : 'Casal'; };
const quemFoi = (uid) => { const m = membros().find((x) => x.user_id === uid); return m ? m.apelido || m.nome : ''; };
/** projetos que podem receber missões: sonhos e em andamento */
const projetosVivos = () => estadoProjetos().projetos.filter((p) => p.status === 'sonho' || p.status === 'em_andamento');
const projeto = (id) => estadoProjetos().projetos.find((p) => p.id === id);
const nomeProj = (p) => `${p.emoji ? `${p.emoji} ` : ''}${p.titulo}`;

function quandoVolta(m) {
  const d = proximoPeriodo(m.frequencia, hoje()); if (!d) return '';
  const n = diffDias(new Date(), deYmd(d));
  if (n === 1) return 'volta amanhã';
  if (m.frequencia === 'semanal') return 'volta na segunda';
  const [, mm, dd] = d.split('-');
  return `volta em ${Number(dd) === 1 ? '1º' : Number(dd)}/${mm}`;
}

// ---------- tela ----------
export function corpoMissoes() {
  if (!M.carregou) return M.erro ? `<p class="ferro">${esc(M.erro)}</p>` : '<p class="vazio">Carregando as missões…</p>';
  const vivos = projetosVivos();
  const comMeta = vivos.filter((p) => p.pontos_meta);
  const semMeta = vivos.filter((p) => !p.pontos_meta);
  const projs = comMeta.map(cartaoProjeto).join('');
  const sem = semMeta.length ? `<div class="ms-sem"><p>Defina os pontos de outros projetos:</p>
    ${semMeta.map((p) => `<button type="button" class="ms-chip" data-acao="ms-proj" data-id="${esc(p.id)}">${esc(nomeProj(p))}</button>`).join('')}</div>` : '';
  const lista = [...M.missoes].sort((a, b) => (feitaAgora(a, M.pontos, hoje()) - feitaAgora(b, M.pontos, hoje())) || String(a.created_at || '').localeCompare(String(b.created_at || '')));
  const ativas = lista.length ? lista.map(cartaoMissao).join('')
    : '<p class="vazio">Nenhuma missão ainda. Monte a primeira: o app sugere ideias a partir das categorias do Ritmo.</p>';
  const ultimos = [...M.pontos].sort((a, b) => String(b.created_at).localeCompare(String(a.created_at))).slice(0, 5);
  return `${M.erro ? `<p class="ferro">${esc(M.erro)}</p>` : ''}
    <p class="ms-intro">Pontos ☀️ medem o esforço de vocês. Nada de dinheiro guardado: cada missão cumprida aproxima um projeto.</p>
    <h2 class="ms-sec">Projetos</h2>
    ${projs || (vivos.length ? '' : '<p class="vazio">Crie um projeto na aba Projetos para começar.</p>')}${sem}
    <div class="ms-sec-linha"><h2 class="ms-sec">Missões ativas</h2>
      <button type="button" class="pilula ms-nova" data-acao="ms-nova">+ Nova missão</button></div>
    ${ativas}
    ${ultimos.length ? `<h2 class="ms-sec">Últimos pontos</h2><ul class="ms-hist">${ultimos.map((p) => {
      const pr = projeto(p.projeto_id);
      return `<li><b>+${fmtPts(p.pontos)} ☀️</b> <span>${esc(p.titulo)}${pr ? ` → ${esc(pr.titulo)}` : ''}</span>
        <small>${esc([quemFoi(p.quem) || (p.quem == null && p.missao_id ? 'automática' : ''), new Date(p.created_at).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })].filter(Boolean).join(' · '))}</small></li>`;
    }).join('')}</ul>` : ''}`;
}

function cartaoProjeto(p) {
  const meta = Number(p.pontos_meta), tem = pontosDoProjeto(p.id, M.pontos);
  const anim = M.anim?.pid === p.id ? M.anim : null;
  const mostra = anim ? anim.de : tem; // ao cumprir, o cartão nasce no valor antigo e anima até o novo
  const pct = (v) => Math.min(100, meta ? (v / meta) * 100 : 0);
  const pronto = tem >= meta, n = ativasDoProjeto(p.id, M.missoes);
  return `<article class="ms-proj${pronto ? ' pronto' : ''}" id="ms-p-${esc(p.id)}">
    <button type="button" class="ms-proj-bt" data-acao="ms-proj" data-id="${esc(p.id)}" aria-label="${esc(nomeProj(p))}: ${fmtPts(tem)} de ${fmtPts(meta)} pontos. ${pronto ? 'Pode comprar!' : `Faltam ${fmtPts(meta - tem)}.`} Toque para ajustar">
      <span class="ms-linha"><span class="ms-proj-nome">${esc(nomeProj(p))}</span><span class="ms-falta">${pronto ? 'Pode comprar! ☀️' : `faltam ${fmtPts(meta - tem)} ☀️`}</span></span>
      <span class="ms-num"><b data-ms-num="${tem}">${fmtPts(mostra)}</b> <span>de ${fmtPts(meta)} ☀️</span></span>
      <span class="fbar ms-bar"><i style="width:${pct(mostra)}%" data-ms-para="${pct(tem)}"></i></span>
      <span class="ms-linha ms-vagas"><span>missões ${n} de ${MAX_MISSOES}</span>
        <span class="ms-slots" aria-hidden="true">${[0, 1, 2].map((i) => `<i class="${i < n ? 'on' : ''}"></i>`).join('')}</span></span>
    </button></article>`;
}

function cartaoMissao(m) {
  if (m.tipo === 'ritmo') return cartaoAuto(m);
  const p = projeto(m.projeto_id), feita = feitaAgora(m, M.pontos, hoje()), unica = m.frequencia === 'unica', v = vezes(m, M.pontos);
  const i = membros().findIndex((x) => x.id === m.responsavel_id), quem = i < 0 ? 'casal' : i === 0 ? 'um' : 'outro';
  return `<article class="ms-card${feita ? ' feita' : ''}" id="ms-m-${esc(m.id)}">
    <div class="ms-linha"><span class="ms-pill ms-${quem}">${esc(ROT_FREQ[m.frequencia])} · ${esc(nomeQuem(m.responsavel_id))}</span>
      <button type="button" class="ms-x" data-acao="ms-tirar" data-id="${esc(m.id)}" aria-label="Tirar a missão ${esc(m.titulo)}">×</button></div>
    <p class="ms-tit">${esc(m.titulo)}</p>
    <div class="ms-linha"><span class="ms-info">${fmtPts(m.pontos)} ☀️ → ${esc(p ? p.titulo : 'projeto')}${v && !unica ? ` · cumprida ${v}×` : ''}</span>
      <button type="button" class="primario ms-cumpri" data-acao="ms-cumprir" data-id="${esc(m.id)}"${feita ? ' disabled' : ''}>${feita ? (unica ? 'Cumprida ✓' : 'Feita ✓') : 'Cumpri!'}</button></div>
    ${feita ? `<p class="ms-volta">${unica ? 'Missão concluída. Tire da lista para abrir espaço no projeto.' : `Feita neste período · ${quandoVolta(m)}`}</p>` : ''}
  </article>`;
}

function cartaoAuto(m) {
  const p = projeto(m.projeto_id), h = hoje(), per = periodoRitmo(m, h), v = vezes(m, M.pontos);
  const i = membros().findIndex((x) => x.id === m.responsavel_id), quem = i < 0 ? 'casal' : i === 0 ? 'um' : 'outro';
  const g = M.gastos[`${per.ini}|${h}`];
  const cat = String(m.categoria || '').toLowerCase();
  let corpo;
  if (!temAcesso()) corpo = `<p class="ms-volta">O app confere sozinho no fim de cada período · dia ${per.dia} de ${per.n}</p>`;
  else if (!g?.cats) corpo = `<p class="ms-volta">${g?.erro ? 'Não consegui buscar o gasto no Ritmo agora' : 'Conferindo o gasto no Ritmo…'} · dia ${per.dia} de ${per.n}</p>`;
  else {
    const meta = g.metas?.[m.categoria], lim = limiteDaMissao(m, meta), gasto = Number(g.cats[m.categoria] || 0), acima = gasto > lim;
    corpo = meta ? `<div class="ms-linha ms-gasto"><span>gasto em ${esc(cat)}: <b>${brl(gasto)}</b> de ${brl(lim)}</span><span>dia ${per.dia} de ${per.n}</span></div>
      <span class="fbar ms-bar-auto"><i class="${acima ? 'over' : ''}" style="width:${Math.min(100, lim ? (gasto / lim) * 100 : 0)}%"></i></span>
      ${acima ? '<p class="ms-volta">Passou do ritmo neste período. Respira: o próximo começa do zero.</p>' : ''}`
      : `<p class="ms-volta">${esc(m.categoria)} está sem meta neste mês no Ritmo · dia ${per.dia} de ${per.n}</p>`;
  }
  // resultado do período que acabou de fechar
  const ontem = ymd(new Date(deYmd(per.ini).getTime() - 864e5));
  const c = M.conferencias.find((x) => x.missao_id === m.id && x.periodo_fim === ontem);
  const res = !c ? '' : `<p class="ms-resultado${c.dentro ? ' ok' : ''}">${temAcesso()
    ? (c.dentro ? `Período encerrado: ${brl(c.gasto)} de ${brl(c.limite)}. Dentro do ritmo! O app pontuou sozinho.`
      : `Período encerrado: passou ${brl(c.gasto - c.limite)} do ritmo. Sem pontos desta vez. O próximo período começa do zero.`)
    : (c.dentro ? 'Período encerrado dentro do ritmo! O app pontuou sozinho.' : 'O último período passou do ritmo. O próximo começa do zero.')}</p>`;
  return `<article class="ms-card ms-auto" id="ms-m-${esc(m.id)}">
    <div class="ms-linha"><span class="ms-pill ms-${quem}">${esc(ROT_FREQ[m.frequencia])} · ${esc(nomeQuem(m.responsavel_id))}</span>
      <span class="ms-linha"><span class="ms-tag-auto">auto</span><button type="button" class="ms-x" data-acao="ms-tirar" data-id="${esc(m.id)}" aria-label="Tirar a missão ${esc(m.titulo)}">×</button></span></div>
    <p class="ms-tit">${esc(m.titulo)}</p>
    ${corpo}${res}
    <p class="ms-info ms-info-auto">${fmtPts(m.pontos)} ☀️ → ${esc(p ? p.titulo : 'projeto')}${v ? ` · conquistada ${v}×` : ''}</p>
  </article>`;
}

/** depois de desenhar: barra e número do projeto que acabou de ganhar pontos sobem do valor antigo ao novo */
export function depoisDeDesenhar() {
  const a = M.anim; if (!a) return;
  M.anim = null;
  const card = document.getElementById(`ms-p-${a.pid}`); if (!card) return;
  const barra = card.querySelector('[data-ms-para]'), num = card.querySelector('[data-ms-num]');
  if (semMovimento()) { barra.style.width = `${barra.dataset.msPara}%`; num.textContent = fmtPts(a.para); return; }
  requestAnimationFrame(() => { barra.style.width = `${barra.dataset.msPara}%`; });
  const t0 = performance.now(), dur = 700;
  const passo = (t) => {
    const k = Math.min(1, (t - t0) / dur), e = 1 - (1 - k) ** 3;
    num.textContent = fmtPts(a.de + (a.para - a.de) * e);
    if (k < 1) requestAnimationFrame(passo);
  };
  requestAnimationFrame(passo);
  card.classList.remove('ms-pulo'); void card.offsetWidth; card.classList.add('ms-pulo');
}

// ---------- confete (canvas-confetti, carregado só quando é preciso) ----------
let confeteP = null;
const confete = () => (confeteP ||= import('https://cdn.jsdelivr.net/npm/canvas-confetti@1.9.3/+esm').then((m) => m.default).catch(() => null));
const coresListras = () => {
  const cs = getComputedStyle(document.documentElement);
  return ['--sol-listra-1', '--sol-listra-2', '--sol-listra-3', '--sol-listra-4'].map((v) => cs.getPropertyValue(v).trim()).filter(Boolean);
};
async function confetePequeno(ret) {
  if (semMovimento()) return;
  const f = await confete(); if (!f) return;
  f({ particleCount: 70, spread: 70, startVelocity: 35, scalar: 0.9, colors: coresListras(), shapes: ['circle', 'square'], disableForReducedMotion: true,
    origin: { x: (ret.left + ret.width / 2) / innerWidth, y: ret.top / innerHeight } });
}
async function confeteGrande() {
  if (semMovimento()) return;
  const f = await confete(); if (!f) return;
  const cores = coresListras(), fim = Date.now() + 1800;
  f({ particleCount: 160, spread: 120, startVelocity: 45, origin: { y: 0.3 }, colors: cores, disableForReducedMotion: true });
  (function lados() {
    f({ particleCount: 5, angle: 60, spread: 60, origin: { x: 0, y: 0.4 }, colors: cores, disableForReducedMotion: true });
    f({ particleCount: 5, angle: 120, spread: 60, origin: { x: 1, y: 0.4 }, colors: cores, disableForReducedMotion: true });
    if (Date.now() < fim) requestAnimationFrame(lados);
  })();
}
/** "+60 ☀️" subindo de onde foi o toque */
function voar(txt, ret) {
  if (semMovimento()) return;
  const el = document.createElement('div');
  el.className = 'ms-voa'; el.textContent = txt; el.setAttribute('aria-hidden', 'true');
  el.style.left = `${ret.left + ret.width / 2}px`; el.style.top = `${ret.top}px`;
  document.body.append(el);
  setTimeout(() => el.remove(), 1300);
}

// ---------- ações ----------
async function cumprir(id, botao) {
  const m = M.missoes.find((x) => x.id === id); if (!m || m.tipo === 'ritmo' || feitaAgora(m, M.pontos, hoje())) return;
  const ret = botao.getBoundingClientRect();
  const p = projeto(m.projeto_id), meta = Number(p?.pontos_meta) || 0, antes = pontosDoProjeto(m.projeto_id, M.pontos);
  botao.disabled = true;
  let novo;
  try { novo = await C.loja.missoes.cumprir(id); } catch (e) {
    botao.disabled = false;
    if (e.jaFeita) { C.toast('Essa já foi cumprida neste período.'); return carregarMissoes(); }
    return C.toast('Não consegui registrar. Verifique a internet.');
  }
  M.pontos.push(novo);
  const depois = antes + Number(novo.pontos);
  M.anim = { pid: m.projeto_id, de: antes, para: depois };
  C.render();
  confetePequeno(ret); voar(`+${fmtPts(novo.pontos)} ☀️`, ret);
  C.toast(`+${fmtPts(novo.pontos)} ☀️ para ${p ? p.titulo : 'o projeto'}`, { rotulo: 'Desfazer', fn: () => desfazer(novo) });
  if (meta && antes < meta && depois >= meta) setTimeout(() => celebrar(p), semMovimento() ? 0 : 900);
}
async function desfazer(ponto) {
  try {
    await C.loja.missoes.desfazer(ponto.id);
    M.pontos = M.pontos.filter((x) => x.id !== ponto.id);
    C.render(); C.toast('Pontos desfeitos');
  } catch { C.toast('Não consegui desfazer.'); }
}
function celebrar(p) {
  document.getElementById('toast')?.classList.remove('vis'); // o aviso não cobre a festa (os pontos podem ser tirados na folha do projeto)
  C.abrirFolha(`<div class="alca"></div>${festaSol('Pode comprar!', !semMovimento())}
    <p class="ms-festa-txt">${esc(nomeProj(p))} chegou a ${fmtPts(p.pontos_meta)} ☀️. Esforço de vocês dois!</p>
    <div class="acoes"><span></span><button type="button" class="primario" data-ok>Oba!</button></div>`, (folha) => {
    folha.querySelector('[data-ok]').addEventListener('click', () => C.fecharFolha());
  });
  confeteGrande();
}

async function tirar(id) {
  const m = M.missoes.find((x) => x.id === id); if (!m) return;
  if (!confirm(`Tirar a missão "${m.titulo}"? Os pontos já ganhos continuam no projeto.`)) return;
  try {
    await C.loja.missoes.tirar(id);
    M.missoes = M.missoes.filter((x) => x.id !== id);
    C.render(); C.toast('Missão tirada. Abriu espaço no projeto.');
  } catch { C.toast('Não consegui tirar agora.'); }
}

/** pontos necessários de um projeto (+ os últimos pontos dele, com a opção de tirar algum lançado por engano) */
function abrirProjeto(pid) {
  const p = projeto(pid); if (!p) return;
  const lanc = M.pontos.filter((x) => x.projeto_id === pid).sort((a, b) => String(b.created_at).localeCompare(String(a.created_at))).slice(0, 8);
  C.abrirFolha(`<form class="form-conf" novalidate><div class="alca"></div><h2 style="margin:0 0 4px">${esc(nomeProj(p))}</h2>
    <p class="fsub" style="margin:0 0 10px">${p.valor_estimado ? `Preço aproximado: ${Number(p.valor_estimado).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 })}. ` : ''}Vocês decidem quantos pontos ele vale.</p>
    ${campoPontos(p.pontos_meta, p.valor_estimado)}
    ${lanc.length ? `<p class="ms-passo">Últimos pontos deste projeto</p><ul class="ms-hist">${lanc.map((x) => `<li><b>+${fmtPts(x.pontos)} ☀️</b> <span>${esc(x.titulo)}</span>
      <button type="button" class="ms-x" data-tirar-ponto="${esc(x.id)}" aria-label="Tirar estes pontos">×</button></li>`).join('')}</ul>` : ''}
    <div class="acoes"><span class="pj-acoes-sec">${p.pontos_meta && pontosDoProjeto(pid, M.pontos) >= p.pontos_meta ? '<button type="button" class="pilula" data-fim="conquista">Já compramos!</button>' : ''}
      <button type="button" class="pilula perigo" data-fim="excluir">Excluir</button></span><button type="submit" class="primario">Salvar</button></div></form>`, (folha) => {
    const f = folha.querySelector('form');
    ligarCampoPontos(f);
    folha.addEventListener('click', async (ev) => {
      const b = ev.target.closest('[data-fim]'); if (!b) return;
      const excluir = b.dataset.fim === 'excluir';
      if (excluir && !confirm(`Excluir "${p.titulo}"? Saem também as missões, os pontos, as etapas e os registros de dinheiro dele. Não dá para desfazer.`)) return;
      try {
        if (excluir) await excluirProjetoDeFora(pid);
        else { // as missões dele param (as automáticas não são mais conferidas); os pontos ficam no histórico
          for (const ms of M.missoes.filter((y) => y.projeto_id === pid)) await C.loja.missoes.tirar(ms.id);
          await conquistarDeFora(pid);
        }
        M.missoes = M.missoes.filter((x) => x.projeto_id !== pid);
        if (excluir) M.pontos = M.pontos.filter((x) => x.projeto_id !== pid);
        C.fecharFolha(); C.render();
        C.toast(excluir ? 'Projeto excluído' : 'Conquista! Ele foi para Projetos › Conquistas 🎉');
      } catch { C.toast('Não consegui fazer isso agora.'); }
    });
    f.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const n = f.pontos_meta.value.trim() ? lerNumero(f.pontos_meta.value) : null;
      if (f.pontos_meta.value.trim() && !(n >= 1 && n <= 10000000)) return C.toast('Use um número a partir de 1.');
      try {
        const s = await C.loja.projetos.salvarProjeto({ id: p.id, pontos_meta: n ? Math.round(n) : null });
        Object.assign(p, { pontos_meta: s.pontos_meta });
        C.fecharFolha(); C.render(); C.toast('Pontos do projeto salvos');
      } catch { C.toast('Não consegui salvar.'); }
    });
    folha.addEventListener('click', async (ev) => {
      const b = ev.target.closest('[data-tirar-ponto]'); if (!b) return;
      if (!confirm('Tirar estes pontos do projeto?')) return;
      try {
        await C.loja.missoes.desfazer(b.dataset.tirarPonto);
        M.pontos = M.pontos.filter((x) => x.id !== b.dataset.tirarPonto);
        b.closest('li').remove(); C.render(); C.toast('Pontos tirados');
      } catch { C.toast('Não consegui tirar.'); }
    });
  });
}

// ---------- montar missão ----------
const seg = (nome, opcoes, atual) => `<div class="seg">${opcoes.map(([v, r]) =>
  `<label><input type="radio" name="${nome}" value="${esc(v)}"${String(atual) === String(v) ? ' checked' : ''}><span>${esc(r)}</span></label>`).join('')}</div>`;

function abrirNova() {
  const vivos = projetosVivos();
  if (!vivos.length) return C.toast('Crie um projeto na aba Projetos primeiro.');
  const livres = vivos.filter((p) => ativasDoProjeto(p.id, M.missoes) < MAX_MISSOES);
  // o projeto sugerido: o com meta de pontos mais perto de completar, entre os que têm vaga
  const sugerido = [...livres].sort((a, b) => (b.pontos_meta ? 1 : 0) - (a.pontos_meta ? 1 : 0))[0];
  const quem = [...membros().map((m) => [m.id, m.apelido || m.nome]), ['', 'Casal']];
  const opcoesProj = vivos.map((p) => { const n = ativasDoProjeto(p.id, M.missoes), cheio = n >= MAX_MISSOES;
    return `<option value="${esc(p.id)}"${cheio ? ' disabled' : ''}${p === sugerido ? ' selected' : ''}>${esc(nomeProj(p))} (${n} de ${MAX_MISSOES}${cheio ? ', cheio' : ''})</option>`; }).join('');
  C.abrirFolha(`<form class="form-conf ms-form" novalidate><div class="alca"></div><h2 style="margin:0 0 8px">Nova missão</h2>
    <p class="ms-passo">1 · Onde vocês querem economizar?</p>
    <div class="ms-cats" id="ms-cats">${chipsCategorias()}</div>
    <div id="ms-insight"></div>
    <div id="ms-opcoes" class="ms-opcoes"></div>
    <p class="ms-passo">2 · A missão</p>
    <label class="campo"><span>Título</span><input name="titulo" maxlength="200" placeholder="Ex.: Café em casa de segunda a sexta" autocomplete="off"></label>
    <label class="campo"><span>Pontos ☀️</span><input name="pontos" inputmode="numeric" placeholder="Ex.: 50" autocomplete="off"></label>
    <div class="campo"><span>Frequência</span>${seg('frequencia', FREQS, 'semanal')}</div>
    <p class="ms-volta" id="ms-auto-nota" hidden>Automática: no fim de cada período o app confere o gasto no Ritmo e pontua sozinho.</p>
    <div class="campo"><span>Quem</span>${seg('quem', quem, '')}</div>
    <label class="campo"><span>Para qual projeto</span><select name="projeto">${opcoesProj}</select></label>
    <p class="ms-aviso" id="ms-aviso" role="status">${livres.length ? '' : `Todos os projetos já têm ${MAX_MISSOES} missões. Cumpra ou tire uma para abrir espaço. ☀️`}</p>
    <div class="acoes"><span></span><button type="submit" class="primario"${livres.length ? '' : ' disabled'}>Criar missão</button></div></form>`, (folha) => {
    const f = folha.querySelector('form');
    let ops = [], auto = null;
    /** automática escolhida: a frequência fica presa ao período (semana, quinzena ou mês) */
    const escolhaAuto = (o) => {
      auto = o;
      f.querySelectorAll('[name="frequencia"]').forEach((r) => { r.disabled = !!o && r.value !== freqDosDias(o.dias); });
      folha.querySelector('#ms-auto-nota').hidden = !o;
    };
    const preencherCats = () => { const c = folha.querySelector('#ms-cats'); if (c) c.innerHTML = chipsCategorias(); };
    // categorias reais do Ritmo: se ainda não vieram, busca agora e completa a lista quando chegarem
    if (!C.st.fin.dados && !C.st.fin.semAcesso) C.carregarRitmo().then(preencherCats);
    folha.addEventListener('click', (ev) => {
      const cat = ev.target.closest('[data-cat]');
      if (cat) {
        folha.querySelectorAll('[data-cat]').forEach((b) => b.setAttribute('aria-pressed', String(b === cat)));
        const c = categorias().find((x) => x.nome === cat.dataset.cat);
        ops = c ? [...(temAcesso() ? opcoesRitmo(c.nome, c.meta) : []), ...opcoesManuais(c.nome)] : IDEIAS_LIVRES;
        escolhaAuto(null);
        folha.querySelector('#ms-insight').innerHTML = c
          ? `<p class="ms-insight">No Ritmo, a meta de ${esc(c.nome.toLowerCase())} é <b>${brl(c.meta)} por mês</b> (≈ ${brl((c.meta * 7) / 30)} por semana).</p>`
          : '<p class="ms-insight">Ideias soltas, sem categoria da planilha. Escolha uma ou escreva a sua.</p>';
        folha.querySelector('#ms-opcoes').innerHTML = ops.map((o, i) => `<button type="button" class="ms-op" data-op="${i}">
          <span class="ms-op-tit">${esc(o.titulo)}</span><span class="ms-nivel ms-${esc(o.nivel === 'média' ? 'media' : o.nivel)}">${esc(o.nivel)}</span>
          <small>${o.auto ? `${o.ciclo === 'mes' ? 'de 1º ao último dia do mês · limite' : `${o.dias} dias a partir de hoje · limite`}: ${brl(o.limite)} · o app confere sozinho · ` : `${esc(ROT_FREQ[o.frequencia])} · `}sugestão: <b>${fmtPts(o.pontos)} ☀️</b></small></button>`).join('')
          + '<button type="button" class="ms-op" data-op="-1"><span class="ms-op-tit">Escrever a minha</span></button>';
        return;
      }
      const op = ev.target.closest('[data-op]');
      if (op) {
        folha.querySelectorAll('[data-op]').forEach((b) => b.setAttribute('aria-pressed', String(b === op)));
        const o = ops[Number(op.dataset.op)];
        if (o) { f.titulo.value = o.titulo; f.pontos.value = o.pontos; f.querySelector(`[name="frequencia"][value="${o.frequencia}"]`).checked = true; }
        else { f.titulo.value = ''; f.pontos.value = ''; f.titulo.focus(); }
        escolhaAuto(o?.auto ? o : null);
      }
    });
    f.projeto.addEventListener('change', () => { folha.querySelector('#ms-aviso').textContent = ''; });
    f.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const aviso = folha.querySelector('#ms-aviso');
      const titulo = f.titulo.value.trim(), pontos = lerNumero(f.pontos.value);
      if (!titulo) { aviso.textContent = 'Dê um título para a missão.'; return f.titulo.focus(); }
      if (!(pontos >= 1 && pontos <= 100000)) { aviso.textContent = 'Defina quantos pontos ela vale (de 1 a 100.000).'; return f.pontos.focus(); }
      const pid = f.projeto.value;
      if (!pid || ativasDoProjeto(pid, M.missoes) >= MAX_MISSOES) { aviso.textContent = `Esse projeto já tem ${MAX_MISSOES} missões. Cumpra ou tire uma para abrir espaço. ☀️`; return; }
      const row = { projeto_id: pid, titulo, pontos: Math.round(pontos), frequencia: f.frequencia.value, responsavel_id: f.quem.value || null, tipo: 'manual' };
      if (auto) Object.assign(row, { tipo: 'ritmo', categoria: auto.categoria, dias: auto.dias, ciclo: auto.ciclo, frequencia: freqDosDias(auto.dias) });
      try {
        const s = await C.loja.missoes.salvar(row);
        M.missoes.push(s);
        C.fecharFolha(); C.render(); C.toast(s.tipo === 'ritmo' ? 'Missão criada. O app confere sozinho no fim de cada período ☀️' : 'Missão criada ☀️');
        if (s.tipo === 'ritmo') buscarGastos();
        requestAnimationFrame(() => document.getElementById(`ms-m-${s.id}`)?.scrollIntoView({ behavior: semMovimento() ? 'auto' : 'smooth', block: 'center' }));
      } catch (e) {
        aviso.textContent = e.limite ? `Esse projeto já tem ${MAX_MISSOES} missões. Cumpra ou tire uma para abrir espaço. ☀️` : 'Não consegui criar. Verifique a internet.';
      }
    });
  });
}
const brl = (v) => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
const categorias = () => (C.st.fin.dados?.mes?.categorias || []).filter((c) => c.meta > 0);
function chipsCategorias() {
  const cs = categorias();
  const aviso = cs.length ? '' : C.st.fin.semAcesso ? '<p class="fsub">As categorias do Ritmo não estão disponíveis nesta conta.</p>'
    : C.st.fin.erro ? '<p class="fsub">Não consegui buscar as categorias no Ritmo agora.</p>' : '<p class="fsub">Buscando as categorias no Ritmo…</p>';
  return cs.map((c) => `<button type="button" class="ms-chip" data-cat="${esc(c.nome)}" aria-pressed="false">${esc(c.icone ? `${c.icone} ` : '')}${esc(c.nome)}</button>`).join('')
    + '<button type="button" class="ms-chip" data-cat="" aria-pressed="false">✨ Missão livre</button>' + aviso;
}

export function acaoMissoes(acao, b) {
  if (acao === 'ms-nova') abrirNova();
  if (acao === 'ms-cumprir') cumprir(b.dataset.id, b);
  if (acao === 'ms-tirar') tirar(b.dataset.id);
  if (acao === 'ms-proj') abrirProjeto(b.dataset.id);
}
