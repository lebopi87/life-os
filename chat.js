// Life OS — Recados: conversa entre os membros da família, em tempo real (Supabase Realtime).
// Cartão no Hoje (últimas mensagens + campo de enviar), conversa completa numa folha, bolinha de não lidas na barra.
import { cabCard, icone } from './componentes.js';

let C; // { st, loja, render, abrirFolha, fecharFolha, toast, esc, abrirItem }
const R = { carregou: false, msgs: [], lidos: {}, sair: null, timer: null, aberta: false, enviando: false };
const esc = (s) => C.esc(s);

export function initChat(ctx) {
  C = ctx;
  document.addEventListener('submit', (ev) => {
    if (ev.target.id === 'rc-form-hoje' || ev.target.id === 'rc-form') { ev.preventDefault(); enviar(ev.target); }
  });
}

// ---------- dados ----------
const eu = () => C.st.sessao?.user?.id || 'u1';
const nomeDe = (uid) => { const m = (C.st.membros || []).find((x) => x.user_id === uid); return m ? m.apelido || m.nome : 'Alguém'; };
const ultimaDoOutro = () => [...R.msgs].reverse().find((m) => m.autor !== eu());
export const naoLidas = () => R.msgs.filter((m) => m.autor !== eu() && (!R.lidos[eu()] || m.created_at > R.lidos[eu()])).length;

export async function carregarChat() {
  try {
    const [msgs, lidos] = await Promise.all([C.loja.chat.listar(), C.loja.chat.lidos().catch(() => ({}))]);
    R.msgs = msgs; R.lidos = lidos; R.carregou = true;
  } catch (e) { console.warn('Recados', e); }
  redesenhar();
}
/** liga o tempo real (uma vez por sessão) */
export function iniciarChat() {
  carregarChat();
  if (!R.sair) R.sair = C.loja.chat.assinar(() => { clearTimeout(R.timer); R.timer = setTimeout(carregarChat, 250); });
}

/** marca como lido o que já apareceu na tela (só grava se havia algo novo) */
async function marcarLido() {
  if (!naoLidas() || document.visibilityState !== 'visible') return;
  const quando = ultimaDoOutro()?.created_at || new Date().toISOString();
  R.lidos[eu()] = quando;
  atualizarPonto();
  try { await C.loja.chat.marcarLido(quando); } catch { /* tenta de novo na próxima vez */ }
}

// ---------- desenho ----------
const hora = (iso) => new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
function rotuloDia(iso) {
  const d = new Date(iso), h = new Date();
  const ymd = (x) => `${x.getFullYear()}-${x.getMonth()}-${x.getDate()}`;
  const ontem = new Date(h); ontem.setDate(h.getDate() - 1);
  if (ymd(d) === ymd(h)) return 'Hoje';
  if (ymd(d) === ymd(ontem)) return 'Ontem';
  return d.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
}
/** um balão: os meus à direita, os do outro à esquerda */
const balao = (m) => `<li class="rc-msg${m.autor === eu() ? ' meu' : ''}" data-id="${esc(m.id)}">
  <button type="button" class="rc-balao" data-acao="rc-msg" data-id="${esc(m.id)}" aria-label="${esc(nomeDe(m.autor))} às ${hora(m.created_at)}: ${esc(m.texto)}. Toque para opções">
    <span class="rc-texto">${esc(m.texto)}</span><small>${hora(m.created_at)}</small></button></li>`;

function listaCompleta() {
  if (!R.msgs.length) return '<p class="vazio rc-vazio">Nenhum recado ainda. Escreva o primeiro abaixo.</p>';
  let h = '', dia = '';
  for (const m of R.msgs) {
    const d = rotuloDia(m.created_at);
    if (d !== dia) { h += `<li class="rc-dia"><span>${esc(d)}</span></li>`; dia = d; }
    h += balao(m);
  }
  // "visto": o outro já leu a minha última mensagem?
  const minha = [...R.msgs].reverse().find((m) => m.autor === eu());
  const outro = Object.keys(R.lidos).find((u) => u !== eu());
  if (minha && outro && R.lidos[outro] >= minha.created_at) h += `<li class="rc-visto">Visto por ${esc(nomeDe(outro))}</li>`;
  return h;
}

/** cartão do Hoje: as 3 últimas mensagens e o campo de enviar */
export function cardRecados() {
  if (!R.carregou) return '';
  const n = naoLidas();
  return `<section class="v-card rc-card">${cabCard('mensagem', 'coral', 'Recados', { extra: n ? `<span class="rc-novas">${n} ${n === 1 ? 'nova' : 'novas'}</span>` : '' })}
    <button type="button" class="vh-card-botao rc-abrir" data-acao="rc-abrir" aria-label="Abrir a conversa">
      <ul class="rc-mini" id="rc-mini">${miniLista()}</ul></button>
    <form id="rc-form-hoje" class="rc-form" autocomplete="off">
      <input name="texto" maxlength="2000" enterkeyhint="send" placeholder="Escreva um recado…" aria-label="Escrever um recado" autocapitalize="sentences">
      <button type="submit" class="primario rc-enviar" aria-label="Enviar">${icone('seta')}</button></form></section>`;
}
const miniLista = () => (R.msgs.length
  ? R.msgs.slice(-3).map((m) => `<li class="${m.autor === eu() ? 'meu' : ''}"><b>${m.autor === eu() ? 'Você' : esc(nomeDe(m.autor))}</b> <span>${esc(m.texto)}</span> <small>${hora(m.created_at)}</small></li>`).join('')
  : '<li class="rc-vazio-mini">Nenhum recado ainda.</li>');

/** atualiza só o que mudou, sem apagar o que está sendo digitado */
function redesenhar() {
  atualizarPonto();
  const mini = document.getElementById('rc-mini');
  if (mini) {
    mini.innerHTML = miniLista();
    const cont = document.querySelector('.rc-card .v-cab'), n = naoLidas();
    cont?.querySelector('.rc-novas')?.remove();
    if (n && cont) cont.querySelector('h2')?.insertAdjacentHTML('afterend', `<span class="rc-novas">${n} ${n === 1 ? 'nova' : 'novas'}</span>`);
  } else if (C.st.tela === 'hoje' && R.carregou && !document.querySelector('.rc-card')) C.render();
  const lista = document.getElementById('rc-lista');
  if (lista) { const fim = lista.scrollHeight - lista.scrollTop - lista.clientHeight < 60; lista.innerHTML = listaCompleta(); if (fim) lista.scrollTop = lista.scrollHeight; }
  if (R.aberta || (C.st.tela === 'hoje' && mini)) marcarLido();
}

/** bolinha de "recado novo" no ícone Hoje da barra */
function atualizarPonto() {
  const b = document.querySelector('.abas [data-aba="hoje"]');
  if (b) b.toggleAttribute('data-novo', naoLidas() > 0 && !R.aberta);
}

// ---------- ações ----------
async function enviar(form) {
  const campo = form.texto, texto = campo.value.trim();
  if (!texto || R.enviando) return;
  R.enviando = true; campo.value = '';
  const temp = { id: `tmp-${Date.now()}`, autor: eu(), texto, created_at: new Date().toISOString() };
  R.msgs.push(temp); redesenhar();
  try {
    const m = await C.loja.chat.enviar(texto);
    R.msgs = R.msgs.filter((x) => x !== temp && x.id !== m.id).concat(m).sort((a, b) => a.created_at.localeCompare(b.created_at));
    redesenhar();
  } catch {
    R.msgs = R.msgs.filter((x) => x !== temp); redesenhar();
    if (!campo.value) campo.value = texto;
    C.toast('Não consegui enviar. Verifique a internet.');
  }
  R.enviando = false;
  campo.focus();
}

function abrirConversa() {
  R.aberta = true;
  C.abrirFolha(`<div class="rc-conversa"><div class="alca"></div><h2 class="rc-titulo">Recados</h2>
    <ol class="rc-lista" id="rc-lista" aria-live="polite">${listaCompleta()}</ol>
    <form id="rc-form" class="rc-form" autocomplete="off">
      <input name="texto" maxlength="2000" enterkeyhint="send" placeholder="Escreva um recado…" aria-label="Escrever um recado" autocapitalize="sentences">
      <button type="submit" class="primario rc-enviar" aria-label="Enviar">${icone('seta')}</button></form></div>`, (folha) => {
    const lista = folha.querySelector('#rc-lista');
    // a folha fica fora do app: o toque no balão é tratado aqui
    lista.addEventListener('click', (ev) => { const b = ev.target.closest('[data-acao="rc-msg"]'); if (b) opcoesMsg(b.dataset.id); });
    requestAnimationFrame(() => { lista.scrollTop = lista.scrollHeight; });
    marcarLido(); atualizarPonto();
    // o fechamento da folha (véu ou Esc) volta a considerar a bolinha
    const veu = folha.closest('.veu');
    new MutationObserver((_, obs) => { if (!veu.isConnected) { R.aberta = false; atualizarPonto(); obs.disconnect(); } }).observe(document.body, { childList: true });
  });
}

/** opções de uma mensagem: virar tarefa (abre o "novo item" já preenchido) e apagar (só as minhas) */
function opcoesMsg(id) {
  const m = R.msgs.find((x) => x.id === id); if (!m || m.id.startsWith('tmp-')) return;
  const minha = m.autor === eu();
  C.fecharFolha(true); R.aberta = false;
  C.abrirFolha(`<div class="alca"></div><p class="rc-citacao">“${esc(m.texto)}”</p>
    <button type="button" class="linha-menu" data-o="tarefa">${icone('lista')} Virar item da agenda</button>
    <button type="button" class="linha-menu" data-o="copiar">Copiar o texto</button>
    ${minha ? '<button type="button" class="linha-menu perigo" data-o="apagar">Apagar recado</button>' : ''}`, (folha) => {
    folha.addEventListener('click', async (ev) => {
      const b = ev.target.closest('[data-o]'); if (!b) return;
      if (b.dataset.o === 'tarefa') { C.fecharFolha(true); C.abrirItem({ texto: m.texto }); }
      if (b.dataset.o === 'copiar') { try { await navigator.clipboard.writeText(m.texto); C.toast('Texto copiado'); } catch { C.toast('Não consegui copiar.'); } abrirConversa(); }
      if (b.dataset.o === 'apagar') {
        if (!confirm('Apagar este recado para os dois?')) return;
        try { await C.loja.chat.excluir(m.id); R.msgs = R.msgs.filter((x) => x.id !== m.id); C.toast('Recado apagado'); abrirConversa(); redesenhar(); }
        catch { C.toast('Não consegui apagar.'); }
      }
    });
  });
}

/** a tela Hoje acabou de aparecer: o que está no cartão conta como lido */
export function vistoNoHoje() { if (document.getElementById('rc-mini')) marcarLido(); atualizarPonto(); }

export function acaoChat(acao, b) {
  if (acao === 'rc-abrir') abrirConversa();
  if (acao === 'rc-msg') opcoesMsg(b.dataset.id);
}
