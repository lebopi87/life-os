// Life OS — Lista de compras da família: adicionar rápido, lista por seção, tempo real entre os celulares.
import { SECOES, normalizar, secaoPorDicionario, lerItem, lerLista } from './compras-nucleo.js';
import { cabCard, LISTRAS_TOPO, temaSol } from './componentes.js';

let C; // { st, loja, render, abrirFolha, fecharFolha, toast, esc, irPara }
const K = { carregou: false, erro: null, itens: [], memoria: [], sair: null, timer: null };
const esc = (s) => C.esc(s);
const ROT = Object.fromEntries(SECOES.map(([k, e, r]) => [k, { e, r }]));

export function initCompras(ctx) {
  C = ctx;
  document.addEventListener('submit', (ev) => { if (ev.target.id === 'cp-form') { ev.preventDefault(); enviar(); } });
  document.addEventListener('input', (ev) => { if (ev.target.id === 'cp-in') sugerir(); });
  document.addEventListener('focusin', (ev) => { if (ev.target.id === 'cp-in') sugerir(); });
}

// ---------- dados ----------
export async function carregarCompras() {
  try {
    const r = await C.loja.compras.listar();
    K.itens = r.itens; K.memoria = r.memoria; K.erro = null; K.carregou = true;
  } catch (e) {
    console.warn('Compras', e);
    if (!K.carregou) K.erro = 'Não consegui carregar a lista. Verifique a internet.';
  }
  redesenhar();
}
/** liga o tempo real (uma vez por sessão) */
export function iniciarCompras() {
  carregarCompras();
  if (!K.sair) K.sair = C.loja.compras.assinar(() => { clearTimeout(K.timer); K.timer = setTimeout(carregarCompras, 250); });
}
/** na tela de compras só troca a lista (o campo de digitar não perde o foco nem o texto) */
function redesenhar() {
  const alvo = document.getElementById('cp-lista');
  if (C.st.tela === 'compras' && alvo) { alvo.innerHTML = corpoLista(); const c = document.getElementById('cp-cont'); if (c) c.textContent = contTxt(); }
  else if (C.st.tela === 'compras' || C.st.tela === 'hoje') C.render();
}

const pendentes = () => K.itens.filter((i) => !i.comprado);
const contTxt = () => { const n = pendentes().length; return n ? `${n} ${n === 1 ? 'item' : 'itens'}` : 'lista vazia'; };

// ---------- telas ----------
export function telaCompras() {
  return `${LISTRAS_TOPO}<header class="topo"><div><p class="sobre">Da família</p><h1>Compras <span class="cont titulo-cont" id="cp-cont">${contTxt()}</span></h1></div></header>
    <form id="cp-form" class="cp-form" autocomplete="off">
      <input id="cp-in" enterkeyhint="done" placeholder="Ex.: leite, 2 pães, ovos" aria-label="Adicionar itens" autocapitalize="sentences">
      <button type="submit" class="primario" aria-label="Adicionar">+</button>
    </form>
    <div id="cp-sug" class="cp-sug" hidden></div>
    <div id="cp-lista">${corpoLista()}</div>`;
}

function corpoLista() {
  if (K.erro) return `<p class="ferro">${esc(K.erro)}</p>`;
  if (!K.carregou) return '<p class="vazio">Carregando…</p>';
  const pend = pendentes(), comp = K.itens.filter((i) => i.comprado).sort((a, b) => String(b.comprado_em).localeCompare(String(a.comprado_em)));
  if (!K.itens.length) return '<p class="vazio cp-vazio">A lista está vazia. Escreva acima, separando os itens por vírgula.</p>';
  let h = '';
  for (const [k] of SECOES) {
    const l = pend.filter((i) => i.secao === k);
    if (l.length) h += `<section class="cp-secao"><h3>${ROT[k].e} ${ROT[k].r}</h3><ul class="cp-itens">${l.map(linha).join('')}</ul></section>`;
  }
  if (!pend.length) {
    const festa = temaSol() && K.festaIni && Date.now() - K.festaIni < 6000;
    h += festa
      ? '<div class="sol-festa' + (K.festaAnimou ? '' : ' anima') + '" role="status"><span class="sol-festa-sol" aria-hidden="true"></span><p>Tudo comprado!</p></div>'
      : '<p class="vazio" style="margin-top:14px">Tudo comprado ✓</p>';
  }
  if (K.festaIni) K.festaAnimou = true;
  if (comp.length) {
    h += `<section class="cp-secao cp-comprados"><div class="sd-cab"><h3>Comprados (${comp.length})</h3>
      <button type="button" class="pilula" data-acao="cp-limpar">Limpar comprados</button></div>
      <ul class="cp-itens">${comp.map(linha).join('')}</ul></section>`;
  }
  return h;
}

const linha = (i) => `<li class="${i.comprado ? 'feito' : ''}">
  <button type="button" class="cp-toque" data-acao="cp-marcar" data-id="${esc(i.id)}" aria-pressed="${i.comprado}">
    <span class="cp-caixa" aria-hidden="true"></span><span class="cp-nome">${i.quantidade ? `<b>${esc(i.quantidade)}</b> ` : ''}${esc(i.nome)}</span></button>
  <button type="button" class="icone cp-ed" data-acao="cp-editar" data-id="${esc(i.id)}" aria-label="Editar ${esc(i.nome)}">⋯</button></li>`;

/** cartão da tela Hoje: 1 toque abre a lista */
export function cardComprasHoje() {
  if (!K.carregou) return '';
  const p = pendentes();
  return `<button type="button" class="cp-hoje" data-acao="cp-abrir"><span class="cp-hoje-ic" aria-hidden="true">🛒</span>
    <span><b>Compras</b> <span class="fmuted">· ${contTxt()}</span><br><small>${p.length ? esc(p.slice(0, 5).map((i) => i.nome).join(', ') + (p.length > 5 ? '…' : '')) : 'Toque para adicionar'}</small></span></button>`;
}

/** cartão de Compras no Hoje, visual novo */
export function cardComprasHojeV2() {
  if (!K.carregou) return '';
  const p = pendentes();
  return `<section class="v-card">${cabCard('carrinho', 'ciano', 'Compras', { mais: 'data-acao="cp-abrir"', maisRotulo: 'Adicionar à lista' })}
    <button type="button" class="vh-card-botao" data-acao="cp-abrir" style="border:0;background:none;padding:0">
      <span class="vh-compras"><span class="grande" data-contar="${p.length}">${p.length}</span><span class="vh-sub">${p.length === 1 ? 'item na lista' : 'itens na lista'}</span></span>
      <p class="vh-mini-lista">${p.length ? esc(p.slice(0, 6).map((i) => i.nome).join(' · ') + (p.length > 6 ? ' …' : '')) : 'Lista vazia. Toque para adicionar.'}</p></button></section>`;
}

// ---------- adicionar ----------
const naMemoria = (norm) => K.memoria.find((m) => m.nome_norm === norm);

async function enviar(texto) {
  const campo = document.getElementById('cp-in');
  const bruto = texto ?? campo?.value ?? '';
  const lidos = lerLista(bruto);
  if (!lidos.length) return;
  if (campo) { campo.value = ''; campo.focus(); }
  esconderSug();
  const novos = [], jaTinha = [];
  for (const it of lidos) {
    const norm = normalizar(it.nome);
    if (!norm) continue;
    const existe = K.itens.find((x) => !x.comprado && x.nome_norm === norm);
    if (existe) {
      jaTinha.push(existe.nome);
      if (it.quantidade && it.quantidade !== existe.quantidade) { existe.quantidade = it.quantidade; C.loja.compras.atualizar(existe.id, { quantidade: it.quantidade }).catch(() => {}); }
      continue;
    }
    if (novos.some((n) => n.nome_norm === norm)) continue;
    const mem = naMemoria(norm);
    novos.push({ nome: it.nome, nome_norm: norm, quantidade: it.quantidade, secao: mem?.secao || secaoPorDicionario(it.nome) });
  }
  // aparece na hora; o banco confirma em seguida
  const temp = novos.map((r, k) => ({ ...r, id: `tmp-${Date.now()}-${k}`, comprado: false, created_at: new Date().toISOString() }));
  K.itens.push(...temp);
  redesenhar();
  if (jaTinha.length) C.toast(`Já estava na lista: ${jaTinha.join(', ')}`);
  if (!novos.length) return;
  try {
    const salvos = await C.loja.compras.adicionar(novos);
    K.itens = K.itens.filter((x) => !temp.includes(x)).concat(salvos.filter((s) => !K.itens.some((x) => x.id === s.id)));
    for (const s of salvos) if (!naMemoria(s.nome_norm)) K.memoria.push({ nome: s.nome, nome_norm: s.nome_norm, secao: s.secao, vezes: 0 });
    redesenhar();
  } catch (e) {
    K.itens = K.itens.filter((x) => !temp.includes(x));
    if (e?.code === '23505') { C.toast('Alguém acabou de pôr isso na lista.'); carregarCompras(); }
    else { C.toast('Não consegui salvar. Verifique a internet.'); if (campo && !campo.value) campo.value = bruto; redesenhar(); }
  }
}

// ---------- sugestões (itens de sempre) ----------
function sugerir() {
  const campo = document.getElementById('cp-in'), box = document.getElementById('cp-sug');
  if (!campo || !box) return;
  const partes = campo.value.split(/[;\n]|,(?!\d)/);
  const ultimo = partes[partes.length - 1];
  const lido = lerItem(ultimo);
  const q = normalizar(lido?.nome || '');
  const naLista = new Set(pendentes().map((i) => i.nome_norm));
  let sug;
  if (!q) sug = K.memoria.filter((m) => m.vezes > 0 && !naLista.has(m.nome_norm)).slice(0, 8);
  else {
    sug = K.memoria.filter((m) => !naLista.has(m.nome_norm) && m.nome_norm !== q && (m.nome_norm.startsWith(q) || m.nome_norm.includes(` ${q}`)))
      .sort((a, b) => (b.nome_norm.startsWith(q) - a.nome_norm.startsWith(q)) || b.vezes - a.vezes).slice(0, 6);
  }
  if (!sug.length || document.activeElement !== campo) return esconderSug();
  box.innerHTML = `${q ? '' : '<small>Sempre compram</small>'}${sug.map((m) => `<button type="button" class="pilula" data-acao="cp-sug" data-nome="${esc(m.nome)}">${esc(m.nome)}</button>`).join('')}`;
  box.hidden = false;
}
function esconderSug() { const box = document.getElementById('cp-sug'); if (box) box.hidden = true; }

function usarSugestao(nome) {
  const campo = document.getElementById('cp-in');
  if (!campo) return enviar(nome);
  const partes = campo.value.split(/[;\n]|,(?!\d)/);
  const lido = lerItem(partes.pop() || '');
  partes.push(lido?.quantidade ? `${lido.quantidade} ${nome}` : nome);
  enviar(partes.join(','));
}

// ---------- editar ----------
function abrirEditar(i) {
  C.abrirFolha(`<form class="form-conf" novalidate><div class="alca"></div><h2 style="margin:0 0 10px">Item da lista</h2>
    <div class="duas"><label class="campo"><span>Item</span><input name="nome" value="${esc(i.nome)}" autocomplete="off"></label>
      <label class="campo"><span>Quantidade</span><input name="qtd" value="${esc(i.quantidade || '')}" placeholder="Ex.: 2 kg" autocomplete="off"></label></div>
    <div class="campo"><span>Seção (o app lembra para a próxima vez)</span><div class="cp-secoes">${SECOES.map(([k, e, r]) =>
      `<label><input type="radio" name="secao" value="${k}"${i.secao === k ? ' checked' : ''}><span>${e} ${r}</span></label>`).join('')}</div></div>
    <div class="acoes"><button type="button" class="pilula perigo" data-p="excluir">Tirar da lista</button><button type="submit" class="primario">Salvar</button></div></form>`, (folha) => {
    const f = folha.querySelector('form');
    f.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const nome = f.nome.value.trim();
      if (!nome) return C.toast('Escreva o item.');
      const patch = { nome, nome_norm: normalizar(nome), quantidade: f.qtd.value.trim() || null, secao: f.secao.value };
      try {
        const s = await C.loja.compras.atualizar(i.id, patch);
        Object.assign(i, s);
        const m = naMemoria(s.nome_norm); if (m) m.secao = s.secao;
        C.fecharFolha(); redesenhar();
      } catch (e) { C.toast(e?.code === '23505' ? 'Esse item já está na lista.' : 'Não consegui salvar.'); }
    });
    folha.querySelector('[data-p="excluir"]').addEventListener('click', async () => {
      try { await C.loja.compras.excluir(i.id); K.itens = K.itens.filter((x) => x.id !== i.id); C.fecharFolha(); redesenhar(); }
      catch { C.toast('Não consegui tirar da lista.'); }
    });
  });
}

// ---------- ações ----------
export function acaoCompras(acao, b) {
  switch (acao) {
    case 'cp-abrir':
      C.irPara('compras');
      if (!pendentes().length) document.getElementById('cp-in')?.focus();
      break;
    case 'cp-sug': usarSugestao(b.dataset.nome); break;
    case 'cp-marcar': {
      const i = K.itens.find((x) => x.id === b.dataset.id);
      if (!i || i.id.startsWith('tmp-')) break;
      i.comprado = !i.comprado; i.comprado_em = i.comprado ? new Date().toISOString() : null;
      if (i.comprado && !pendentes().length) { K.festaIni = Date.now(); K.festaAnimou = false; } // meta batida: comemora uma vez
      if (i.comprado && navigator.vibrate) navigator.vibrate(8);
      const li = b.closest('li');
      if (li) li.classList.toggle('feito', i.comprado);
      setTimeout(redesenhar, 220); // deixa ver o risco antes de descer para "Comprados"
      C.loja.compras.atualizar(i.id, { comprado: i.comprado })
        .catch(() => { i.comprado = !i.comprado; redesenhar(); C.toast('Não consegui marcar. Verifique a internet.'); });
      break;
    }
    case 'cp-editar': { const i = K.itens.find((x) => x.id === b.dataset.id); if (i && !i.id.startsWith('tmp-')) abrirEditar(i); break; }
    case 'cp-limpar': {
      const antes = K.itens;
      K.itens = K.itens.filter((x) => !x.comprado); redesenhar();
      C.loja.compras.limparComprados().then(() => C.toast('Comprados removidos'))
        .catch(() => { K.itens = antes; redesenhar(); C.toast('Não consegui limpar.'); });
      break;
    }
  }
}
