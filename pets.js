// Life OS — Pets da família: ficha, cuidados com lembrete, veterinário, peso e contatos.
// Cuidados, consultas futuras e retornos viram itens da agenda pelos gatilhos do banco (fonte única: o registro do pet).
import { ymd, deYmd, diffDias } from './nucleo.js';
import { prepararArquivo } from './saude.js';
import { visualNovo, sparkline, icone, LISTRAS_TOPO, temaSol, festaSol } from './componentes.js';

let C; // { st, loja, render, abrirFolha, fecharFolha, toast, esc, irPara, agendaMudou }
export function initPets(ctx) {
  C = ctx;
  document.addEventListener('change', aoMudar);
}

const T = { carregou: false, erro: null, pets: [], contatos: [], petId: null, sub: 'resumo', cuidados: [], consultas: [], pesos: [], carregando: false, fotos: new Map() };
const esc = (s) => C.esc(s);
const hoje = () => ymd(new Date());
const dataBR = (iso) => { if (!iso) return ''; const [y, m, d] = iso.slice(0, 10).split('-'); return `${d}/${m}/${y}`; };
const curta = (iso) => dataBR(iso).slice(0, 5);
const num = (v) => Number(v).toLocaleString('pt-BR', { maximumFractionDigits: 2 });
const lerNum = (s) => { const n = Number(String(s || '').trim().replace(/\s/g, '').replace(',', '.')); return Number.isFinite(n) && String(s).trim() ? n : null; };
const SUBS = [['resumo', 'Resumo'], ['cuidados', 'Cuidados'], ['vet', 'Veterinário'], ['peso', 'Peso'], ['ficha', 'Ficha'], ['contatos', 'Contatos']];
const TIPOS = [['vacina', '💉', 'Vacina'], ['vermifugo', '🪱', 'Vermífugo'], ['antipulgas', '🛡️', 'Antipulgas'], ['outro', '🩹', 'Outro']];
const ICONE = { vacina: icone('seringa'), vermifugo: icone('capsula'), antipulgas: icone('escudo'), outro: icone('curativo') };
const TIPOS_CONTATO = [['veterinario', 'Veterinário'], ['clinica_24h', 'Clínica 24h'], ['pet_shop', 'Pet shop'], ['banho_tosa', 'Banho e tosa'], ['outro', 'Outro']];
const ROT_CONTATO = Object.fromEntries(TIPOS_CONTATO);
const VALIDADES = [[30, 'dias', '30 dias'], [90, 'dias', '90 dias'], [3, 'meses', '3 meses'], [6, 'meses', '6 meses'], [12, 'meses', '1 ano']];
const pet = () => T.pets.find((p) => p.id === T.petId) || null;
const familiaId = () => C.st.membros[0]?.familia_id;

// ---------- dados ----------
export async function carregarPets() {
  T.carregando = true; if (C.st.tela === 'pets') C.render();
  try {
    const r = await C.loja.pets.listar();
    T.pets = r.pets; T.contatos = r.contatos;
    if (!T.pets.some((p) => p.id === T.petId)) {
      let guardado = null; try { guardado = localStorage.getItem('lifeos:pet'); } catch { /* ok */ }
      T.petId = (T.pets.find((p) => p.id === guardado) || T.pets[0])?.id || null;
    }
    if (T.petId) Object.assign(T, await C.loja.pets.dados(T.petId));
    else Object.assign(T, { cuidados: [], consultas: [], pesos: [] });
    T.carregou = true; T.erro = null;
  } catch (e) {
    console.warn('Pets', e);
    T.erro = 'Não consegui carregar os pets. Verifique a internet.';
  }
  T.carregando = false;
  if (C.st.tela === 'pets') C.render();
  carregarFotos();
}
/** links temporários das fotos dos pets (bucket privado) */
async function carregarFotos() {
  let mudou = false;
  for (const p of T.pets) {
    if (!p.foto || T.fotos.has(p.foto)) continue;
    try { const u = await C.loja.pets.link(p.foto); if (u) { T.fotos.set(p.foto, u); mudou = true; } } catch { /* sem foto */ }
  }
  if (mudou && C.st.tela === 'pets') C.render();
}
async function depois({ agenda = false } = {}) { await carregarPets(); if (agenda) C.agendaMudou(); }

// ---------- regras ----------
/** última aplicação de cada produto, com a situação */
function situacoes() {
  const vistos = new Map();
  for (const c of T.cuidados) { const k = `${c.tipo}|${c.nome.trim().toLowerCase()}`; if (!vistos.has(k)) vistos.set(k, c); }
  return [...vistos.values()].map((c) => {
    const n = c.proximo ? diffDias(new Date(), deYmd(c.proximo)) : null;
    const st = n == null ? 'sem' : n < 0 ? 'atrasado' : n <= 7 ? 'vence' : 'emdia';
    return { c, n, st };
  }).sort((a, b) => ({ atrasado: 0, vence: 1, emdia: 2, sem: 3 }[a.st] - { atrasado: 0, vence: 1, emdia: 2, sem: 3 }[b.st]) || String(a.c.proximo).localeCompare(String(b.c.proximo)));
}
const selo = ({ st, n }) => ({
  atrasado: `<span class="pt-selo atrasado">atrasado${n != null ? ` ${-n} d` : ''}</span>`,
  vence: `<span class="pt-selo vence">${n === 0 ? 'vence hoje' : `vence em ${n} d`}</span>`,
  emdia: '<span class="pt-selo emdia">em dia</span>', sem: '',
}[st]);
function idade(nasc) {
  if (!nasc) return '';
  const a = deYmd(nasc), h = new Date();
  let m = (h.getFullYear() - a.getFullYear()) * 12 + h.getMonth() - a.getMonth() - (h.getDate() < a.getDate() ? 1 : 0);
  if (m < 0) return '';
  const anos = Math.floor(m / 12); m %= 12;
  return [anos ? `${anos} ${anos === 1 ? 'ano' : 'anos'}` : '', m ? `${m} ${m === 1 ? 'mês' : 'meses'}` : ''].filter(Boolean).join(' e ') || 'recém-nascido';
}
const foneDigitos = (t) => String(t || '').replace(/\D/g, '');
const linkWhats = (t) => { let d = foneDigitos(t); if (d.length <= 11) d = `55${d}`; return `https://wa.me/${d}`; };
const linkMapa = (e) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(e)}`;

// ---------- telas ----------
export function telaPets() {
  const p = pet();
  let h = `${LISTRAS_TOPO}<header class="topo"><div><p class="sobre">Da família</p><h1>Pets</h1></div>
    ${T.carregando ? '<span class="icone girando" aria-label="Carregando">↻</span>' : T.carregou ? '<button class="icone pj-mais" type="button" data-acao="pt-novo-pet" aria-label="Cadastrar pet">+</button>' : ''}</header>`;
  if (T.erro && !T.carregou) return `${h}<p class="ferro">${esc(T.erro)}</p>`;
  if (!T.carregou) return `${h}<p class="vazio">Carregando…</p>`;
  if (!T.pets.length) {
    return `${h}<section class="fbox pt-vazio"><p style="font-size:40px;margin:0">🐾</p><p>Nenhum pet cadastrado ainda.</p>
      <button type="button" class="primario" data-acao="pt-novo-pet">Cadastrar pet</button></section>
      ${T.contatos.length ? telaContatos() : ''}`;
  }
  if (T.pets.length > 1) {
    h += `<div class="seg fseg sd-pessoas" role="tablist">${T.pets.map((x) =>
      `<button type="button" role="tab" data-acao="pt-pet" data-id="${esc(x.id)}" aria-selected="${x.id === T.petId}">${esc(x.nome)}</button>`).join('')}</div>`;
  }
  h += `<div class="seg fseg sd-subs" role="tablist">${SUBS.map(([k, r]) =>
    `<button type="button" role="tab" data-acao="pt-sub" data-sub="${k}" aria-selected="${T.sub === k}">${r}</button>`).join('')}</div>`;
  const corpo = { resumo: telaResumo, cuidados: telaCuidados, vet: telaVet, peso: telaPeso, ficha: telaFicha, contatos: telaContatos }[T.sub] || telaResumo;
  // celebração: um cuidado que estava atrasado ou vencendo voltou a ficar em dia
  let festa = '';
  if (T.festa && T.festa.pet === T.petId && Date.now() - T.festa.ini < 6000 && temaSol()) { festa = festaSol(T.festa.texto, !T.festa.animou); T.festa.animou = true; }
  return h + festa + (p ? corpo() : '');
}

function avatar(p, grande) {
  const u = p.foto && T.fotos.get(p.foto);
  return `<span class="pt-avatar${grande ? ' grande' : ''}">${u ? `<img src="${esc(u)}" alt="">` : (/gat/i.test(p.especie || '') ? '🐱' : '🐶')}</span>`;
}

function telaResumo() {
  const p = pet(), sit = situacoes(), ult = T.pesos[T.pesos.length - 1];
  const futuras = T.consultas.filter((c) => c.data >= hoje()).sort((a, b) => a.data.localeCompare(b.data));
  const retornos = T.consultas.filter((c) => c.retorno_data && c.retorno_data >= hoje());
  let h = `<section class="fbox pt-cab">${avatar(p, true)}<div><h2 class="pj-titulo">${esc(p.nome)}</h2>
    <p class="fsub" style="margin:0">${esc([p.especie, p.raca, idade(p.nascimento)].filter(Boolean).join(' · ') || 'Complete a ficha')}</p>
    ${p.alergias ? `<p class="pt-alergia">⚠ Alergia: ${esc(p.alergias)}</p>` : ''}</div></section>`;
  h += `<div class="pt-rapidos"><button type="button" class="pilula sd-btn" data-acao="pt-aplicar">${icone('seringa')} Aplicação</button>
    <button type="button" class="pilula sd-btn" data-acao="pt-peso">${icone('balanca')} Peso</button><button type="button" class="pilula sd-btn" data-acao="pt-consulta">${icone('estetoscopio')} Consulta</button></div>`;
  h += `<section class="fbox"><div class="sd-cab"><h2>Cuidados</h2><button type="button" class="pilula" data-acao="pt-sub" data-sub="cuidados">Ver tudo</button></div>
    ${sit.length ? `<ul class="pt-lista">${sit.slice(0, 5).map(linhaCuidado).join('')}</ul>` : '<p class="vazio">Nenhuma vacina, vermífugo ou antipulgas registrado.</p>'}</section>`;
  if (futuras.length || retornos.length) {
    h += `<section class="fbox"><h2>Veterinário</h2><ul class="pt-lista">
      ${futuras.map((c) => `<li><button type="button" class="pt-linha" data-acao="pt-ver-consulta" data-id="${esc(c.id)}"><span>${icone('estetoscopio')} <b>${dataBR(c.data)}${c.hora ? ` · ${c.hora.slice(0, 5)}` : ''}</b> ${esc(c.motivo || 'Consulta')}</span></button></li>`).join('')}
      ${retornos.map((c) => `<li><button type="button" class="pt-linha" data-acao="pt-ver-consulta" data-id="${esc(c.id)}"><span>${icone('repetir')} <b>Retorno ${dataBR(c.retorno_data)}</b> ${esc(c.motivo || '')}</span></button></li>`).join('')}</ul></section>`;
  }
  h += `<section class="fbox"><div class="sd-cab"><h2>Peso</h2><button type="button" class="pilula" data-acao="pt-peso">+ Peso</button></div>
    ${ult ? `<div class="v-valor-spark"><p class="sd-peso"><b>${num(ult.peso_kg)} kg</b> <span class="fmuted">em ${dataBR(ult.data)}</span></p>${visualNovo() ? sparkline(T.pesos.map((x) => x.peso_kg), { w: 96, h: 34 }) : ''}</div>` : '<p class="vazio">Nenhum peso registrado.</p>'}</section>`;
  return h;
}

const linhaCuidado = (s) => `<li><button type="button" class="pt-linha" data-acao="pt-hist" data-id="${esc(s.c.id)}">
  <span class="pt-ic" aria-hidden="true">${ICONE[s.c.tipo]}</span>
  <span class="pt-txt"><b>${esc(s.c.nome)} ${selo(s)}</b><small>${s.c.proximo ? `próxima ${dataBR(s.c.proximo)}` : `aplicada ${dataBR(s.c.data_aplicada)}`}</small></span></button>
  ${s.c.validade_qtd ? `<button type="button" class="pilula pt-denovo" data-acao="pt-denovo" data-id="${esc(s.c.id)}" aria-label="Registrar ${esc(s.c.nome)} aplicada hoje">✓ Aplicar hoje</button>` : ''}</li>`;

function telaCuidados() {
  const sit = situacoes();
  let h = `<button type="button" class="primario pj-guardei" data-acao="pt-aplicar" style="margin-top:14px">${icone('seringa')} Registrar aplicação</button>`;
  if (!sit.length) return `${h}<p class="vazio" style="margin-top:14px">Registre a última vacina, vermífugo ou antipulgas: o app avisa na agenda quando vencer.</p>`;
  for (const [k, e, r] of TIPOS) {
    const l = sit.filter((s) => s.c.tipo === k);
    if (l.length) h += `<section class="fbox"><h2>${ICONE[k]} ${r}</h2><ul class="pt-lista">${l.map(linhaCuidado).join('')}</ul></section>`;
  }
  return `${h}<p class="fsub">Toque num item para ver o histórico. "Aplicar hoje" registra a mesma aplicação com a data de hoje e agenda a próxima.</p>`;
}

function telaVet() {
  const fut = T.consultas.filter((c) => c.data > hoje()).sort((a, b) => a.data.localeCompare(b.data));
  const pas = T.consultas.filter((c) => c.data <= hoje());
  const linha = (c) => `<li><button type="button" class="pt-linha" data-acao="pt-ver-consulta" data-id="${esc(c.id)}">
    <span class="pt-txt"><b>${dataBR(c.data)}${c.hora ? ` · ${c.hora.slice(0, 5)}` : ''} · ${esc(c.motivo || 'Consulta')}</b>
    <small>${esc([c.veterinario, c.retorno_data ? `retorno ${dataBR(c.retorno_data)}` : '', (c.anexos || []).length ? `📎 ${(c.anexos || []).length}` : ''].filter(Boolean).join(' · '))}</small></span></button></li>`;
  let h = `<button type="button" class="primario pj-guardei" data-acao="pt-consulta" style="margin-top:14px">${icone('estetoscopio')} Registrar ou marcar consulta</button>`;
  if (fut.length) h += `<section class="fbox"><h2>Próximas</h2><ul class="pt-lista">${fut.map(linha).join('')}</ul></section>`;
  h += `<section class="fbox"><h2>Histórico</h2>${pas.length ? `<ul class="pt-lista v-lt">${pas.map(linha).join('')}</ul>` : '<p class="vazio">Nenhuma consulta registrada.</p>'}</section>`;
  return h;
}

function grafico(pts) {
  const W = 320, H = 170, ml = 36, mr = 12, mt = 12, mb = 24;
  const t = pts.map((p) => deYmd(p.data).getTime()), v = pts.map((p) => Number(p.peso_kg));
  let lo = Math.min(...v), hi = Math.max(...v); if (lo === hi) { lo -= 1; hi += 1; }
  const f = (hi - lo) * 0.15; lo -= f; hi += f;
  const t0 = Math.min(...t), t1 = Math.max(...t);
  const X = (x) => (t1 === t0 ? (ml + W - mr) / 2 : ml + ((x - t0) / (t1 - t0)) * (W - ml - mr));
  const Y = (y) => mt + (1 - (y - lo) / (hi - lo)) * (H - mt - mb);
  const ticks = [lo + (hi - lo) * 0.15, (lo + hi) / 2, hi - (hi - lo) * 0.15];
  return `<svg class="sd-grafico" viewBox="0 0 ${W} ${H}" role="img" aria-label="Evolução do peso">
    ${ticks.map((y) => `<line x1="${ml}" x2="${W - mr}" y1="${Y(y).toFixed(1)}" y2="${Y(y).toFixed(1)}" class="sd-g-grade"/><text x="${ml - 6}" y="${(Y(y) + 4).toFixed(1)}" text-anchor="end" class="sd-g-txt">${num(+y.toFixed(1))}</text>`).join('')}
    <path d="${pts.map((p, i) => `${i ? 'L' : 'M'}${X(t[i]).toFixed(1)},${Y(v[i]).toFixed(1)}`).join(' ')}" class="sd-g-linha"/>
    ${pts.map((p, i) => `<circle cx="${X(t[i]).toFixed(1)}" cy="${Y(v[i]).toFixed(1)}" r="4" class="sd-g-ponto"><title>${dataBR(p.data)}: ${num(p.peso_kg)} kg</title></circle>`).join('')}
    <text x="${ml}" y="${H - 6}" class="sd-g-txt">${curta(pts[0].data)}</text><text x="${W - mr}" y="${H - 6}" text-anchor="end" class="sd-g-txt">${curta(pts[pts.length - 1].data)}</text></svg>`;
}

function telaPeso() {
  const ult = T.pesos[T.pesos.length - 1];
  let h = `<section class="fbox"><div class="sd-cab"><h2>Peso</h2><button type="button" class="primario" data-acao="pt-peso">+ Peso</button></div>
    ${ult ? `<div class="v-valor-spark"><p class="sd-peso"><b>${num(ult.peso_kg)} kg</b> <span class="fmuted">em ${dataBR(ult.data)}</span></p>${visualNovo() ? sparkline(T.pesos.map((x) => x.peso_kg), { w: 110, h: 38 }) : ''}</div>` : '<p class="vazio">Nenhum peso registrado.</p>'}
    ${T.pesos.length > 1 ? grafico(T.pesos) : ''}</section>`;
  if (T.pesos.length) {
    h += `<section class="fbox"><h2>Registros</h2><ul class="sd-pesos">${T.pesos.slice().reverse().map((x) => `<li class="sd-res"><span><b>${num(x.peso_kg)} kg</b> <small class="fmuted">${dataBR(x.data)}</small></span>
      <button type="button" class="icone" data-acao="pt-peso-rm" data-id="${esc(x.id)}" aria-label="Apagar">×</button></li>`).join('')}</ul></section>`;
  }
  return h;
}

function telaFicha() {
  const p = pet();
  const campo = (k, r, ph = '', tipo = 'text') => `<label class="campo"><span>${r}</span><input type="${tipo}" data-pt-campo="${k}" value="${esc(p[k] || '')}" placeholder="${ph}" autocomplete="off"></label>`;
  const area = (k, r, ph = '') => `<label class="campo"><span>${r}</span><textarea data-pt-campo="${k}" rows="2" placeholder="${ph}">${esc(p[k] || '')}</textarea></label>`;
  return `<section class="fbox"><div class="pt-foto-linha">${avatar(p, true)}
      <label class="pilula sd-btn" style="cursor:pointer">${icone('camera')} ${p.foto ? 'Trocar foto' : 'Pôr foto'}<input type="file" accept="image/*" id="pt-foto" hidden></label></div>
    ${campo('nome', 'Nome')}
    <div class="duas">${campo('especie', 'Espécie', 'Cachorro, gato…')}${campo('raca', 'Raça')}</div>
    ${campo('nascimento', 'Nascimento', '', 'date')}
    ${area('alergias', 'Alergias', 'Ex.: frango, dipirona')}
    ${area('racao', 'Ração', 'Marca e quantidade por dia')}
    ${area('observacoes', 'Observações')}
    <p class="fsub" style="margin:0">Salva sozinho ao sair de cada campo.</p></section>
    <button type="button" class="pilula perigo" data-acao="pt-excluir-pet" style="margin-top:14px">Excluir ${esc(p.nome)}</button>`;
}

function telaContatos() {
  let h = `<section class="fbox"><div class="sd-cab"><h2>Contatos</h2><button type="button" class="pilula" data-acao="pt-contato">+ Contato</button></div>`;
  if (!T.contatos.length) return `${h}<p class="vazio">Veterinário, clínica 24h, pet shop, banho e tosa…</p></section>`;
  const ordem = Object.keys(ROT_CONTATO);
  h += `<ul class="pt-contatos">${[...T.contatos].sort((a, b) => ordem.indexOf(a.tipo) - ordem.indexOf(b.tipo) || a.nome.localeCompare(b.nome, 'pt-BR')).map((c) => `<li>
    <button type="button" class="pt-linha" data-acao="pt-contato" data-id="${esc(c.id)}"><span class="pt-txt"><b>${esc(c.nome)}</b><small>${esc([ROT_CONTATO[c.tipo], c.telefone].filter(Boolean).join(' · '))}</small></span></button>
    <div class="pt-botoes">
      ${c.telefone ? `<a class="pilula" href="tel:${esc(foneDigitos(c.telefone))}">${icone('telefone')} Ligar</a>` : ''}
      ${c.telefone && c.whatsapp ? `<a class="pilula" href="${esc(linkWhats(c.telefone))}" target="_blank" rel="noopener">${icone('mensagem')} WhatsApp</a>` : ''}
      ${c.endereco ? `<a class="pilula" href="${esc(linkMapa(c.endereco))}" target="_blank" rel="noopener">${icone('local')} Mapa</a>` : ''}</div></li>`).join('')}</ul></section>`;
  return h;
}

// ---------- folhas ----------
const segRadio = (nome, opcoes, atual) => `<div class="seg">${opcoes.map(([v, r]) =>
  `<label><input type="radio" name="${nome}" value="${esc(v)}"${String(atual) === String(v) ? ' checked' : ''}><span>${esc(r)}</span></label>`).join('')}</div>`;
const campoArquivos = (id) => `<label class="pilula sd-btn" style="cursor:pointer;margin-top:4px">${icone('clipe')} Anexar foto ou PDF<input type="file" id="${id}" accept="image/*,application/pdf" multiple hidden></label><p class="fsub pt-arqs" data-para="${id}"></p>`;
/** arquivos escolhidos no formulário; prontos() espera terminar de preparar (salvar antes disso não pode perder anexo) */
function lerArquivos(folha, id) {
  const sel = [];
  let fila = Promise.resolve();
  const inp = folha.querySelector(`#${id}`), info = folha.querySelector(`[data-para="${id}"]`);
  inp.addEventListener('change', () => {
    const files = [...inp.files];
    inp.value = '';
    info.textContent = 'Preparando arquivo…';
    fila = fila.then(async () => {
      for (const f of files) { try { sel.push(await prepararArquivo(f)); } catch (e) { C.toast(e.message); } }
      info.textContent = sel.length ? `${sel.length} arquivo(s) para enviar` : '';
    });
  });
  return { lista: sel, prontos: () => fila.then(() => sel) };
}

function abrirPet() {
  C.abrirFolha(`<form class="form-conf" novalidate><div class="alca"></div><h2 style="margin:0 0 10px">Novo pet</h2>
    <label class="campo"><span>Nome</span><input name="nome" autocomplete="off" placeholder="Ex.: Thor"></label>
    <div class="campo"><span>Espécie</span>${segRadio('especie', [['Cachorro', '🐶 Cachorro'], ['Gato', '🐱 Gato'], ['', 'Outro']], 'Cachorro')}</div>
    <div class="acoes"><span></span><button type="submit" class="primario">Cadastrar</button></div>
    <p class="fsub">Raça, nascimento, alergias e ração ficam na Ficha.</p></form>`, (folha) => {
    const f = folha.querySelector('form'); f.nome.focus();
    f.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      if (!f.nome.value.trim()) return C.toast('Escreva o nome.');
      try {
        const p = await C.loja.pets.salvarPet({ nome: f.nome.value.trim(), especie: f.especie.value || null });
        T.petId = p.id; T.sub = 'resumo'; guardarPet(); C.fecharFolha(); C.toast(`${p.nome} cadastrado 🐾`); depois();
      } catch { C.toast('Não consegui cadastrar.'); }
    });
  });
}

function abrirAplicacao(base) {
  const nomes = [...new Set(T.cuidados.map((c) => c.nome))];
  const b = base || { tipo: 'vacina', validade_qtd: 12, validade_unidade: 'meses' };
  C.abrirFolha(`<form class="form-conf" novalidate><div class="alca"></div><h2 style="margin:0 0 10px">${ICONE[b.tipo] || ICONE.vacina} Aplicação · ${esc(pet().nome)}</h2>
    <div class="campo"><span>Tipo</span>${segRadio('tipo', TIPOS.map(([k, , r]) => [k, r]), b.tipo)}</div>
    <div class="duas"><label class="campo"><span>Nome / produto</span><input name="nome" list="pt-nomes" value="${esc(b.nome || '')}" placeholder="Ex.: V10, Bravecto" autocomplete="off"></label>
      <label class="campo"><span>Aplicada em</span><input type="date" name="data" value="${hoje()}"></label></div>
    <datalist id="pt-nomes">${nomes.map((n) => `<option value="${esc(n)}">`).join('')}</datalist>
    <div class="campo"><span>Vale por</span><div class="pj-rapidos">${VALIDADES.map(([q, u, r]) =>
      `<label class="pt-chip"><input type="radio" name="val" value="${q}|${u}"${b.validade_qtd === q && b.validade_unidade === u ? ' checked' : ''}><span>${r}</span></label>`).join('')}
      <label class="pt-chip"><input type="radio" name="val" value=""${!b.validade_qtd ? ' checked' : ''}><span>Sem repetição</span></label></div>
      <div class="duas"><input name="qtd" inputmode="numeric" placeholder="Outro: nº" aria-label="Validade (número)"><select name="un" aria-label="Unidade"><option value="meses">meses</option><option value="dias">dias</option></select></div></div>
    <details class="pj-mais-campos"><summary>Observações e comprovante</summary>
      <label class="campo"><span>Observações</span><input name="obs" autocomplete="off" placeholder="Ex.: lote, clínica"></label>${campoArquivos('pt-comp')}</details>
    <div class="acoes"><span></span><button type="submit" class="primario">Salvar</button></div></form>`, (folha) => {
    const f = folha.querySelector('form');
    if (!b.nome) f.nome.focus();
    const arqs = lerArquivos(folha, 'pt-comp');
    f.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const nome = f.nome.value.trim();
      if (!nome) return C.toast('Escreva o nome da vacina ou do produto.');
      let qtd = null, un = null;
      if (f.qtd.value.trim()) { qtd = parseInt(f.qtd.value, 10); un = f.un.value; if (!(qtd > 0)) return C.toast('Validade inválida.'); }
      else if (f.val.value) [qtd, un] = [Number(f.val.value.split('|')[0]), f.val.value.split('|')[1]];
      const btn = f.querySelector('[type="submit"]'); btn.disabled = true;
      try {
        const lista = await arqs.prontos();
        const comprovante = lista.length ? await C.loja.pets.enviar(familiaId(), T.petId, 'cuidados', lista) : [];
        if (estavaPendente(f.tipo.value, nome)) comemorar(nome);
        const c = await C.loja.pets.salvarCuidado({ pet_id: T.petId, tipo: f.tipo.value, nome, data_aplicada: f.data.value || hoje(),
          validade_qtd: qtd, validade_unidade: qtd ? un : null, observacoes: f.obs.value.trim() || null, comprovante });
        C.fecharFolha();
        C.toast(c.proximo ? `Salvo. Próxima: ${dataBR(c.proximo)} (na agenda)` : 'Aplicação salva');
        depois({ agenda: true });
      } catch { btn.disabled = false; C.toast('Não consegui salvar.'); }
    });
  });
}

/** o produto estava atrasado ou vencendo? (para comemorar quando voltar a ficar em dia) */
function estavaPendente(tipo, nome) {
  const s = situacoes().find((x) => x.c.tipo === tipo && x.c.nome.trim().toLowerCase() === String(nome).trim().toLowerCase());
  return !!s && (s.st === 'atrasado' || s.st === 'vence');
}
const comemorar = (produto) => { T.festa = { pet: T.petId, texto: `${esc(produto)} em dia!`, ini: Date.now() }; };

async function aplicarHoje(c) {
  const pendia = estavaPendente(c.tipo, c.nome);
  try {
    if (pendia) comemorar(c.nome);
    const n = await C.loja.pets.salvarCuidado({ pet_id: c.pet_id, tipo: c.tipo, nome: c.nome, data_aplicada: hoje(), validade_qtd: c.validade_qtd, validade_unidade: c.validade_unidade });
    C.toast(`${c.nome} aplicada hoje. Próxima: ${dataBR(n.proximo)}`);
    depois({ agenda: true });
  } catch { C.toast('Não consegui salvar.'); }
}

function abrirHistorico(c0) {
  const hist = T.cuidados.filter((c) => c.tipo === c0.tipo && c.nome.trim().toLowerCase() === c0.nome.trim().toLowerCase());
  C.abrirFolha(`<div class="alca"></div><h2 style="margin:0 0 6px">${ICONE[c0.tipo]} ${esc(c0.nome)}</h2>
    <ul class="pt-lista v-lt">${hist.map((c) => `<li><div class="pt-linha"><span class="pt-txt"><b>${dataBR(c.data_aplicada)}</b>
      <small>${esc([c.proximo ? `próxima ${dataBR(c.proximo)}` : 'sem repetição', c.observacoes].filter(Boolean).join(' · '))}</small></span>
      ${(c.comprovante || []).map((a, i) => `<button type="button" class="pilula" data-p="abrir" data-id="${esc(c.id)}" data-i="${i}" aria-label="Abrir comprovante">${icone('clipe')}</button>`).join('')}
      <button type="button" class="icone" data-p="rm" data-id="${esc(c.id)}" aria-label="Apagar aplicação">×</button></div></li>`).join('')}</ul>
    <div class="acoes"><span></span><button type="button" class="primario" data-p="nova">Nova aplicação</button></div>`, (folha) => {
    folha.addEventListener('click', async (ev) => {
      const b = ev.target.closest('[data-p]'); if (!b) return;
      const c = hist.find((x) => x.id === b.dataset.id);
      if (b.dataset.p === 'nova') return abrirAplicacao({ ...c0 });
      if (b.dataset.p === 'abrir') return abrirArquivo(c.comprovante[+b.dataset.i]);
      if (b.dataset.p === 'rm') {
        if (!confirm(`Apagar a aplicação de ${dataBR(c.data_aplicada)}?`)) return;
        try { await C.loja.pets.excluirCuidado(c); C.fecharFolha(); C.toast('Aplicação apagada'); depois({ agenda: true }); }
        catch { C.toast('Não consegui apagar.'); }
      }
    });
  });
}

async function abrirArquivo(a) {
  const janela = window.open('', '_blank');
  try {
    const url = await C.loja.pets.link(a.caminho);
    if (!url) { janela?.close(); return C.toast('Arquivo indisponível na demonstração.'); }
    if (janela) janela.location = url; else location.href = url;
  } catch { janela?.close(); C.toast('Não consegui abrir o arquivo.'); }
}

function abrirConsulta(c) {
  const nova = !c;
  c = c || { data: hoje() };
  const vets = [...new Set([...T.contatos.filter((x) => ['veterinario', 'clinica_24h'].includes(x.tipo)).map((x) => x.nome), ...T.consultas.map((x) => x.veterinario).filter(Boolean)])];
  C.abrirFolha(`<form class="form-conf" novalidate><div class="alca"></div><h2 style="margin:0 0 10px">${icone('estetoscopio')} ${nova ? 'Consulta' : 'Consulta de ' + dataBR(c.data)} · ${esc(pet().nome)}</h2>
    <div class="duas"><label class="campo"><span>Data</span><input type="date" name="data" value="${esc(c.data)}"></label>
      <label class="campo"><span>Hora (se for marcar)</span><input type="time" name="hora" value="${esc(c.hora ? c.hora.slice(0, 5) : '')}"></label></div>
    <div class="duas"><label class="campo"><span>Veterinário / clínica</span><input name="vet" list="pt-vets" value="${esc(c.veterinario || '')}" autocomplete="off"></label>
      <label class="campo"><span>Motivo</span><input name="motivo" value="${esc(c.motivo || '')}" autocomplete="off" placeholder="Ex.: check-up"></label></div>
    <datalist id="pt-vets">${vets.map((n) => `<option value="${esc(n)}">`).join('')}</datalist>
    <label class="campo"><span>Orientações</span><textarea name="ori" rows="3">${esc(c.orientacoes || '')}</textarea></label>
    <label class="campo"><span>Retorno (vai para a agenda)</span><input type="date" name="retorno" value="${esc(c.retorno_data || '')}"></label>
    <div class="campo"><span>Receitas e exames</span>
      ${(c.anexos || []).map((a, i) => `<button type="button" class="pilula" data-p="abrir" data-i="${i}">${icone('clipe')} ${esc(a.nome || `Arquivo ${i + 1}`)}</button>`).join(' ')}
      ${campoArquivos('pt-anexos')}</div>
    <div class="acoes">${nova ? '<span></span>' : '<button type="button" class="pilula perigo" data-p="excluir">Excluir</button>'}<button type="submit" class="primario">Salvar</button></div></form>`, (folha) => {
    const f = folha.querySelector('form');
    const arqs = lerArquivos(folha, 'pt-anexos');
    folha.addEventListener('click', async (ev) => {
      const b = ev.target.closest('[data-p]'); if (!b) return;
      if (b.dataset.p === 'abrir') return abrirArquivo(c.anexos[+b.dataset.i]);
      if (b.dataset.p === 'excluir') {
        if (!confirm('Excluir esta consulta e os arquivos dela?')) return;
        try { await C.loja.pets.excluirConsulta(c); C.fecharFolha(); C.toast('Consulta excluída'); depois({ agenda: true }); }
        catch { C.toast('Não consegui excluir.'); }
      }
    });
    f.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      if (!f.data.value) return C.toast('Escolha a data.');
      if (f.retorno.value && f.retorno.value < f.data.value) return C.toast('O retorno é antes da consulta.');
      const btn = f.querySelector('[type="submit"]'); btn.disabled = true;
      try {
        const lista = await arqs.prontos();
        const novos = lista.length ? await C.loja.pets.enviar(familiaId(), T.petId, 'consultas', lista) : [];
        const row = { pet_id: T.petId, data: f.data.value, hora: f.hora.value || null, veterinario: f.vet.value.trim() || null, motivo: f.motivo.value.trim() || null,
          orientacoes: f.ori.value.trim() || null, retorno_data: f.retorno.value || null, anexos: [...(c.anexos || []), ...novos] };
        if (!nova) row.id = c.id;
        await C.loja.pets.salvarConsulta(row);
        C.fecharFolha(); C.toast(f.data.value > hoje() || f.retorno.value ? 'Salvo e na agenda' : 'Consulta salva');
        depois({ agenda: true });
      } catch { btn.disabled = false; C.toast('Não consegui salvar.'); }
    });
  });
}

function abrirPeso() {
  C.abrirFolha(`<form class="form-conf" novalidate><div class="alca"></div><h2 style="margin:0 0 10px">${icone('balanca')} Peso · ${esc(pet().nome)}</h2>
    <div class="duas"><label class="campo"><span>Peso (kg)</span><input name="peso" inputmode="decimal" placeholder="Ex.: 31,8" autocomplete="off"></label>
      <label class="campo"><span>Data</span><input type="date" name="data" value="${hoje()}"></label></div>
    <div class="acoes"><span></span><button type="submit" class="primario">Salvar</button></div></form>`, (folha) => {
    const f = folha.querySelector('form'); f.peso.focus();
    f.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const v = lerNum(f.peso.value);
      if (v == null || v <= 0 || v > 200) return C.toast('Digite o peso em kg (ex.: 31,8).');
      try { await C.loja.pets.salvarPeso({ pet_id: T.petId, peso_kg: v, data: f.data.value || hoje() }); C.fecharFolha(); C.toast('Peso salvo'); depois(); }
      catch { C.toast('Não consegui salvar.'); }
    });
  });
}

function abrirContato(c) {
  const novo = !c;
  c = c || { tipo: 'veterinario', whatsapp: true };
  C.abrirFolha(`<form class="form-conf" novalidate><div class="alca"></div><h2 style="margin:0 0 10px">${novo ? 'Novo contato' : 'Contato'}</h2>
    <label class="campo"><span>Nome</span><input name="nome" value="${esc(c.nome || '')}" autocomplete="off"></label>
    <label class="campo"><span>Tipo</span><select name="tipo">${TIPOS_CONTATO.map(([k, r]) => `<option value="${k}"${c.tipo === k ? ' selected' : ''}>${r}</option>`).join('')}</select></label>
    <div class="duas"><label class="campo"><span>Telefone</span><input name="tel" type="tel" inputmode="tel" value="${esc(c.telefone || '')}" placeholder="(11) 99999-9999"></label>
      <label class="campo pt-check"><span>WhatsApp</span><span><input type="checkbox" name="wa"${c.whatsapp ? ' checked' : ''}> tem WhatsApp</span></label></div>
    <label class="campo"><span>Endereço</span><input name="end" value="${esc(c.endereco || '')}" autocomplete="off" placeholder="Rua, número, cidade"></label>
    <div class="acoes">${novo ? '<span></span>' : '<button type="button" class="pilula perigo" data-p="excluir">Excluir</button>'}<button type="submit" class="primario">Salvar</button></div></form>`, (folha) => {
    const f = folha.querySelector('form'); if (novo) f.nome.focus();
    folha.querySelector('[data-p="excluir"]')?.addEventListener('click', async () => {
      if (!confirm(`Excluir ${c.nome}?`)) return;
      try { await C.loja.pets.excluirContato(c.id); C.fecharFolha(); depois(); } catch { C.toast('Não consegui excluir.'); }
    });
    f.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      if (!f.nome.value.trim()) return C.toast('Escreva o nome.');
      const row = { nome: f.nome.value.trim(), tipo: f.tipo.value, telefone: f.tel.value.trim() || null, whatsapp: f.wa.checked, endereco: f.end.value.trim() || null };
      if (!novo) row.id = c.id;
      try { await C.loja.pets.salvarContato(row); C.fecharFolha(); C.toast('Contato salvo'); depois(); } catch { C.toast('Não consegui salvar.'); }
    });
  });
}

// ---------- eventos ----------
function guardarPet() { try { localStorage.setItem('lifeos:pet', T.petId); } catch { /* ok */ } }

async function aoMudar(ev) {
  const el = ev.target;
  if (C.st.tela !== 'pets' || !pet()) return;
  const k = el.dataset?.ptCampo;
  if (k) {
    let v = el.value.trim() || null;
    if (k === 'nome' && !v) { el.value = pet().nome; return C.toast('O nome não pode ficar vazio.'); }
    try {
      const p = await C.loja.pets.salvarPet({ id: T.petId, [k]: v });
      Object.assign(pet(), p); C.toast('Salvo');
      if (k === 'nome') C.agendaMudou(); // os títulos na agenda mudam junto
    } catch { C.toast('Não consegui salvar.'); }
    return;
  }
  if (el.id === 'pt-foto' && el.files[0]) {
    try {
      const a = await prepararArquivo(el.files[0]);
      const [up] = await C.loja.pets.enviar(familiaId(), T.petId, 'foto', [a]);
      const velha = pet().foto;
      await C.loja.pets.salvarPet({ id: T.petId, foto: up.caminho });
      if (velha) C.loja.pets.remover([velha]).catch(() => {});
      C.toast('Foto salva'); depois();
    } catch (e) { C.toast(e.message || 'Não consegui salvar a foto.'); }
  }
}

export function acaoPets(acao, b) {
  switch (acao) {
    case 'pt-pet': T.petId = b.dataset.id; guardarPet(); carregarPets(); break;
    case 'pt-sub': T.sub = b.dataset.sub; C.render(); window.scrollTo(0, 0); break;
    case 'pt-novo-pet': abrirPet(); break;
    case 'pt-aplicar': abrirAplicacao(); break;
    case 'pt-peso': abrirPeso(); break;
    case 'pt-consulta': abrirConsulta(null); break;
    case 'pt-ver-consulta': { const c = T.consultas.find((x) => x.id === b.dataset.id); if (c) abrirConsulta(c); break; }
    case 'pt-hist': { const c = T.cuidados.find((x) => x.id === b.dataset.id); if (c) abrirHistorico(c); break; }
    case 'pt-denovo': { const c = T.cuidados.find((x) => x.id === b.dataset.id); if (c) aplicarHoje(c); break; }
    case 'pt-contato': abrirContato(T.contatos.find((x) => x.id === b.dataset.id) || null); break;
    case 'pt-peso-rm':
      if (!confirm('Apagar este registro de peso?')) break;
      C.loja.pets.excluirPeso(b.dataset.id).then(() => depois()).catch(() => C.toast('Não consegui apagar.'));
      break;
    case 'pt-excluir-pet': {
      const p = pet();
      if (!confirm(`Excluir ${p.nome} com todos os registros e arquivos? Não dá para desfazer.`)) break;
      C.loja.pets.excluirPet(p).then(() => { C.toast(`${p.nome} excluído`); T.petId = null; T.sub = 'resumo'; depois({ agenda: true }); })
        .catch(() => C.toast('Não consegui excluir.'));
      break;
    }
  }
}

/** item da agenda que veio de Pets: abre o pet certo (e, se for cuidado marcado como feito, o registro da aplicação) */
export async function abrirNoPet(item, { aplicar = false } = {}) {
  C.irPara('pets');
  try {
    const petId = await C.loja.pets.petDe(item.origem_tipo, item.origem_id);
    if (petId) { T.petId = petId; guardarPet(); }
  } catch { /* abre o pet atual */ }
  T.sub = item.origem_tipo === 'pet_cuidado' ? 'cuidados' : 'vet';
  await carregarPets();
  if (item.origem_tipo === 'pet_cuidado') {
    const c = T.cuidados.find((x) => x.id === item.origem_id);
    if (c && aplicar) abrirAplicacao({ ...c });
    else if (c) abrirHistorico(c);
  } else {
    const c = T.consultas.find((x) => x.id === item.origem_id);
    if (c) abrirConsulta(c);
  }
}
