// Life OS — Agenda (telas).
import {
  ymd, deYmd, somaDias, inicioSemana, hm, pad, montarInicio, ocorrencias, interpretar, dataAmigavel,
  DIAS_CURTOS, DIAS_LONGOS, MESES, MESES_CURTOS, ROTULO_TIPO, ROTULO_REC,
} from './nucleo.js';
import { criarLoja } from './dados.js';
import { LISTRAS_TOPO, visualNovo, temaSol, contarNumeros, icone, anel, faixaSemana, cabCard, DEFS } from './componentes.js';
import { cardHoje, cardHojeV2, telaFinancas } from './financas.js';
import { initSaude, telaSaude, carregarSaude, acaoSaude, abrirNaSaude, prepararArquivo } from './saude.js';
import { initPets, telaPets, carregarPets, acaoPets, abrirNoPet } from './pets.js';
import { initCompras, telaCompras, iniciarCompras, carregarCompras, acaoCompras, cardComprasHoje, cardComprasHojeV2 } from './compras.js';
import { initProjetos, telaProjetos, carregarProjetos, acaoProjetos, abrirNoProjeto, cardProjetoHoje, cardProjetoHojeV2 } from './projetos.js';

const demo = new URLSearchParams(location.search).has('demo');
const $app = document.getElementById('app');
const st = {
  tela: 'hoje', itens: [], feitos: new Set(), rotina: null, sessao: null,
  refSemana: new Date(), refMes: new Date(), diaSel: ymd(new Date()), carregou: false,
  google: { conectado: false, email: null },
  membros: [], // família (para mostrar de quem é cada item compartilhado)
  foto: null, // link temporário da foto da família (bucket privado)
  fotoAjuste: null, // enquadramento da foto: { x, y, zoom } (x/y = ponto focal em %)
  // Finanças (Ritmo): só em memória, buscado na hora ao abrir/atualizar
  fin: { dados: null, carregando: false, erro: null, semAcesso: false, sub: 'mes', mes: null },
};
let loja;

// ---------- utilidades ----------
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const hojeY = () => ymd(new Date());
const chave = (id, dia) => `${id}|${dia}`;
const guardar = (k, v) => { try { localStorage.setItem(`lifeos:${k}`, JSON.stringify(v)); } catch {} };
const lembrar = (k, padrao) => { try { const v = localStorage.getItem(`lifeos:${k}`); return v == null ? padrao : JSON.parse(v); } catch { return padrao; } };

function feito(item, dia) {
  return item.recorrencia === 'nenhuma' ? item.status === 'feito' : st.feitos.has(chave(item.id, dia));
}
const PESO_PRIO = { alta: 0, media: 1, baixa: 2 };
function ordenar(a, b) {
  const ia = a.item, ib = b.item;
  const ta = ia.dia_inteiro || !ia.inicio ? '' : hm(new Date(ia.inicio));
  const tb = ib.dia_inteiro || !ib.inicio ? '' : hm(new Date(ib.inicio));
  return (a.dia || '').localeCompare(b.dia || '') || ta.localeCompare(tb)
    || PESO_PRIO[ia.prioridade] - PESO_PRIO[ib.prioridade] || ia.titulo.localeCompare(ib.titulo, 'pt-BR');
}
function doIntervalo(de, ate) {
  const out = [];
  for (const item of st.itens) for (const dia of ocorrencias(item, de, ate)) out.push({ item, dia });
  return out.sort(ordenar);
}
const doDia = (dia) => doIntervalo(dia, dia);

let toastTimer;
function toast(msg, acao) {
  let el = document.getElementById('toast');
  if (!el) { el = document.createElement('div'); el.id = 'toast'; el.setAttribute('role', 'status'); document.body.append(el); }
  el.innerHTML = `<span>${esc(msg)}</span>${acao ? `<button type="button">${esc(acao.rotulo)}</button>` : ''}`;
  if (acao) el.querySelector('button').onclick = () => { el.classList.remove('vis'); acao.fn(); };
  el.classList.add('vis');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('vis'), acao ? 4500 : 2500);
}

// ---------- pedaços de interface ----------
function linhaItem({ item, dia }, { mostrarData = false } = {}) {
  const f = feito(item, dia);
  const partes = [];
  if (mostrarData && dia) partes.push(dataAmigavel(dia));
  if (item.inicio && !item.dia_inteiro) {
    let h = hm(new Date(item.inicio));
    if (item.fim) h += `–${hm(new Date(item.fim))}`;
    partes.push(h);
  }
  if (ROTULO_REC[item.recorrencia] && item.origem_modulo === 'agenda') partes.push(ROTULO_REC[item.recorrencia]);
  if (item.compartilhado && item.pessoa_id && st.membros.length > 1) {
    const p = st.membros.find((m) => m.id === item.pessoa_id);
    if (p) partes.push(item.avisar_todos ? `${p.apelido || p.nome} · avisa os dois` : (p.apelido || p.nome));
  }
  if (item.lembrete_min != null) partes.push('🔔');
  const atrasado = !f && dia && dia < hojeY() && item.recorrencia === 'nenhuma';
  const saude = item.origem_modulo === 'saude';
  const proj = item.origem_modulo === 'projetos', petsIt = item.origem_modulo === 'pets';
  return `<li class="item t-${item.tipo}${saude ? ' t-saude' : ''}${proj ? ' t-projeto' : ''}${petsIt ? ' t-pets' : ''}${f ? ' feito' : ''}${atrasado ? ' atrasado' : ''}">
    <button class="check" type="button" data-acao="alternar" data-id="${esc(item.id)}" data-dia="${dia || ''}"
      aria-pressed="${f}" aria-label="${f ? 'Desmarcar' : 'Marcar como feito'}: ${esc(item.titulo)}"></button>
    <button class="corpo" type="button" data-acao="editar" data-id="${esc(item.id)}">
      <span class="titulo">${esc(item.titulo)}</span>
      ${partes.length ? `<span class="meta">${esc(partes.join(' · '))}</span>` : ''}
    </button>
    ${item.prioridade === 'alta' && !f ? '<span class="prio" title="Prioridade alta"></span>' : ''}
  </li>`;
}
const lista = (linhas, opts) => `<ul class="lista">${linhas.map((l) => linhaItem(l, opts)).join('')}</ul>`;

function cabecalho(titulo, sobre, direita = '') {
  return `<header class="topo"><div>${sobre ? `<p class="sobre">${esc(sobre)}</p>` : ''}<h1>${esc(titulo)}</h1></div>${direita}</header>`;
}

// ---------- telas ----------
function rotinaHoje() {
  const r = st.rotina;
  if (!r || !r.modelos) return null;
  const agora = new Date();
  const modelo = Object.values(r.modelos).find((m) => m && !m.del && (m.dias || []).includes(agora.getDay()));
  if (!modelo) return null;
  const feitos = (r.dias && r.dias[ymd(agora)] && r.dias[ymd(agora)].feitos) || {};
  const itens = [...(modelo.itens || [])].sort((a, b) => (a.hora || '').localeCompare(b.hora || ''))
    .map((i) => ({ hora: i.hora, titulo: i.titulo, feito: !!feitos[i.id] }));
  return { nome: modelo.nome, itens };
}

function telaHoje() {
  if (visualNovo()) return telaHojeV2();
  const agora = new Date();
  const h = hojeY();
  const deHoje = doDia(h);
  const atrasados = st.itens
    .filter((i) => i.inicio && i.recorrencia === 'nenhuma' && i.status === 'pendente' && ymd(new Date(i.inicio)) < h)
    .map((item) => ({ item, dia: ymd(new Date(item.inicio)) })).sort(ordenar);
  const semData = st.itens.filter((i) => !i.inicio && i.status === 'pendente')
    .map((item) => ({ item, dia: null })).sort(ordenar);
  const feitosHoje = deHoje.filter((l) => feito(l.item, l.dia)).length;

  let html = cabecalho(`${agora.getDate()} de ${MESES[agora.getMonth()]}`, DIAS_LONGOS[agora.getDay()] + (agora.getDay() % 6 ? '-feira' : ''),
    `<button class="icone" type="button" data-acao="menu" aria-label="Menu">⋯</button>`);

  html += `<section><h2>Hoje ${deHoje.length ? `<span class="cont">${feitosHoje}/${deHoje.length}</span>` : ''}</h2>`;
  html += deHoje.length ? lista(deHoje) : `<p class="vazio">Nada marcado para hoje. Aproveite.</p>`;
  html += `</section>`;

  html += cardComprasHoje();
  html += cardProjetoHoje();
  html += cardHoje(st.fin);

  if (atrasados.length || semData.length) {
    html += `<section><h2>Pendências <span class="cont">${atrasados.length + semData.length}</span></h2>`;
    if (atrasados.length) html += `<h3>Atrasados</h3>${lista(atrasados, { mostrarData: true })}`;
    if (semData.length) html += `<h3>Sem data</h3>${lista(semData)}`;
    html += `</section>`;
  }

  const rot = rotinaHoje();
  if (rot) {
    const n = rot.itens.filter((i) => i.feito).length;
    html += `<details class="rotina" data-memoria="rotina-aberta"${lembrar('rotina-aberta', false) ? ' open' : ''}>
      <summary><span>Rotina · ${esc(rot.nome)}</span><span class="cont">${n}/${rot.itens.length}</span></summary>
      <ul class="rot">${rot.itens.map((i) => `<li class="${i.feito ? 'feito' : ''}"><span class="hora">${esc(i.hora || '')}</span><span>${esc(i.titulo)}</span></li>`).join('')}</ul>
      <p class="nota">Lido do compasso · marque por lá</p>
    </details>`;
  }
  return html;
}

/** Hoje no visual novo: faixa da semana, anel do dia, cartões em grade. Só desenho. */
function telaHojeV2() {
  const agora = new Date();
  const h = hojeY();
  const deHoje = doDia(h);
  const atrasados = st.itens
    .filter((i) => i.inicio && i.recorrencia === 'nenhuma' && i.status === 'pendente' && ymd(new Date(i.inicio)) < h)
    .map((item) => ({ item, dia: ymd(new Date(item.inicio)) })).sort(ordenar);
  const semData = st.itens.filter((i) => !i.inicio && i.status === 'pendente').map((item) => ({ item, dia: null })).sort(ordenar);
  const feitosHoje = deHoje.filter((l) => feito(l.item, l.dia)).length;
  const pendentes = deHoje.filter((l) => !feito(l.item, l.dia));
  const proximo = pendentes.find((l) => l.item.inicio && !l.item.dia_inteiro && new Date(l.item.inicio) >= agora);
  const ini = inicioSemana(agora);
  const dias = [...Array(7)].map((_, k) => {
    const d = somaDias(ini, k), dy = ymd(d);
    return { dia: dy, sem: DIAS_CURTOS[d.getDay()], num: d.getDate(), hoje: dy === h, passado: dy < h, itens: doDia(dy).length };
  });

  const diaSemana = `${DIAS_LONGOS[agora.getDay()].replace(/^./, (c) => c.toUpperCase())}${agora.getDay() % 6 ? '-feira' : ''}`, diaMes = `${agora.getDate()} de ${MESES[agora.getMonth()]}`;
  const tituloHoje = `${diaSemana}, ${diaMes}`;
  const cabSol = `<div class="sol-listras cima" aria-hidden="true"><i></i><i></i><i></i><i></i></div>
    <header class="sol-cab"><span class="sol-sol" aria-hidden="true"></span><h1><span>${diaSemana},</span> <span>${diaMes}</span></h1>
      <button class="icone" type="button" data-acao="menu" aria-label="Menu">⋯</button></header>`;
  let html = cabSol + (st.foto
    ? `<header class="vh-foto"><img src="${esc(st.foto)}" alt="Foto da família" decoding="async" style="${estiloFoto(st.fotoAjuste)}">
        <div class="vh-foto-txt"><h1>${tituloHoje}</h1></div>
        <button class="icone vh-foto-menu" type="button" data-acao="menu" aria-label="Menu">⋯</button></header>`
    : `<header class="topo vh-cab-padrao"><div><h1>${tituloHoje}</h1></div>
    <button class="icone" type="button" data-acao="menu" aria-label="Menu">⋯</button></header>`);
  html += faixaSemana(dias);

  const pct = deHoje.length ? (feitosHoje / deHoje.length) * 100 : 0;
  const resumo = !deHoje.length ? 'Nada marcado para hoje' : pendentes.length ? `${pendentes.length} ${pendentes.length === 1 ? 'pendente' : 'pendentes'}` : 'Tudo feito ✓';
  let col1 = `<section class="v-card">${cabCard('calendario', 'azul', 'Hoje', { mais: 'data-acao="novo"', maisRotulo: 'Novo item' })}
    <div class="vh-resumo">${anel(pct, deHoje.length ? `${feitosHoje}/${deHoje.length}` : '—', { sub: 'feitos', rotulo: `${feitosHoje} de ${deHoje.length} feitos` })}
      <div class="vh-resumo-txt"><b>${resumo}</b>${deHoje.length ? '' : '<span>Aproveite.</span>'}
      ${proximo ? `<span class="vh-prox">${icone('relogio')}${hm(new Date(proximo.item.inicio))} · ${esc(proximo.item.titulo)}</span>` : ''}</div></div>
    ${deHoje.length ? lista(deHoje) : ''}</section>`;
  if (atrasados.length || semData.length) {
    col1 += `<section class="v-card">${cabCard('alerta', 'coral', 'Pendências', { extra: `<span class="cont">${atrasados.length + semData.length}</span>` })}
      ${atrasados.length ? `<h3>Atrasados</h3>${lista(atrasados, { mostrarData: true })}` : ''}
      ${semData.length ? `<h3>Sem data</h3>${lista(semData)}` : ''}</section>`;
  }
  let col2 = cardHojeV2(st.fin) + cardComprasHojeV2() + cardProjetoHojeV2();
  const rot = rotinaHoje();
  if (rot) {
    const n = rot.itens.filter((i) => i.feito).length;
    col2 += `<details class="rotina" data-memoria="rotina-aberta"${lembrar('rotina-aberta', false) ? ' open' : ''}>
      <summary><span>Rotina · ${esc(rot.nome)}</span><span class="cont">${n}/${rot.itens.length}</span></summary>
      <ul class="rot">${rot.itens.map((i) => `<li class="${i.feito ? 'feito' : ''}"><span class="hora">${esc(i.hora || '')}</span><span>${esc(i.titulo)}</span></li>`).join('')}</ul>
      <p class="nota">Lido do compasso · marque por lá</p></details>`;
  }
  return html + `<div class="vh-grade"><div class="vh-col">${col1}</div><div class="vh-col">${col2}</div></div>`;
}

function telaSemana() {
  const ini = inicioSemana(st.refSemana);
  const fim = somaDias(ini, 6);
  const titulo = ini.getMonth() === fim.getMonth()
    ? `${ini.getDate()} – ${fim.getDate()} ${MESES_CURTOS[fim.getMonth()]}`
    : `${ini.getDate()} ${MESES_CURTOS[ini.getMonth()]} – ${fim.getDate()} ${MESES_CURTOS[fim.getMonth()]}`;
  const linhas = doIntervalo(ymd(ini), ymd(fim));
  let html = LISTRAS + cabecalho(titulo, 'Agenda', navPeriodo('semana')) + segAgenda('semana');
  const h = hojeY();
  for (let k = 0; k < 7; k++) {
    const d = somaDias(ini, k), dy = ymd(d);
    const doD = linhas.filter((l) => l.dia === dy);
    html += `<section class="dia${dy === h ? ' e-hoje' : ''}${dy < h ? ' passado' : ''}">
      <div class="dia-cab"><span class="dsem">${DIAS_CURTOS[d.getDay()]}</span><span class="dnum">${d.getDate()}</span>
      <button class="mais" type="button" data-acao="novo" data-dia="${dy}" aria-label="Adicionar em ${DIAS_LONGOS[d.getDay()]} ${d.getDate()}">+</button></div>
      ${doD.length ? lista(doD) : '<p class="vazio curto">—</p>'}
    </section>`;
  }
  return html;
}

function telaMes() {
  const ref = st.refMes;
  const y = ref.getFullYear(), m = ref.getMonth();
  const ini = inicioSemana(new Date(y, m, 1));
  const linhas = doIntervalo(ymd(ini), ymd(somaDias(ini, 41)));
  const porDia = {};
  for (const l of linhas) (porDia[l.dia] ||= []).push(l);
  const h = hojeY();
  let html = cabecalho(`${MESES[m]}${y !== new Date().getFullYear() ? ` ${y}` : ''}`, 'Agenda', navPeriodo('mes')) + segAgenda('mes');
  html = LISTRAS + html;
  html += `<div class="grade" role="grid"><div class="gcab">${['seg', 'ter', 'qua', 'qui', 'sex', 'sáb', 'dom'].map((d) => `<span>${d[0].toUpperCase()}</span>`).join('')}</div><div class="gdias">`;
  for (let k = 0; k < 42; k++) {
    const d = somaDias(ini, k), dy = ymd(d);
    if (k === 35 && d.getMonth() !== m) break; // não mostra uma 6ª linha vazia
    const ls = porDia[dy] || [];
    const pontos = ls.slice(0, 4).map((l) => `<i class="p t-${l.item.tipo}${l.item.origem_modulo === 'saude' ? ' t-saude' : l.item.origem_modulo === 'projetos' ? ' t-projeto' : l.item.origem_modulo === 'pets' ? ' t-pets' : ''}${feito(l.item, l.dia) ? ' feito' : ''}"></i>`).join('');
    html += `<button type="button" class="gdia${d.getMonth() !== m ? ' fora' : ''}${dy === h ? ' e-hoje' : ''}${dy === st.diaSel ? ' sel' : ''}"
      data-acao="sel-dia" data-dia="${dy}" aria-label="${d.getDate()} de ${MESES[d.getMonth()]}, ${ls.length} itens"><span>${d.getDate()}</span><span class="pontos">${pontos}</span></button>`;
  }
  html += `</div></div>`;
  const sel = deYmd(st.diaSel);
  const doSel = porDia[st.diaSel] || doDia(st.diaSel);
  html += `<section class="dia-sel"><div class="dia-cab"><h2>${DIAS_LONGOS[sel.getDay()].replace(/^./, (c) => c.toUpperCase())}, ${sel.getDate()} de ${MESES[sel.getMonth()]}</h2>
    <button class="mais" type="button" data-acao="novo" data-dia="${st.diaSel}" aria-label="Adicionar neste dia">+</button></div>
    ${doSel.length ? lista(doSel) : '<p class="vazio">Dia livre.</p>'}</section>`;
  return html;
}

function segAgenda(atual) {
  return `<div class="seg fseg seg-agenda" role="tablist">${[['semana', 'Semana'], ['mes', 'Mês']].map(([k, r]) =>
    `<button type="button" role="tab" data-acao="aba" data-aba="${k}" aria-selected="${atual === k}">${r}</button>`).join('')}</div>`;
}
function navPeriodo(qual) {
  return `<div class="navp"><button type="button" class="icone" data-acao="${qual}-ant" aria-label="Anterior">‹</button>
    <button type="button" class="pilula" data-acao="${qual}-hoje">Hoje</button>
    <button type="button" class="icone" data-acao="${qual}-prox" aria-label="Próximo">›</button></div>`;
}

// ---------- casca ----------
function montarCasca() {
  $app.innerHTML = `
    <main id="tela" tabindex="-1"></main>
    <button class="fab" type="button" data-acao="novo" aria-label="Novo item">+</button>
    <nav class="abas" aria-label="Telas"><div class="sol-listras rodape" aria-hidden="true"><i></i><i></i><i></i></div>
      ${[['hoje', '☀️', 'sol', 'Hoje'], ['agenda', '📅', 'calendario', 'Agenda'], ['compras', '🛒', 'carrinho', 'Compras'], ['projetos', '🎯', 'alvo', 'Projetos'],
        ['financas', '💰', 'carteira', 'Finanças'], ['saude', '❤️', 'coracao', 'Saúde'], ['pets', '🐾', 'pata', 'Pets']]
        .map(([k, i, svg, r]) => `<button type="button" data-acao="aba" data-aba="${k}"><span class="aba-ic" aria-hidden="true">${i}</span>${icone(svg, 'aba-svg')}<span class="aba-rot">${r}</span></button>`).join('')}
    </nav>
    ${demo ? '<p class="selo-demo">demonstração · nada é salvo</p>' : ''}${DEFS}`;
}

const TELAS_SOL = new Set(['hoje', 'semana', 'mes', 'compras', 'projetos', 'financas', 'saude', 'pets']); // telas já no tema Pôr do sol
const LISTRAS = LISTRAS_TOPO;
function render() {
  const tela = document.getElementById('tela');
  if (!tela) return;
  // tema Pôr do sol: vale só nas telas já migradas
  const solAntes = document.body.hasAttribute('data-sol');
  document.body.toggleAttribute('data-sol', temaSol() && visualNovo() && TELAS_SOL.has(st.tela));
  if (!st.carregou) { tela.innerHTML = '<p class="carregando">Carregando…</p>'; return; }
  document.body.dataset.tela = st.tela; // o + da agenda some em Finanças e Saúde
  const abrindo = st.tela === 'hoje' && temaSol() && visualNovo() && !st.aberturaIni;
  if (abrindo) st.aberturaIni = performance.now();
  const passou = st.aberturaIni ? (performance.now() - st.aberturaIni) / 1000 : 99;
  tela.classList.toggle('sol-abertura', st.tela === 'hoje' && passou < 2.2);
  tela.style.setProperty('--sol-passou', `${Math.min(passou, 9).toFixed(2)}s`);
  if (abrindo) setTimeout(() => tela.classList.remove('sol-abertura'), 2300);
  // troca de tela: rápida e discreta
  tela.classList.toggle('sol-troca', document.body.hasAttribute('data-sol') && st.telaAnterior !== st.tela && !!st.telaAnterior);
  if (!solAntes || st.telaAnterior !== st.tela) setTimeout(() => tela.classList.remove('sol-troca'), 400);
  st.telaAnterior = st.tela;
  tela.innerHTML = st.tela === 'hoje' ? telaHoje() : st.tela === 'semana' ? telaSemana()
    : st.tela === 'financas' ? telaFinancas(st.fin) : st.tela === 'saude' ? telaSaude() : st.tela === 'projetos' ? telaProjetos() : st.tela === 'compras' ? telaCompras() : st.tela === 'pets' ? telaPets() : telaMes();
  if (st.tela === 'hoje' && passou < 1.2) contarNumeros(tela);
  document.querySelectorAll('.abas button').forEach((b) => b.setAttribute('aria-current', b.dataset.aba === (['semana', 'mes'].includes(st.tela) ? 'agenda' : st.tela) ? 'page' : 'false'));
}

async function carregar() {
  try {
    const [itens, feitos, rotina] = await Promise.all([
      loja.listarItens(), loja.listarFeitos(ymd(somaDias(new Date(), -400))), loja.rotina().catch(() => null),
    ]);
    st.itens = itens; st.feitos = new Set(feitos.map((f) => chave(f.item_id, f.data))); st.rotina = rotina; st.carregou = true;
  } catch (e) {
    console.error(e);
    toast('Não consegui carregar. Verifique a internet.');
  }
  render();
}

// ---------- Finanças (Ritmo, somente leitura) ----------
// Uma busca no Ritmo leva ~10-20 s (o Apps Script relê a planilha). Por isso:
// - se já há uma busca do mesmo mês em andamento, não começa outra (o ↻ só espera a atual);
// - ao voltar para o app, só busca de novo se os dados tiverem mais de 2 minutos.
let ritmoEmAndamento = null; // { mes, promessa }
let ritmoBuscadoEm = 0;
function carregarRitmo({ seVelho = false } = {}) {
  const mes = st.fin.mes;
  if (ritmoEmAndamento && ritmoEmAndamento.mes === mes) return ritmoEmAndamento.promessa;
  if (seVelho && Date.now() - ritmoBuscadoEm < 2 * 60_000) return Promise.resolve();
  const pedido = { mes };
  pedido.promessa = (async () => {
    st.fin.carregando = true; render();
    try {
      const dados = await loja.ritmo({ mes });
      if (ritmoEmAndamento !== pedido) return; // o usuário trocou de mês no meio: vale a busca nova
      st.fin.dados = dados; st.fin.erro = null; st.fin.semAcesso = false; ritmoBuscadoEm = Date.now();
    } catch (e) {
      if (ritmoEmAndamento !== pedido) return;
      console.warn('Ritmo', e);
      if (e.status === 403) st.fin.semAcesso = true;
      else st.fin.erro = e.message || 'Não consegui falar com o Ritmo.';
    }
    ritmoEmAndamento = null;
    st.fin.carregando = false; render();
  })();
  ritmoEmAndamento = pedido;
  return pedido.promessa;
}

// ---------- Google Agenda (mão única: Life OS → Google) ----------
let syncTimer;
function agendarSync(ms = 1500) {
  if (!st.google.conectado) return;
  clearTimeout(syncTimer);
  syncTimer = setTimeout(sincronizarGoogle, ms);
}
async function sincronizarGoogle() {
  try {
    for (let k = 0; k < 5; k++) { // a função envia em lotes
      const r = await loja.google('sincronizar');
      if (!r?.conectado) { st.google = { conectado: false, email: null }; return false; }
      if (!r.restantes) return true;
    }
    return true;
  } catch (e) { console.warn('Google Agenda', e); return false; }
}
async function verificarGoogle() {
  if (loja.demo) return;
  const p = new URLSearchParams(location.search);
  const res = p.get('google');
  if (res) { p.delete('google'); history.replaceState(null, '', location.pathname + (p.size ? `?${p}` : '')); }
  try { st.google = await loja.google('status'); } catch { st.google = { conectado: false, email: null }; }
  if (res === 'ok') toast('Google Agenda conectado ✓');
  if (res === 'erro') toast('Não consegui conectar o Google Agenda.');
  if (res === 'cancelado') toast('Conexão com o Google cancelada.');
  if (res === 'sem-permissao') toast('Faltou marcar a permissão do calendário. Conecte de novo e marque a caixinha.');
  agendarSync(res === 'ok' ? 0 : 1500);
}

// ---------- ações ----------
/** Item de saúde na agenda: abre o registro correspondente no módulo Saúde. */
/** foto da família (link temporário de 1 h; renova ao voltar para o app) */
async function carregarFoto() {
  const fam = st.membros[0]?.familia_id;
  if (!fam && !loja.demo) return;
  try {
    const [u, a] = await Promise.all([loja.fotoFamilia(fam), loja.ajusteFoto(fam).catch(() => null)]);
    if (u !== st.foto || JSON.stringify(a) !== JSON.stringify(st.fotoAjuste)) { st.foto = u; st.fotoAjuste = a; if (st.tela === 'hoje') render(); }
  }
  catch { /* sem foto: o Hoje fica com o título simples */ }
}
/** enquadramento: o ponto focal fica no centro do recorte e o zoom cresce a partir dele */
function estiloFoto(a) {
  if (!a) return '';
  const x = Math.max(0, Math.min(100, +a.x || 50)), y = Math.max(0, Math.min(100, +a.y || 50)), z = Math.max(1, Math.min(3, +a.zoom || 1));
  return `object-position:${x}% ${y}%;transform:scale(${z});transform-origin:${x}% ${y}%`;
}

/** janela de ajuste: arrastar move, pinça / barra / roda do mouse aproximam */
function abrirAjusteFoto() {
  const a = { x: 50, y: 30, zoom: 1, ...(st.fotoAjuste || {}) };
  abrirFolha(`<div class="alca"></div><h2 style="margin:0 0 4px">Ajustar a foto</h2>
    <p class="fsub" style="margin:0 0 12px">Arraste para posicionar. Aproxime com dois dedos, com a barra ou com a roda do mouse.</p>
    <div class="vh-foto foto-ajuste" aria-label="Pré-visualização do enquadramento"><img src="${esc(st.foto)}" alt="" draggable="false"></div>
    <label class="campo" style="margin-top:14px"><span>Zoom</span><input type="range" min="1" max="3" step="0.01" value="${a.zoom}" data-p="zoom" aria-label="Zoom"></label>
    <div class="acoes"><button type="button" class="pilula" data-p="original">Voltar ao original</button>
      <button type="button" class="primario" data-p="salvar">Salvar</button></div>`, (folha) => {
    const quadro = folha.querySelector('.foto-ajuste'), img = quadro.querySelector('img'), barra = folha.querySelector('[data-p="zoom"]');
    const desenhar = () => { img.style.cssText = estiloFoto(a); barra.value = a.zoom; };
    desenhar();
    const toques = new Map();
    let distIni = 0, zoomIni = 1;
    quadro.addEventListener('pointerdown', (ev) => {
      try { quadro.setPointerCapture(ev.pointerId); } catch { /* alguns navegadores recusam; o gesto segue igual */ }
      toques.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
      if (toques.size === 2) { const [p, q] = [...toques.values()]; distIni = Math.hypot(p.x - q.x, p.y - q.y); zoomIni = a.zoom; }
    });
    quadro.addEventListener('pointermove', (ev) => {
      const antes = toques.get(ev.pointerId); if (!antes) return;
      toques.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
      if (toques.size >= 2) { // pinça
        const [p, q] = [...toques.values()];
        const d = Math.hypot(p.x - q.x, p.y - q.y);
        if (distIni) a.zoom = Math.max(1, Math.min(3, +(zoomIni * d / distIni).toFixed(2)));
      } else { // arrastar: a foto acompanha o dedo, então o ponto focal anda ao contrário
        const r = quadro.getBoundingClientRect();
        a.x = Math.max(0, Math.min(100, a.x - ((ev.clientX - antes.x) / r.width) * 100 / a.zoom));
        a.y = Math.max(0, Math.min(100, a.y - ((ev.clientY - antes.y) / r.height) * 100 / a.zoom));
      }
      desenhar();
    });
    const soltar = (ev) => { toques.delete(ev.pointerId); if (toques.size < 2) distIni = 0; };
    quadro.addEventListener('pointerup', soltar); quadro.addEventListener('pointercancel', soltar);
    quadro.addEventListener('wheel', (ev) => { ev.preventDefault(); a.zoom = Math.max(1, Math.min(3, +(a.zoom - ev.deltaY * 0.002).toFixed(2))); desenhar(); }, { passive: false });
    barra.addEventListener('input', () => { a.zoom = +barra.value; desenhar(); });
    folha.addEventListener('click', async (ev) => {
      const b = ev.target.closest('[data-p]'); if (!b) return;
      if (b.dataset.p === 'original') { Object.assign(a, { x: 50, y: 30, zoom: 1 }); desenhar(); }
      if (b.dataset.p === 'salvar') {
        const final = { x: +a.x.toFixed(1), y: +a.y.toFixed(1), zoom: a.zoom };
        b.disabled = true;
        try { await loja.salvarAjusteFoto(st.membros[0]?.familia_id, final); st.fotoAjuste = final; fecharFolha(); render(); toast('Enquadramento salvo ✓'); }
        catch { b.disabled = false; toast('Não consegui salvar o enquadramento.'); }
      }
    });
  });
}

function irPara(tela) { st.tela = tela; guardar('tela', tela); render(); window.scrollTo(0, 0); }
function irParaSaude(item, opcoes) {
  st.tela = 'saude'; guardar('tela', 'saude'); render(); window.scrollTo(0, 0);
  abrirNaSaude(item, opcoes);
}

async function alternar(id, dia) {
  const item = st.itens.find((i) => i.id === id);
  if (!item) return;
  const rec = item.recorrencia !== 'nenhuma';
  const estava = feito(item, dia);
  // concluir uma consulta = registrar a consulta (o registro marca o item como feito)
  if (!estava && item.origem_modulo === 'saude' && item.origem_tipo === 'consulta') return irParaSaude(item, { registrar: true });
  if (!estava && item.origem_modulo === 'pets' && item.origem_tipo === 'pet_cuidado') return abrirNoPet(item, { aplicar: true });
  const k = chave(id, dia);
  const aplicar = (marcado) => {
    if (rec) marcado ? st.feitos.add(k) : st.feitos.delete(k);
    else item.status = marcado ? 'feito' : 'pendente';
  };
  aplicar(!estava);
  if (!estava && navigator.vibrate) navigator.vibrate(8);
  // animação curta antes de redesenhar
  const btn = document.querySelector(`.check[data-id="${CSS.escape(id)}"][data-dia="${dia || ''}"]`);
  if (btn) { btn.closest('.item').classList.toggle('feito', !estava); btn.setAttribute('aria-pressed', String(!estava)); }
  setTimeout(render, 280);
  try {
    if (rec) await (estava ? loja.desmarcar(id, dia) : loja.marcar(id, dia));
    else { await loja.atualizar(id, { status: item.status }); agendarSync(); if (item.origem_modulo === 'projetos') carregarProjetos(); }
    const sumiu = !estava && !rec && (!item.inicio || dia < hojeY());
    if (sumiu) toast('Feito ✓', { rotulo: 'Desfazer', fn: () => alternar(id, dia) });
  } catch (e) {
    console.error(e);
    aplicar(estava); render();
    toast('Não consegui salvar. Verifique a internet.');
  }
}

function abrirMenu() {
  const email = st.sessao?.user?.email || '';
  const g = st.google;
  const blocoGoogle = loja.demo ? '' : g.conectado
    ? `<p class="menu-sub">Google Agenda conectado${g.email ? ` · ${esc(g.email)}` : ''}</p>
       <button type="button" class="linha-menu" data-menu="g-sync">Enviar para o Google Agenda agora</button>
       <button type="button" class="linha-menu" data-menu="g-sair">Desconectar Google Agenda</button>`
    : `<button type="button" class="linha-menu" data-menu="g-conectar">Conectar Google Agenda</button>`;
  abrirFolha(`
    <div class="alca"></div>
    <p class="menu-email">${esc(email)}</p>
    ${loja.demo ? '' : '<div id="menu-familia"><p class="menu-sub">Família…</p></div>'}
    ${blocoGoogle}
    <label class="linha-menu" style="cursor:pointer">${st.foto ? 'Trocar a foto da família' : 'Pôr uma foto da família'}<input type="file" accept="image/*" id="menu-foto" hidden></label>
    ${st.foto ? '<button type="button" class="linha-menu" data-menu="ajustar-foto">Ajustar o enquadramento da foto</button><button type="button" class="linha-menu" data-menu="tirar-foto">Tirar a foto da família</button>' : ''}
    <button type="button" class="linha-menu" data-menu="tema">${temaSol() ? 'Usar o visual anterior' : 'Usar o tema Pôr do sol'}</button>
    <button type="button" class="linha-menu" data-menu="visual">${visualNovo() ? 'Usar o visual antigo' : 'Usar o visual novo'}</button>
    <button type="button" class="linha-menu" data-menu="recarregar">Recarregar</button>
    <button type="button" class="linha-menu perigo" data-menu="sair">Sair da conta</button>`, (folha) => {
    const caixaFamilia = folha.querySelector('#menu-familia');
    let membros = [];
    if (caixaFamilia) {
      loja.membros().then((lista) => {
        membros = lista;
        caixaFamilia.innerHTML = `<p class="menu-sub fam-tit">Família</p>${lista.map((m) => `
          <div class="fam-linha"><span>${esc(m.apelido || m.nome)}${m.user_id === st.sessao?.user?.id ? ' <small>· você</small>' : m.user_id ? ' <small>· com login</small>' : ' <small>· sem login</small>'}</span>
          ${m.user_id ? '' : `<button type="button" class="pilula" data-menu="convidar" data-id="${esc(m.id)}">Convidar</button>`}</div>`).join('')}`;
      }).catch(() => { caixaFamilia.innerHTML = ''; });
    }
    folha.querySelector('#menu-foto')?.addEventListener('change', async (ev) => {
      const arquivo = ev.target.files[0]; if (!arquivo) return;
      const fam = st.membros[0]?.familia_id;
      if (!fam && !loja.demo) return toast('Ainda carregando a família. Tente de novo em instantes.');
      fecharFolha(); toast('Enviando a foto…');
      try { const a = await prepararArquivo(arquivo); await loja.trocarFotoFamilia(fam, a); st.fotoAjuste = null; await carregarFoto(); toast('Foto da família salva ✓'); }
      catch (e) { toast(e.message || 'Não consegui salvar a foto.'); }
    });
    folha.addEventListener('click', async (ev) => {
      const alvo = ev.target.closest('[data-menu]');
      const op = alvo?.dataset.menu;
      if (op === 'convidar') {
        const m = membros.find((x) => x.id === alvo.dataset.id);
        const email = prompt(`E-mail de ${m.apelido || m.nome} para o convite:`, m.email || '');
        if (!email) return;
        if (!confirm(`Enviar convite do Life OS para ${email.trim()}?\n${m.apelido || m.nome} vai receber um e-mail para criar a própria senha.`)) return;
        alvo.disabled = true;
        try { await loja.convidar(m.id, email.trim()); fecharFolha(); toast(`Convite enviado para ${m.apelido || m.nome}`); }
        catch (e) { alvo.disabled = false; toast(e.message); }
        return;
      }
      if (op === 'g-conectar') {
        try { const r = await loja.google('link'); if (!r?.url) throw new Error('sem url'); location.href = r.url; }
        catch (e) { console.error(e); toast('Não consegui abrir o Google. A configuração no Google Cloud já foi feita?'); }
      }
      if (op === 'g-sync') { fecharFolha(); toast((await sincronizarGoogle()) ? 'Google Agenda atualizado' : 'Não consegui falar com o Google Agenda.'); }
      if (op === 'g-sair') {
        if (!confirm('Desconectar o Google Agenda? O calendário “Life OS” continua lá, só para de receber novidades.')) return;
        fecharFolha();
        try { st.google = await loja.google('desconectar'); toast('Google Agenda desconectado'); }
        catch { toast('Não consegui desconectar. Tente de novo.'); }
      }
      if (op === 'tema') {
        const ligar = !temaSol();
        try { localStorage.setItem('lifeos:tema-escolha', ligar ? 'sol' : 'nenhum'); } catch { /* ok */ }
        if (ligar) document.documentElement.dataset.tema = 'sol'; else delete document.documentElement.dataset.tema;
        st.aberturaIni = 0; fecharFolha(); render();
      }
      if (op === 'ajustar-foto') { fecharFolha(); setTimeout(abrirAjusteFoto, 250); }
      if (op === 'tirar-foto') {
        if (!confirm('Tirar a foto da família do Hoje? Ela é apagada do armazenamento.')) return;
        fecharFolha();
        try { await loja.tirarFotoFamilia(st.membros[0]?.familia_id); st.foto = null; st.fotoAjuste = null; render(); toast('Foto removida'); }
        catch { toast('Não consegui tirar a foto.'); }
      }
      if (op === 'visual') {
        const novo = !visualNovo();
        try { localStorage.setItem('lifeos:visual-escolha', novo ? 'novo' : 'antigo'); } catch { /* ok */ }
        if (novo) document.documentElement.dataset.visual = 'novo'; else delete document.documentElement.dataset.visual;
        fecharFolha(); render();
      }
      if (op === 'recarregar') { fecharFolha(); await carregar(); agendarSync(0); toast('Atualizado'); }
      if (op === 'sair') { fecharFolha(); await loja.sair(); if (!demo) telaLogin(); }
    });
  });
}

// ---------- folha (novo / editar) ----------
let folhaAberta = null;
function abrirFolha(html, montar) {
  fecharFolha(true);
  const veu = document.createElement('div');
  veu.className = 'veu';
  veu.innerHTML = `<div class="folha" role="dialog" aria-modal="true">${html}</div>`;
  document.body.append(veu);
  const folha = veu.firstElementChild;
  veu.addEventListener('click', (ev) => { if (ev.target === veu) fecharFolha(); });
  const ajustar = () => { // mantém a folha acima do teclado
    const vv = window.visualViewport;
    if (vv) folha.style.marginBottom = `${Math.max(0, window.innerHeight - vv.height - vv.offsetTop)}px`;
  };
  window.visualViewport?.addEventListener('resize', ajustar);
  folhaAberta = { veu, sairTeclado: () => window.visualViewport?.removeEventListener('resize', ajustar) };
  montar(folha);
  requestAnimationFrame(() => veu.classList.add('vis'));
  return folha;
}
function fecharFolha(imediato) {
  if (!folhaAberta) return;
  const { veu, sairTeclado } = folhaAberta;
  folhaAberta = null; sairTeclado();
  if (imediato) return veu.remove();
  veu.classList.remove('vis');
  setTimeout(() => veu.remove(), 200);
}

const LEMBRETES = [['', 'Sem lembrete'], ['0', 'Na hora'], ['10', '10 min antes'], ['30', '30 min antes'], ['60', '1 h antes'], ['120', '2 h antes'], ['1440', '1 dia antes']];
const opcoes = (pares, atual) => pares.map(([v, r]) => `<option value="${v}"${String(atual ?? '') === v ? ' selected' : ''}>${r}</option>`).join('');
const segmentado = (nome, pares, atual) => `<div class="seg" role="radiogroup">${pares.map(([v, r]) =>
  `<label><input type="radio" name="${nome}" value="${v}"${v === atual ? ' checked' : ''}><span>${r}</span></label>`).join('')}</div>`;

function abrirItem({ id = null, dia = null } = {}) {
  const item = id ? st.itens.find((i) => i.id === id) : null;
  const ini = item?.inicio ? new Date(item.inicio) : null;
  const v = {
    texto: item?.titulo || '',
    data: ini ? ymd(ini) : '',
    hora: ini && !item.dia_inteiro ? hm(ini) : '',
    fim: item?.fim ? hm(new Date(item.fim)) : '',
    tipo: item?.tipo || 'tarefa', recorrencia: item?.recorrencia || 'nenhuma', prioridade: item?.prioridade || 'media',
    lembrete: item?.lembrete_min ?? '', descricao: item?.descricao || '',
  };
  const tocado = new Set(); // campos que a pessoa mexeu à mão (o texto não sobrescreve)

  abrirFolha(`
    <form class="form-item" novalidate>
      <div class="alca"></div>
      <input id="f-texto" class="texto" name="texto" value="${esc(v.texto)}" autocomplete="off" autocapitalize="sentences" enterkeyhint="done"
        placeholder="${item ? 'Título' : 'O que e quando? ex.: dentista amanhã 15h'}" aria-label="O que e quando">
      <p class="previa" id="f-previa" aria-live="polite"></p>
      <div class="quando">
        <input type="date" name="data" value="${v.data}" aria-label="Data">
        <input type="time" name="hora" value="${v.hora}" aria-label="Hora">
        <button type="button" class="pilula" data-f="sem-data">Sem data</button>
      </div>
      <details class="mais-opcoes"${item ? ' open' : ''}><summary>Mais opções</summary>
        <label class="campo"><span>Tipo</span>${segmentado('tipo', [['tarefa', 'Tarefa'], ['compromisso', 'Compromisso'], ['aniversario', 'Aniversário']], v.tipo)}</label>
        <label class="campo"><span>Prioridade</span>${segmentado('prioridade', [['baixa', 'Baixa'], ['media', 'Média'], ['alta', 'Alta']], v.prioridade)}</label>
        <div class="duas">
          <label class="campo"><span>Repetir</span><select name="recorrencia">${opcoes([['nenhuma', 'Não repete'], ['diaria', 'Todo dia'], ['semanal', 'Toda semana'], ['mensal', 'Todo mês'], ['anual', 'Todo ano']], v.recorrencia)}</select></label>
          <label class="campo"><span>Lembrete</span><select name="lembrete">${opcoes(LEMBRETES, v.lembrete)}</select></label>
        </div>
        <label class="campo campo-fim"><span>Termina às</span><input type="time" name="fim" value="${v.fim}"></label>
        <label class="campo"><span>Notas</span><textarea name="descricao" rows="2">${esc(v.descricao)}</textarea></label>
      </details>
      <div class="acoes">
        ${item ? '<button type="button" class="perigo" data-f="excluir">Excluir</button>' : '<span></span>'}
        <button type="submit" class="primario">Salvar</button>
      </div>
    </form>`, (folha) => {
    const f = folha.querySelector('form');
    const el = (n) => f.elements[n];
    const radio = (n) => f.querySelector(`input[name="${n}"]:checked`)?.value;
    const setRadio = (n, val) => { const r = f.querySelector(`input[name="${n}"][value="${val}"]`); if (r) r.checked = true; };
    const previa = folha.querySelector('#f-previa');

    const atualizarPrevia = () => {
      const tipo = radio('tipo');
      const titulo = item ? el('texto').value.trim() : interpretar(el('texto').value).titulo;
      const partes = [ROTULO_TIPO[tipo]];
      partes.push(el('data').value ? dataAmigavel(el('data').value) + (el('hora').value && tipo !== 'aniversario' ? `, ${el('hora').value}` : '') : 'sem data');
      const rec = tipo === 'aniversario' ? 'anual' : el('recorrencia').value;
      if (ROTULO_REC[rec] && el('data').value) partes.push(ROTULO_REC[rec]);
      if (radio('prioridade') === 'alta') partes.push('prioridade alta');
      previa.innerHTML = titulo ? `<b>${esc(titulo)}</b> <span>${esc(partes.join(' · '))}</span>` : '<span>Escreva naturalmente: “pagar luz dia 10 todo mês”</span>';
      folha.querySelector('.campo-fim').hidden = !(el('hora').value && tipo !== 'aniversario');
      el('hora').disabled = tipo === 'aniversario';
    };

    const aoDigitar = () => {
      if (item) return atualizarPrevia();
      const r = interpretar(el('texto').value);
      if (!tocado.has('data')) el('data').value = r.data || dia || '';
      if (!tocado.has('hora')) el('hora').value = r.hora || '';
      if (!tocado.has('tipo')) setRadio('tipo', r.tipo);
      if (!tocado.has('recorrencia')) el('recorrencia').value = r.recorrencia;
      if (!tocado.has('prioridade')) setRadio('prioridade', r.prioridade);
      if (!tocado.has('lembrete')) el('lembrete').value = r.hora ? '30' : '';
      atualizarPrevia();
    };

    el('texto').addEventListener('input', aoDigitar);
    f.addEventListener('change', (ev) => {
      const n = ev.target.name;
      if (n && n !== 'texto') tocado.add(n);
      if (n === 'hora' && ev.target.value && !tocado.has('tipo') && radio('tipo') === 'tarefa') setRadio('tipo', 'compromisso');
      atualizarPrevia();
    });
    f.addEventListener('click', async (ev) => {
      const op = ev.target.closest('[data-f]')?.dataset.f;
      if (op === 'sem-data') { el('data').value = ''; el('hora').value = ''; tocado.add('data'); tocado.add('hora'); atualizarPrevia(); }
      if (op === 'excluir') {
        const msg = item.recorrencia !== 'nenhuma' ? `Excluir “${item.titulo}” e todas as repetições?` : `Excluir “${item.titulo}”?`;
        if (!confirm(msg)) return;
        try {
          await loja.excluir(item.id);
          st.itens = st.itens.filter((i) => i.id !== item.id);
          fecharFolha(); render(); toast('Excluído'); agendarSync();
        } catch (e) { console.error(e); toast('Não consegui excluir. Verifique a internet.'); }
      }
    });

    let salvando = false;
    f.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      if (salvando) return;
      const tipo = radio('tipo');
      const titulo = (item ? el('texto').value : (interpretar(el('texto').value).titulo || el('texto').value)).trim();
      let data = el('data').value || null;
      const hora = tipo === 'aniversario' ? null : (el('hora').value || null);
      let recorrencia = tipo === 'aniversario' ? 'anual' : el('recorrencia').value;
      if (!titulo) { el('texto').focus(); return toast('Escreva o que é.'); }
      if (tipo === 'aniversario' && !data) { folha.querySelector('.mais-opcoes').open = true; el('data').focus(); return toast('Escolha a data do aniversário.'); }
      if (!data && recorrencia !== 'nenhuma') data = hojeY();
      if (!data && hora) data = hojeY();
      const fimH = hora && el('fim').value && el('fim').value > hora ? el('fim').value : null;
      const row = {
        titulo, tipo,
        descricao: el('descricao').value.trim() || null,
        inicio: montarInicio(data, hora),
        fim: fimH ? montarInicio(data, fimH) : null,
        dia_inteiro: !!data && !hora,
        recorrencia: data ? recorrencia : 'nenhuma',
        prioridade: radio('prioridade'),
        lembrete_min: el('lembrete').value === '' ? null : Number(el('lembrete').value),
      };
      salvando = true;
      try {
        if (item) Object.assign(item, await loja.atualizar(item.id, row));
        else st.itens.push(await loja.criar(row));
        fecharFolha(); render(); agendarSync();
        toast(item ? 'Atualizado' : (data ? `Salvo para ${dataAmigavel(data)}` : 'Salvo nas pendências'));
      } catch (e) {
        console.error(e); salvando = false;
        toast('Não consegui salvar. Verifique a internet.');
      }
    });

    aoDigitar();
    el('texto').focus();
    if (item) el('texto').select();
  });
}

// ---------- eventos globais ----------
document.addEventListener('click', (ev) => {
  const b = ev.target.closest('[data-acao]');
  if (!b || !$app.contains(b)) return;
  const { acao, id, dia, aba } = b.dataset;
  if (acao.startsWith('sd-') || acao.startsWith('sb-')) return acaoSaude(acao, b);
  if (acao.startsWith('pj-')) return acaoProjetos(acao, b);
  if (acao.startsWith('cp-')) return acaoCompras(acao, b);
  if (acao.startsWith('pt-')) return acaoPets(acao, b);
  const mudarMes = (n) => { const r = st.refMes; st.refMes = new Date(r.getFullYear(), r.getMonth() + n, 1); };
  switch (acao) {
    case 'aba': {
      const destino = aba === 'agenda' ? lembrar('agenda-vista', 'semana') : aba;
      if (['semana', 'mes'].includes(destino)) guardar('agenda-vista', destino);
      st.tela = destino; guardar('tela', destino); render(); window.scrollTo(0, 0);
      if (aba === 'financas') carregarRitmo();
      if (aba === 'saude') carregarSaude();
      if (aba === 'projetos') carregarProjetos();
      if (aba === 'compras') carregarCompras();
      if (aba === 'pets') carregarPets();
      break;
    }
    case 'abrir-fin': st.tela = 'financas'; st.fin.sub = 'mes'; render(); window.scrollTo(0, 0); carregarRitmo(); break;
    case 'fin-sub': st.fin.sub = b.dataset.sub; render(); break;
    case 'fin-atualizar': carregarRitmo(); break;
    case 'fin-mes': if (b.dataset.mes) { st.fin.mes = b.dataset.mes; carregarRitmo(); } break;
    case 'novo': abrirItem({ dia: dia || (st.tela === 'mes' ? st.diaSel : null) }); break;
    case 'editar': {
      const it = st.itens.find((i) => i.id === id);
      if (it?.origem_modulo === 'saude') irParaSaude(it);
      else if (it?.origem_modulo === 'projetos') abrirNoProjeto(it);
      else if (it?.origem_modulo === 'pets') abrirNoPet(it);
      else abrirItem({ id });
      break;
    }
    case 'alternar': alternar(id, dia || null); break;
    case 'menu': abrirMenu(); break;
    case 'sel-dia': {
      st.diaSel = dia;
      const d = deYmd(dia);
      if (d.getMonth() !== st.refMes.getMonth()) st.refMes = new Date(d.getFullYear(), d.getMonth(), 1);
      render(); break;
    }
    case 'semana-ant': st.refSemana = somaDias(st.refSemana, -7); render(); break;
    case 'semana-prox': st.refSemana = somaDias(st.refSemana, 7); render(); break;
    case 'semana-hoje': st.refSemana = new Date(); render(); break;
    case 'mes-ant': mudarMes(-1); render(); break;
    case 'mes-prox': mudarMes(1); render(); break;
    case 'mes-hoje': st.refMes = new Date(); st.diaSel = hojeY(); render(); break;
  }
});
document.addEventListener('toggle', (ev) => {
  const k = ev.target.dataset?.memoria;
  if (k) guardar(k, ev.target.open);
}, true);
document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') fecharFolha(); });
document.addEventListener('change', (ev) => {
  if (ev.target.id === 'fin-sel' && ev.target.value) { st.fin.mes = ev.target.value; carregarRitmo(); }
});
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && st.carregou) { carregar(); agendarSync(); carregarRitmo({ seVelho: true }); carregarProjetos(); carregarCompras(); carregarFoto(); if (st.tela === 'pets') carregarPets(); }
});

// ---------- login ----------
function telaLogin() {
  document.body.toggleAttribute('data-sol', temaSol() && visualNovo());
  st.carregou = false;
  $app.innerHTML = `
    <main class="login">
      <div class="marca"><img src="icones/icone-192.png" style="border-radius:14px" alt="" width="56" height="56"><h1>Life OS</h1></div>
      <form id="form-login">
        <input type="email" name="email" autocomplete="username" placeholder="E-mail" required aria-label="E-mail">
        <input type="password" name="senha" autocomplete="current-password" placeholder="Senha" required aria-label="Senha">
        <button class="primario" type="submit">Entrar</button>
        <p class="erro" role="alert"></p>
      </form>
      <button type="button" class="link-senha" id="esqueci">Esqueci a senha / primeiro acesso</button>
      <p class="dica">Mesma conta dos seus outros apps no Supabase.</p>
    </main>`;
  const f = document.getElementById('form-login');
  document.getElementById('esqueci').addEventListener('click', async () => {
    const email = (prompt('Seu e-mail: vamos mandar um link para você criar a senha.', f.email.value.trim()) || '').trim();
    if (!email) return;
    try {
      await loja.pedirLinkSenha(email);
      f.querySelector('.erro').textContent = '';
      toast('Se esse e-mail tiver conta, o link chega em instantes (veja também o lixo eletrônico).');
    } catch (e) {
      f.querySelector('.erro').textContent = /rate|seconds|many/i.test(e.message || '') ? 'Muitos pedidos seguidos. Espere um minuto e tente de novo.' : 'Não consegui enviar o link. Tente de novo.';
    }
  });
  f.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const btn = f.querySelector('button');
    btn.disabled = true; f.querySelector('.erro').textContent = '';
    try {
      await loja.entrar(f.email.value.trim(), f.senha.value);
      await iniciarApp();
    } catch (e) {
      f.querySelector('.erro').textContent = /invalid/i.test(e.message || '') ? 'E-mail ou senha incorretos.' : 'Não consegui entrar. Verifique a internet.';
      btn.disabled = false;
    }
  });
}

// Quem abre o link do convite (ou de redefinição) já entra logado, mas ainda sem senha.
function telaCriarSenha(tipo) {
  document.body.toggleAttribute('data-sol', temaSol() && visualNovo());
  $app.innerHTML = `
    <main class="login">
      <div class="marca"><img src="icones/icone-192.png" style="border-radius:14px" alt="" width="56" height="56"><h1>Life OS</h1></div>
      <p class="dica" style="margin-top:0">${tipo === 'invite' ? 'Boas-vindas! Crie a sua senha para entrar no Life OS.' : 'Crie uma senha nova.'}</p>
      <form id="form-senha">
        <input type="password" name="senha" autocomplete="new-password" placeholder="Senha (mínimo 8 caracteres)" minlength="8" required aria-label="Senha">
        <input type="password" name="senha2" autocomplete="new-password" placeholder="Repita a senha" minlength="8" required aria-label="Repita a senha">
        <button class="primario" type="submit">Salvar senha e entrar</button>
        <p class="erro" role="alert"></p>
      </form>
    </main>`;
  const f = document.getElementById('form-senha');
  f.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const erro = f.querySelector('.erro'), btn = f.querySelector('button');
    if (f.senha.value.length < 8) { erro.textContent = 'Use pelo menos 8 caracteres.'; return; }
    if (f.senha.value !== f.senha2.value) { erro.textContent = 'As duas senhas não são iguais.'; return; }
    btn.disabled = true; erro.textContent = '';
    try { await loja.definirSenha(f.senha.value); toast('Senha criada ✓'); await iniciarApp(); }
    catch (e) { btn.disabled = false; erro.textContent = /weak|short|least/i.test(e.message || '') ? 'Senha fraca: tente uma mais longa.' : 'Não consegui salvar a senha. Tente de novo.'; }
  });
}

async function iniciarApp() {
  st.sessao = await loja.sessao();
  st.tela = lembrar('tela', 'hoje');
  montarCasca(); render();
  loja.membros().then((l) => { st.membros = l; render(); carregarFoto(); }).catch(() => {});
  await carregar();
  verificarGoogle();
  carregarRitmo();
  if (st.tela === 'saude') carregarSaude();
  carregarProjetos(); // também alimenta o cartão do Hoje
  iniciarCompras(); // lista + tempo real
  if (st.tela === 'pets') carregarPets();
}

async function iniciar() {
  try {
    loja = await criarLoja(demo);
  } catch (e) {
    console.error(e);
    $app.innerHTML = '<p class="carregando">Sem conexão. Abra de novo quando tiver internet.</p>';
    return;
  }
  initSaude({ st, get loja() { return loja; }, render, abrirFolha, fecharFolha, toast, esc,
    agendaMudou: () => { carregar(); agendarSync(0); } }); // a Saúde mexeu na agenda: recarrega e manda para o Google
  initPets({ st, get loja() { return loja; }, render, abrirFolha, fecharFolha, toast, esc, irPara,
    agendaMudou: () => { carregar(); agendarSync(0); } });
  initCompras({ st, get loja() { return loja; }, render, abrirFolha, fecharFolha, toast, esc, irPara });
  initProjetos({ st, get loja() { return loja; }, render, abrirFolha, fecharFolha, toast, esc, irPara,
    agendaMudou: () => { carregar(); agendarSync(0); } });
  loja.aoSair(() => telaLogin());
  const sessao = await loja.sessao();
  if (sessao && loja.tipoLink) return telaCriarSenha(loja.tipoLink);
  if (!sessao) {
    telaLogin();
    if (loja.erroLink) document.querySelector('#form-login .erro').textContent = 'O link expirou ou já foi usado. Peça um convite novo.';
    return;
  }
  await iniciarApp();
}

iniciar();

if ('serviceWorker' in navigator && !['localhost', '127.0.0.1'].includes(location.hostname)) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}
