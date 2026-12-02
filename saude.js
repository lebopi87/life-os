// Life OS — Saúde (Fase A): ficha, exames (com leitura por IA + conferência) e evolução dos indicadores.
// Prontuário da família: os dois membros veem e editam tudo (RLS por família no banco).
// Regra: a IA só extrai; nada é salvo sem a conferência. A tela só mostra "dentro/fora da faixa do próprio exame".
// Nada de dado de saúde em console.log.

import { visualNovo, sparkline, icone, LISTRAS_TOPO } from './componentes.js';
import { initSaudeB, carregarB, telaResumo, telaConsultas, telaRemedios, acaoSaudeB, mudancaSaudeB, abrirItemSaude, abrirRegistro } from './saude-b.js';
import { initSaudeC, carregarC, telaPrevencao, telaVacinas, acaoSaudeC, cardPrevencaoResumo, abrirOutroItem } from './saude-c.js';

let C; // contexto do app: { st, loja, render, abrirFolha, fecharFolha, toast, esc, agendaMudou }
export function initSaude(ctx) {
  C = ctx;
  const base = { S, C, esc: (s) => C.esc(s), dataBR, prepararArquivo, folhaEspera, carregarSaude, membroAtual };
  initSaudeB({ ...base, abrirOutro: abrirOutroItem });
  initSaudeC(base);
  document.addEventListener('change', aoMudar);
  document.addEventListener('input', aoDigitar);
}

const S = {
  membros: [], pessoaId: null, sub: 'resumo',
  ficha: null, itens: [], exames: [], inds: [],
  medicos: [], convenios: [], consultas: [], meds: [], itensS: [], filtroMedico: '', prevencao: [], vacinas: [], medidas: [],
  carregando: false, erro: null, indSel: null, busca: '', pendentes: [],
};
export const estadoSaude = S;

// ---------- utilidades ----------
const esc = (s) => C.esc(s);
const MESES_C = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const dataBR = (iso) => { if (!iso) return ''; const [y, m, d] = iso.slice(0, 10).split('-'); return `${d}/${m}/${y}`; };
const dataCurta = (iso) => { if (!iso) return ''; const [y, m] = iso.split('-'); return `${MESES_C[+m - 1]}/${y.slice(2)}`; };
const num = (v) => (v == null || v === '' ? '' : Number(v).toLocaleString('pt-BR', { maximumFractionDigits: 3 }));
const LIMITE = 10 * 1024 * 1024;
const TIPOS_EXAME = [['laboratorial', 'Laboratorial'], ['imagem', 'Imagem'], ['laudo', 'Laudo'], ['bioimpedancia', 'Bioimpedância'], ['outro', 'Outro']];
const SANGUE = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];
const CATS = [
  { cat: 'alergia', titulo: 'Alergias', vazio: 'Nenhuma alergia registrada.', ph: 'Ex.: Dipirona, frutos do mar' },
  { cat: 'condicao', titulo: 'Doenças e condições', vazio: 'Nada registrado.', ph: 'Ex.: Hipotireoidismo' },
  { cat: 'cirurgia', titulo: 'Cirurgias e internações', vazio: 'Nada registrado.', ph: 'Ex.: Cirurgia de apendicite' },
  { cat: 'historico_familiar', titulo: 'Histórico familiar', vazio: 'Nada registrado.', ph: 'Ex.: Diabetes tipo 2' },
];
const PARENTESCOS = ['Pai', 'Mãe', 'Irmão', 'Irmã', 'Avô paterno', 'Avó paterna', 'Avô materno', 'Avó materna', 'Tio', 'Tia', 'Filho', 'Filha'];

/** "5,4" → 5.4 · "1.234,5" → 1234.5 · "< 0,5" / "Não reagente" → null (fica como texto) */
function lerNumero(s) {
  const t = String(s ?? '').trim();
  if (!t) return null;
  if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(t)) return Number(t.replace(/\./g, '').replace(',', '.'));
  if (/^-?\d+([.,]\d+)?$/.test(t)) return Number(t.replace(',', '.'));
  return null;
}
/** Só compara com a faixa impressa no próprio exame. Não diz se é bom ou ruim. */
function faixa(v, min, max) {
  if (v == null || (min == null && max == null)) return null;
  if ((min != null && v < min) || (max != null && v > max)) return 'fora';
  return 'dentro';
}
const seloFaixa = (f) => (f ? `<span class="sd-faixa ${f}">${f === 'fora' ? 'fora da faixa do exame' : 'dentro da faixa do exame'}</span>` : '');

// ---------- carregar ----------
export async function carregarSaude() {
  try {
    if (!S.membros.length) S.membros = await C.loja.membros();
    if (!S.pessoaId) {
      let lembrado = null;
      try { lembrado = localStorage.getItem('lifeos:saude-pessoa'); } catch { /* sem armazenamento */ }
      S.pessoaId = (S.membros.find((m) => m.id === lembrado) || S.membros.find((m) => m.user_id === C.st.sessao?.user?.id) || S.membros[0])?.id;
    }
  } catch { S.erro = 'Não consegui carregar a família.'; C.render(); return; }
  const p = S.pessoaId;
  if (!p) return;
  S.carregando = true; C.render();
  try {
    const [f, ex, ind, , , med] = await Promise.all([C.loja.saude.ficha(p), C.loja.saude.exames(p), C.loja.saude.indicadores(p), carregarB(p), carregarC(p), C.loja.saude.medidas(p)]);
    if (p !== S.pessoaId) return;
    S.ficha = f.ficha; S.itens = f.itens; S.exames = ex; S.inds = ind; S.medidas = med; S.erro = null;
  } catch { S.erro = 'Não consegui carregar a saúde. Verifique a internet.'; }
  S.carregando = false; C.render();
}
const membroAtual = () => S.membros.find((m) => m.id === S.pessoaId);

// ---------- tela ----------
export function telaSaude() {
  const m = membroAtual();
  const pessoas = S.membros.length > 1 ? `<div class="seg fseg sd-pessoas" role="tablist">${S.membros.map((x) =>
    `<button type="button" role="tab" data-acao="sd-pessoa" data-id="${esc(x.id)}" aria-selected="${x.id === S.pessoaId}">${esc(x.apelido || x.nome)}</button>`).join('')}</div>` : '';
  const subs = [['resumo', 'Resumo'], ['consultas', 'Consultas'], ['remedios', 'Remédios'], ['exames', 'Exames'], ['prevencao', 'Prevenção'], ['vacinas', 'Vacinas'], ['ficha', 'Ficha']];
  const ativo = S.sub === 'indicadores' ? 'exames' : S.sub;
  const seg = `<div class="seg fseg sd-subs" role="tablist">${subs.map(([k, r]) =>
    `<button type="button" role="tab" data-acao="sd-sub" data-sub="${k}" aria-selected="${ativo === k}">${r}</button>`).join('')}</div>`;
  let corpo = '';
  if (S.erro) corpo = `<p class="ferro">${esc(S.erro)}</p>`;
  else if (!m) corpo = '<p class="vazio">Carregando…</p>';
  else if (S.sub === 'resumo') corpo = telaResumo() + cardPesoResumo() + cardPrevencaoResumo();
  else if (S.sub === 'prevencao') corpo = telaPrevencao();
  else if (S.sub === 'vacinas') corpo = telaVacinas();
  else if (S.sub === 'consultas') corpo = telaConsultas();
  else if (S.sub === 'remedios') corpo = telaRemedios();
  else if (S.sub === 'ficha') corpo = telaFicha();
  else if (S.sub === 'exames') corpo = telaExames();
  else corpo = S.indSel ? telaIndicador(S.indSel) : `<button type="button" class="pilula" data-acao="sd-sub" data-sub="exames" style="margin-top:10px">‹ Exames</button>${telaIndicadores()}`;
  return `${LISTRAS_TOPO}<header class="topo"><div><p class="sobre">Prontuário${m ? ` de ${esc(m.apelido || m.nome)}` : ''}</p><h1>Saúde</h1></div>
      ${S.carregando ? '<span class="icone girando" aria-label="Carregando">↻</span>'
        : m ? '<button class="icone" type="button" data-acao="sd-menu" aria-label="Dossiê, exportar e excluir">⋯</button>' : ''}</header>
    ${pessoas}${seg}${corpo}
    <input type="file" id="sd-foto" accept="image/*" capture="environment" hidden>
    <input type="file" id="sd-arq" accept="application/pdf,image/*" multiple hidden>`;
}

// ----- Medidas (altura na ficha; peso ao longo do tempo)
const ultimoPeso = () => S.medidas[S.medidas.length - 1] || null;
/** IMC só como número (peso ÷ altura²), sem classificar. */
const imc = () => { const p = ultimoPeso(), a = S.ficha?.altura_cm; return p && a ? num(Math.round((p.peso_kg / ((a / 100) ** 2)) * 10) / 10) : null; };
export function cardPesoResumo() {
  const p = ultimoPeso();
  return `<section class="fbox"><div class="sd-cab"><h2>Peso</h2><button type="button" class="pilula" data-acao="sd-peso">+ Peso</button></div>
    ${p ? `<div class="v-valor-spark"><p class="sd-peso"><b>${num(p.peso_kg)} kg</b> <span class="fmuted">em ${dataBR(p.data)}${S.ficha?.altura_cm ? ` · ${num(S.ficha.altura_cm)} cm · IMC ${imc()}` : ''}</span></p>${visualNovo() ? sparkline(S.medidas.map((m) => m.peso_kg), { w: 96, h: 34 }) : ''}</div>` : '<p class="vazio">Nenhum peso registrado.</p>'}</section>`;
}
function cardMedidas() {
  const p = ultimoPeso();
  return `<section class="fbox"><h2>Medidas</h2>
    <div class="duas"><label class="campo"><span>Altura (cm)</span><input id="sd-altura" type="number" inputmode="decimal" min="30" max="250" step="0.5" value="${esc(S.ficha?.altura_cm ?? '')}" placeholder="Ex.: 175"></label>
      <div class="campo"><span>Peso</span><button type="button" class="pilula sd-btn" data-acao="sd-peso">${p ? `${num(p.peso_kg)} kg · +` : '+ Registrar peso'}</button></div></div>
    ${p ? `<p class="fsub" style="margin:0">Último em ${dataBR(p.data)}${imc() ? ` · IMC ${imc()} (peso ÷ altura²)` : ''} · <button type="button" class="sd-link" data-acao="sd-pesos">histórico (${S.medidas.length})</button></p>` : ''}
    <p class="fsub" style="margin:6px 0 0">Bioimpedância: envie em Exames como foto ou PDF; as medidas entram na evolução dos indicadores.</p></section>`;
}
function abrirPeso() {
  const hoje = new Date(); const iso = `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, '0')}-${String(hoje.getDate()).padStart(2, '0')}`;
  C.abrirFolha(`<form class="form-conf" novalidate><div class="alca"></div><h2 style="margin:0 0 10px">Peso · ${esc(membroAtual().apelido || '')}</h2>
    <div class="duas"><label class="campo"><span>Peso (kg)</span><input name="peso" inputmode="decimal" placeholder="Ex.: 78,4" autocomplete="off"></label>
      <label class="campo"><span>Data</span><input type="date" name="data" value="${iso}"></label></div>
    <div class="acoes"><span></span><button type="submit" class="primario">Salvar</button></div></form>`, (folha) => {
    const f = folha.querySelector('form');
    f.peso.focus();
    f.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const v = lerNumero(f.peso.value);
      if (v == null || v < 1 || v > 400) return C.toast('Digite o peso em kg (ex.: 78,4).');
      try { await C.loja.saude.salvarMedida({ pessoa_id: S.pessoaId, peso_kg: v, data: f.data.value || iso }); C.fecharFolha(); C.toast('Peso salvo'); carregarSaude(); }
      catch { C.toast('Não consegui salvar.'); }
    });
  });
}
function abrirPesos() {
  C.abrirFolha(`<div class="alca"></div><h2 style="margin:0 0 6px">Histórico de peso</h2>
    <ul class="sd-pesos">${S.medidas.slice().reverse().map((m) => `<li class="sd-res"><span><b>${num(m.peso_kg)} kg</b> <small class="fmuted">${dataBR(m.data)}</small></span>
      <button type="button" class="icone" data-p="rm" data-id="${esc(m.id)}" aria-label="Apagar">×</button></li>`).join('')}</ul>`, (folha) => {
    folha.addEventListener('click', async (ev) => {
      const b = ev.target.closest('[data-p="rm"]'); if (!b) return;
      if (!confirm('Apagar este registro de peso?')) return;
      try { await C.loja.saude.excluirMedida(b.dataset.id); S.medidas = S.medidas.filter((m) => m.id !== b.dataset.id); b.closest('li').remove(); carregarSaude(); }
      catch { C.toast('Não consegui apagar.'); }
    });
  });
}

// ----- Ficha
function telaFicha() {
  const f = S.ficha || {};
  let h = `<section class="fbox"><div class="sd-linha-sangue"><h2>Tipo sanguíneo</h2>
    <select id="sd-sangue" aria-label="Tipo sanguíneo"><option value="">—</option>${SANGUE.map((s) => `<option${f.tipo_sanguineo === s ? ' selected' : ''}>${s}</option>`).join('')}</select></div></section>`;
  h += cardMedidas();
  for (const c of CATS) {
    const lista = S.itens.filter((i) => i.categoria === c.cat);
    h += `<section class="fbox"><div class="sd-cab"><h2>${c.titulo}</h2>
      <button type="button" class="mais" data-acao="sd-item-novo" data-cat="${c.cat}" aria-label="Adicionar em ${c.titulo}">+</button></div>
      ${lista.length ? `<ul class="sd-lista">${lista.map((i) => `<li><button type="button" data-acao="sd-item" data-id="${esc(i.id)}">
        <span class="titulo">${esc(i.nome)}</span>${metaItem(i) ? `<span class="meta">${esc(metaItem(i))}</span>` : ''}</button></li>`).join('')}</ul>`
        : `<p class="vazio">${c.vazio}</p>`}</section>`;
  }
  h += `<section class="fbox"><h2>Observações</h2>
    <textarea id="sd-obs" rows="3" placeholder="Qualquer coisa importante sobre a saúde">${esc(f.observacoes || '')}</textarea>
    <div class="acoes"><span class="fsub">${f.updated_at ? `Atualizado em ${dataBR(f.updated_at)}` : ''}</span>
    <button type="button" class="pilula" data-acao="sd-obs">Salvar observações</button></div></section>`;
  return h;
}
function metaItem(i) {
  const p = [];
  if (i.categoria === 'condicao' && i.status) p.push(i.status === 'ativa' ? 'ativa' : 'resolvida');
  if (i.data) p.push(i.categoria === 'condicao' ? `desde ${dataBR(i.data)}` : dataBR(i.data));
  if (i.parentesco) p.push(i.parentesco);
  if (i.dose) p.push(i.dose);
  if (i.horario) p.push(i.horario);
  if (i.observacao) p.push(i.observacao);
  return p.join(' · ');
}

function abrirItem(cat, item) {
  const def = CATS.find((c) => c.cat === cat);
  const v = item || {};
  const extra = {
    condicao: `<label class="campo"><span>Situação</span><div class="seg" role="radiogroup">
        <label><input type="radio" name="status" value="ativa"${v.status !== 'resolvida' ? ' checked' : ''}><span>Ativa</span></label>
        <label><input type="radio" name="status" value="resolvida"${v.status === 'resolvida' ? ' checked' : ''}><span>Resolvida</span></label></div></label>
      <label class="campo"><span>Desde (opcional)</span><input type="date" name="data" value="${esc(v.data || '')}"></label>`,
    cirurgia: `<label class="campo"><span>Data</span><input type="date" name="data" value="${esc(v.data || '')}"></label>`,
    historico_familiar: `<label class="campo"><span>Parentesco</span><input name="parentesco" list="sd-parentescos" value="${esc(v.parentesco || '')}" placeholder="Ex.: Pai">
        <datalist id="sd-parentescos">${PARENTESCOS.map((p) => `<option value="${p}">`).join('')}</datalist></label>`,
    medicamento: `<div class="duas"><label class="campo"><span>Dose</span><input name="dose" value="${esc(v.dose || '')}" placeholder="Ex.: 50 mg"></label>
        <label class="campo"><span>Horário</span><input name="horario" value="${esc(v.horario || '')}" placeholder="Ex.: 8h e 20h"></label></div>`,
  }[cat] || '';
  C.abrirFolha(`<form class="form-item" novalidate>
      <div class="alca"></div><h2 style="margin:0 0 10px">${def.titulo}</h2>
      <input class="texto" name="nome" value="${esc(v.nome || '')}" placeholder="${def.ph}" autocomplete="off" aria-label="Nome">
      <div style="margin-top:12px">${extra}
      <label class="campo"><span>Observação (opcional)</span><textarea name="observacao" rows="2">${esc(v.observacao || '')}</textarea></label></div>
      <div class="acoes">${item ? '<button type="button" class="perigo" data-f="excluir">Excluir</button>' : '<span></span>'}
      <button type="submit" class="primario">Salvar</button></div></form>`, (folha) => {
    const f = folha.querySelector('form');
    f.nome.focus();
    f.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      if (!f.nome.value.trim()) { f.nome.focus(); return C.toast('Escreva o nome.'); }
      const val = (n) => (f.elements[n] ? (f.elements[n].value || '').trim() || null : undefined);
      const row = { pessoa_id: S.pessoaId, categoria: cat, nome: f.nome.value.trim(), observacao: val('observacao') };
      if (cat === 'condicao') { row.status = f.querySelector('input[name="status"]:checked')?.value || 'ativa'; row.data = val('data'); }
      if (cat === 'cirurgia') row.data = val('data');
      if (cat === 'historico_familiar') row.parentesco = val('parentesco');
      if (cat === 'medicamento') { row.dose = val('dose'); row.horario = val('horario'); }
      if (item) row.id = item.id;
      try { await C.loja.saude.salvarItem(row); C.fecharFolha(); C.toast('Salvo'); carregarSaude(); }
      catch { C.toast('Não consegui salvar. Verifique a internet.'); }
    });
    f.addEventListener('click', async (ev) => {
      if (ev.target.closest('[data-f]')?.dataset.f !== 'excluir') return;
      if (!confirm(`Excluir "${item.nome}"?`)) return;
      try { await C.loja.saude.excluirItem(item.id); C.fecharFolha(); C.toast('Excluído'); carregarSaude(); }
      catch { C.toast('Não consegui excluir.'); }
    });
  });
}

// ----- Exames
function telaExames() {
  let h = `<section class="fbox sd-novo"><h2>Novo exame</h2>
    <p class="fsub" style="margin:0 0 10px">Sangue, imagem, laudos e bioimpedância. Foto (várias páginas viram um exame só) ou PDF; a IA lê e você confere antes de salvar.</p>
    <div class="duas"><button type="button" class="primario" data-acao="sd-foto">${icone('camera')} Foto</button>
    <button type="button" class="pilula sd-btn" data-acao="sd-arq">${icone('documento')} PDF ou imagem</button></div>
    ${S.inds.length || S.medidas.length ? '<button type="button" class="pilula sd-btn" data-acao="sd-sub" data-sub="indicadores" style="margin-top:8px;width:100%">' + icone('evolucao') + ' Evolução dos indicadores</button>' : ''}</section>`;
  if (!S.exames.length) return `${h}<p class="vazio" style="margin-top:14px">Nenhum exame ainda.</p>`;
  h += `<section class="fbox"><h2>Exames <span class="cont">${S.exames.length}</span></h2><ul class="sd-lista">${S.exames.map((e) => `
    <li><button type="button" data-acao="sd-exame" data-id="${esc(e.id)}">
      <span class="titulo">${esc(e.titulo)}${e.status === 'aguardando_revisao' ? ' <span class="sd-pend">conferir</span>' : ''}</span>
      <span class="meta">${esc([e.data ? dataBR(e.data) : 'sem data', e.laboratorio, TIPOS_EXAME.find((t) => t[0] === e.tipo)?.[1]].filter(Boolean).join(' · '))}</span>
    </button></li>`).join('')}</ul></section>`;
  return h;
}

/** Foto do celular → JPEG de até ~1600 px (economiza o 1 GB do plano). PDF segue como está. */
export async function prepararArquivo(file) {
  if (file.type === 'application/pdf') {
    if (file.size > LIMITE) throw new Error(`${file.name}: PDF maior que 10 MB.`);
    return { nome: file.name, tipo: 'application/pdf', blob: file };
  }
  if (!file.type.startsWith('image/') && !/\.(heic|heif)$/i.test(file.name)) throw new Error(`${file.name}: use foto ou PDF.`);
  try {
    const bmp = await createImageBitmap(file);
    const esc1 = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
    const cv = document.createElement('canvas');
    cv.width = Math.round(bmp.width * esc1); cv.height = Math.round(bmp.height * esc1);
    cv.getContext('2d').drawImage(bmp, 0, 0, cv.width, cv.height);
    const blob = await new Promise((r) => cv.toBlob(r, 'image/jpeg', 0.85));
    if (!blob) throw new Error('sem blob');
    return { nome: file.name.replace(/\.[^.]+$/, '') + '.jpg', tipo: 'image/jpeg', blob };
  } catch {
    // navegador não decodificou (ex.: HEIC fora do Safari): envia o original se couber
    if (file.size > LIMITE) throw new Error(`${file.name}: imagem maior que 10 MB.`);
    return { nome: file.name, tipo: file.type || 'image/heic', blob: file };
  }
}

function abrirPendentes() {
  const tam = (b) => `${(b / 1024 / 1024).toFixed(1).replace('.', ',')} MB`;
  C.abrirFolha(`<div class="alca"></div><h2 style="margin:0 0 6px">Novo exame de ${esc(membroAtual()?.apelido || '')}</h2>
    <p class="fsub" style="margin:0 0 10px">Tudo aqui vira <b>um</b> exame. Adicione as outras páginas, se houver.</p>
    <ul class="sd-lista">${S.pendentes.map((a, i) => `<li class="sd-pend-arq"><span>${a.tipo === 'application/pdf' ? '📄' : '🖼️'} ${esc(a.nome)} <small>${tam(a.blob.size)}</small></span>
      <button type="button" class="icone" data-p="rm" data-i="${i}" aria-label="Remover">×</button></li>`).join('')}</ul>
    <div class="duas" style="margin-top:10px"><button type="button" class="pilula sd-btn" data-p="foto">${icone('camera')} Mais uma foto</button><button type="button" class="pilula sd-btn" data-p="arq">${icone('documento')} Mais um arquivo</button></div>
    <div class="acoes"><button type="button" class="pilula" data-p="manual">Enviar e preencher à mão</button>
    <button type="button" class="primario" data-p="ia"${S.pendentes.length ? '' : ' disabled'}>Ler com IA</button></div>`, (folha) => {
    folha.addEventListener('click', (ev) => {
      const b = ev.target.closest('[data-p]'); if (!b) return;
      const p = b.dataset.p;
      if (p === 'rm') { S.pendentes.splice(+b.dataset.i, 1); if (S.pendentes.length) abrirPendentes(); else C.fecharFolha(); }
      if (p === 'foto') document.getElementById('sd-foto')?.click();
      if (p === 'arq') document.getElementById('sd-arq')?.click();
      if (p === 'ia' || p === 'manual') { if (S.pendentes.length) enviarExame(p === 'ia'); }
    });
  });
}

function folhaEspera(msg) {
  C.abrirFolha(`<div class="alca"></div><div class="sd-espera"><span class="icone girando">↻</span><p>${esc(msg)}</p></div>`, () => {});
  const p = document.querySelector('.sd-espera p');
  return (novo) => { if (p) p.textContent = novo; };
}

async function enviarExame(comIA) {
  const membro = membroAtual();
  const arquivos = S.pendentes.slice();
  const avisar = folhaEspera('Enviando…');
  let exame;
  try {
    exame = await C.loja.saude.criarExame(membro, arquivos, (i, n) => avisar(`Enviando arquivo ${i + 1} de ${n}…`));
    S.pendentes = [];
  } catch {
    C.fecharFolha(); C.toast('Não consegui enviar. Verifique a internet e tente de novo.'); return;
  }
  carregarSaude();
  let dados = null;
  if (comIA) {
    avisar('Lendo o exame com IA… leva de 20 a 60 segundos.');
    try { dados = (await C.loja.saude.lerComIA(exame.id)).dados; }
    catch (e) { C.toast(e.message || 'A leitura falhou. Preencha à mão.'); }
  }
  abrirConferencia(exame, dados, []);
}

async function abrirExame(id) {
  const e = S.exames.find((x) => x.id === id);
  if (!e) return;
  let inds = [];
  try { inds = await C.loja.saude.indicadoresDoExame(e.id); } catch { /* mostra sem */ }
  const arqs = e.arquivos || [];
  C.abrirFolha(`<div class="alca"></div>
    <h2 style="margin:0">${esc(e.titulo)}</h2>
    <p class="fsub" style="margin:4px 0 10px">${esc([e.data ? dataBR(e.data) : 'sem data', e.laboratorio, e.medico_solicitante && `Solicitante: ${e.medico_solicitante}`].filter(Boolean).join(' · '))}</p>
    ${e.status === 'aguardando_revisao' ? '<p class="ferro sd-aviso">Este exame ainda não foi conferido.</p>' : ''}
    ${arqs.length ? `<div class="sd-arqs">${arqs.map((a, i) => `<button type="button" class="pilula" data-e="abrir" data-i="${i}">${a.tipo === 'application/pdf' ? '📄' : '🖼️'} Arquivo ${i + 1}</button>`).join('')}</div>` : ''}
    ${e.resumo ? `<h3>Resumo do laudo</h3><p class="sd-resumo">${esc(e.resumo)}</p>` : ''}
    ${inds.length ? `<h3>Indicadores</h3><ul class="sd-lista">${inds.map((x) => `<li class="sd-ind-li"><span>${esc(x.nome_padronizado)}</span>
      <span><b>${x.valor != null ? num(x.valor) : esc(x.valor_texto || '—')}</b> ${esc(x.unidade || '')} ${seloFaixa(faixa(x.valor, x.ref_min, x.ref_max))}</span></li>`).join('')}</ul>` : ''}
    <div class="acoes sd-acoes"><button type="button" class="perigo" data-e="excluir">Excluir</button>
      <span>${arqs.length ? '<button type="button" class="pilula" data-e="ia">Ler com IA</button> ' : ''}<button type="button" class="primario" data-e="conferir">${e.status === 'conferido' ? 'Editar' : 'Conferir'}</button></span></div>`, (folha) => {
    folha.addEventListener('click', async (ev) => {
      const b = ev.target.closest('[data-e]'); if (!b) return;
      const op = b.dataset.e;
      if (op === 'abrir') {
        const janela = window.open('', '_blank'); // abre já no toque (bloqueadores de pop-up)
        try {
          const url = await C.loja.saude.linkArquivo(arqs[+b.dataset.i].caminho);
          if (!url) { janela?.close(); return C.toast('Arquivo indisponível na demonstração.'); }
          if (janela) janela.location = url; else location.href = url;
        } catch { janela?.close(); C.toast('Não consegui abrir o arquivo.'); }
      }
      if (op === 'conferir') abrirConferencia(e, null, inds);
      if (op === 'ia') {
        const avisar = folhaEspera('Lendo o exame com IA… leva de 20 a 60 segundos.');
        avisar('Lendo o exame com IA… leva de 20 a 60 segundos.');
        try { abrirConferencia(e, (await C.loja.saude.lerComIA(e.id)).dados, inds); }
        catch (er) { C.toast(er.message || 'A leitura falhou.'); abrirConferencia(e, null, inds); }
      }
      if (op === 'excluir') {
        if (!confirm(`Excluir "${e.titulo}" com os arquivos e indicadores? Não dá para desfazer.`)) return;
        try { await C.loja.saude.excluirExame(e); C.fecharFolha(); C.toast('Exame excluído'); carregarSaude(); }
        catch { C.toast('Não consegui excluir.'); }
      }
    });
  });
}

// ----- Conferência (nada é salvo sem passar por aqui)
async function abrirConferencia(exame, ia, existentes) {
  let dic = new Map();
  try { dic = new Map((await C.loja.saude.dicionario()).map((x) => [x.nome_original_norm, x.nome_padronizado])); } catch { /* segue sem */ }
  const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
  const ultimaUnidade = new Map();
  for (const x of S.inds) if (x.exame_id !== exame.id && x.unidade) ultimaUnidade.set(x.nome_padronizado, x.unidade);

  const campos = ia ? {
    titulo: exame.titulo && exame.titulo !== 'Exame em leitura…' ? exame.titulo : ia.titulo_sugerido,
    tipo: ia.tipo, data: ia.data_exame, laboratorio: ia.laboratorio, medico_solicitante: ia.medico_solicitante, resumo: ia.resumo_laudo,
  } : {
    titulo: exame.titulo === 'Exame em leitura…' ? '' : exame.titulo, tipo: exame.tipo, data: exame.data,
    laboratorio: exame.laboratorio, medico_solicitante: exame.medico_solicitante, resumo: exame.resumo,
  };
  const avisos = ia?.avisos || [];
  // a ligação confirmada antes (dicionário da família) vale mais que a sugestão da IA
  const linhas = (ia ? ia.indicadores : existentes).map((x) => ({
    nome_padronizado: dic.get(norm(x.nome_original)) || x.nome_padronizado || '',
    nome_original: x.nome_original || '',
    valorTxt: x.valor != null ? String(x.valor).replace('.', ',') : (x.valor_texto || ''),
    unidade: x.unidade || '', minTxt: x.ref_min != null ? String(x.ref_min).replace('.', ',') : '',
    maxTxt: x.ref_max != null ? String(x.ref_max).replace('.', ',') : '',
    texto_referencia: x.texto_referencia || '', legivel: x.legivel !== false, observacao: x.observacao || '',
  }));

  const linhaHtml = (l, i) => {
    const v = lerNumero(l.valorTxt), f = faixa(v, lerNumero(l.minTxt), lerNumero(l.maxTxt));
    const antes = ultimaUnidade.get(l.nome_padronizado);
    const avisoUnid = antes && l.unidade && antes.toLowerCase() !== l.unidade.toLowerCase()
      ? `Unidade diferente da anterior (${antes}). Nada é convertido.` : '';
    return `<div class="sd-conf-ind${l.legivel ? '' : ' ilegivel'}" data-i="${i}">
      <div class="sd-ci-topo"><input class="ci" data-k="nome_padronizado" value="${esc(l.nome_padronizado)}" placeholder="Nome do indicador" aria-label="Nome">
        <button type="button" class="icone" data-c="rm" aria-label="Remover indicador">×</button></div>
      ${l.nome_original ? `<small class="fmuted">no exame: ${esc(l.nome_original)}</small>` : ''}
      <div class="sd-ci-grade">
        <label><span>Valor</span><input class="ci" data-k="valorTxt" value="${esc(l.valorTxt)}" inputmode="decimal"></label>
        <label><span>Unidade</span><input class="ci" data-k="unidade" value="${esc(l.unidade)}"></label>
        <label><span>Ref. mín.</span><input class="ci" data-k="minTxt" value="${esc(l.minTxt)}" inputmode="decimal"></label>
        <label><span>Ref. máx.</span><input class="ci" data-k="maxTxt" value="${esc(l.maxTxt)}" inputmode="decimal"></label>
      </div>
      ${l.texto_referencia ? `<small class="fmuted">Referência impressa: ${esc(l.texto_referencia)}</small>` : ''}
      <div class="sd-ci-rodape">${seloFaixa(f)}${!l.legivel ? '<span class="sd-faixa fora">conferir: ilegível</span>' : ''}</div>
      ${l.observacao ? `<small class="sd-obs-ia">${esc(l.observacao)}</small>` : ''}
      ${avisoUnid ? `<small class="sd-obs-ia">⚠ ${esc(avisoUnid)}</small>` : ''}
    </div>`;
  };

  C.abrirFolha(`<form class="form-conf" novalidate>
      <div class="alca"></div><h2 style="margin:0">Conferir exame</h2>
      <p class="fsub" style="margin:4px 0 10px">Revise e corrija. <b>Nada é salvo</b> até você tocar em "Salvar conferido".${ia ? ' Os dados foram lidos pela IA, que só transcreve.' : ''}</p>
      ${avisos.length ? `<div class="ferro sd-aviso">${avisos.map((a) => `<div>⚠ ${esc(a)}</div>`).join('')}</div>` : ''}
      <label class="campo"><span>Título</span><input name="titulo" value="${esc(campos.titulo || '')}" placeholder="Ex.: Hemograma"></label>
      <div class="duas"><label class="campo"><span>Tipo</span><select name="tipo">${TIPOS_EXAME.map(([k, r]) => `<option value="${k}"${campos.tipo === k ? ' selected' : ''}>${r}</option>`).join('')}</select></label>
        <label class="campo"><span>Data do exame</span><input type="date" name="data" value="${esc(campos.data || '')}"></label></div>
      <div class="duas"><label class="campo"><span>Laboratório</span><input name="laboratorio" value="${esc(campos.laboratorio || '')}"></label>
        <label class="campo"><span>Médico solicitante</span><input name="medico_solicitante" value="${esc(campos.medico_solicitante || '')}"></label></div>
      <label class="campo"><span>Resumo / achados do laudo (copiado do laudo)</span><textarea name="resumo" rows="${campos.resumo ? 5 : 2}">${esc(campos.resumo || '')}</textarea></label>
      <h3>Indicadores <span class="cont" id="conf-n">${linhas.length}</span></h3>
      <div id="conf-inds">${linhas.map(linhaHtml).join('')}</div>
      <button type="button" class="pilula" data-c="add" style="margin-top:8px">+ Indicador</button>
      <div class="acoes"><button type="button" class="perigo" data-c="depois">Conferir depois</button>
      <button type="submit" class="primario">Salvar conferido</button></div></form>`, (folha) => {
    const f = folha.querySelector('form');
    const caixa = folha.querySelector('#conf-inds');
    const redesenhar = () => { caixa.innerHTML = linhas.map(linhaHtml).join(''); folha.querySelector('#conf-n').textContent = linhas.length; };
    caixa.addEventListener('change', (ev) => { // ao sair do campo: atualiza a faixa e os avisos da linha
      const inp = ev.target.closest('.ci'); if (!inp) return;
      const i = +inp.closest('[data-i]').dataset.i;
      linhas[i][inp.dataset.k] = inp.value;
      const tmp = document.createElement('div'); tmp.innerHTML = linhaHtml(linhas[i], i);
      inp.closest('[data-i]').replaceWith(tmp.firstElementChild);
    });
    caixa.addEventListener('input', (ev) => { const inp = ev.target.closest('.ci'); if (inp) linhas[+inp.closest('[data-i]').dataset.i][inp.dataset.k] = inp.value; });
    f.addEventListener('click', (ev) => {
      const b = ev.target.closest('[data-c]'); if (!b) return;
      if (b.dataset.c === 'rm') { linhas.splice(+b.closest('[data-i]').dataset.i, 1); redesenhar(); }
      if (b.dataset.c === 'add') { linhas.push({ nome_padronizado: '', nome_original: '', valorTxt: '', unidade: '', minTxt: '', maxTxt: '', texto_referencia: '', legivel: true, observacao: '' }); redesenhar(); caixa.lastElementChild?.querySelector('input')?.focus(); }
      if (b.dataset.c === 'depois') { C.fecharFolha(); C.toast('O exame fica como "conferir".'); }
    });
    let salvando = false;
    f.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      if (salvando) return;
      const val = (n) => (f.elements[n].value || '').trim() || null;
      const dados = { titulo: val('titulo'), tipo: f.tipo.value, data: val('data'), laboratorio: val('laboratorio'), medico_solicitante: val('medico_solicitante'), resumo: val('resumo') };
      if (!dados.titulo) { f.titulo.focus(); return C.toast('Dê um título ao exame.'); }
      const validos = [], semValor = [];
      for (const l of linhas) {
        const nome = l.nome_padronizado.trim();
        if (!nome) continue;
        const v = lerNumero(l.valorTxt), txt = l.valorTxt.trim();
        if (v == null && !txt) { semValor.push(nome); continue; }
        validos.push({
          nome_padronizado: nome, nome_original: l.nome_original || null, valor: v, valor_texto: v == null ? txt : null,
          unidade: l.unidade.trim() || null, ref_min: lerNumero(l.minTxt), ref_max: lerNumero(l.maxTxt), texto_referencia: l.texto_referencia || null,
        });
      }
      if (semValor.length && !confirm(`${semValor.length} indicador(es) sem valor serão deixados de fora (${semValor.slice(0, 3).join(', ')}${semValor.length > 3 ? '…' : ''}). Continuar?`)) return;
      if (!dados.data && validos.length && !confirm('Sem a data, os indicadores não entram na evolução. Salvar mesmo assim?')) return;
      salvando = true;
      try {
        await C.loja.saude.salvarConferencia(exame, dados, validos);
        C.fecharFolha(); C.toast('Exame conferido e salvo ✓'); carregarSaude();
      } catch { salvando = false; C.toast('Não consegui salvar. Verifique a internet.'); }
    });
  });
}

// ----- Indicadores
function series() {
  const mapa = new Map();
  // peso registrado à mão entra junto com o "Peso" das bioimpedâncias
  const pesos = S.medidas.map((m) => ({ id: m.id, exame_id: null, nome_padronizado: 'Peso', valor: Number(m.peso_kg), unidade: 'kg', data: m.data, ref_min: null, ref_max: null }));
  for (const x of [...S.inds, ...pesos]) {
    if (!mapa.has(x.nome_padronizado)) mapa.set(x.nome_padronizado, []);
    mapa.get(x.nome_padronizado).push(x);
  }
  for (const l of mapa.values()) l.sort((a, b) => (a.data || '').localeCompare(b.data || ''));
  return mapa;
}
function telaIndicadores() {
  if (!S.inds.length && !S.medidas.length) return '<p class="vazio" style="margin-top:14px">Os indicadores aparecem aqui depois que um exame for conferido.</p>';
  const busca = S.busca.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const linhas = [...series()].filter(([n]) => !busca || n.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().includes(busca))
    .sort((a, b) => a[0].localeCompare(b[0], 'pt-BR'));
  return `<input id="sd-busca" class="texto sd-busca" placeholder="Buscar indicador" value="${esc(S.busca)}" autocomplete="off">
    <section class="fbox"><ul class="sd-lista" id="sd-lista-ind">${linhas.map(([nome, l]) => {
    const ult = l[l.length - 1];
    const nums = l.filter((x) => x.valor != null);
    let seta = '';
    if (nums.length >= 2 && ult.valor != null) {
      const a = nums[nums.length - 2].valor, b = ult.valor;
      seta = b > a ? '↑' : b < a ? '↓' : '→';
    }
    const unids = new Set(l.map((x) => x.unidade).filter(Boolean));
    return `<li><button type="button" data-acao="sd-ind" data-nome="${esc(nome)}">
      <span class="sd-ind-li"><span class="titulo">${esc(nome)}</span>${visualNovo() ? sparkline(l.filter((x) => x.valor != null && (x.unidade || '') === (ult.unidade || '')).map((x) => x.valor), { w: 70, h: 26 }) : ''}<span class="sd-ind-val"><b>${ult.valor != null ? num(ult.valor) : esc(ult.valor_texto || '—')}</b> ${esc(ult.unidade || '')} <span class="sd-seta">${seta}</span></span></span>
      <span class="meta">${esc([dataBR(ult.data), `${l.length} resultado${l.length > 1 ? 's' : ''}`, unids.size > 1 ? '⚠ unidades diferentes' : ''].filter(Boolean).join(' · '))} ${seloFaixa(faixa(ult.valor, ult.ref_min, ult.ref_max))}</span>
    </button></li>`;
  }).join('') || '<li><p class="vazio">Nada encontrado.</p></li>'}</ul></section>`;
}

function telaIndicador(nome) {
  const l = series().get(nome) || [];
  const ult = l[l.length - 1];
  const unidade = ult?.unidade || '';
  const doGrafico = l.filter((x) => x.valor != null && x.data && (x.unidade || '') === unidade);
  const outras = [...new Set(l.filter((x) => x.valor != null && (x.unidade || '') !== unidade).map((x) => x.unidade || 'sem unidade'))];
  const exames = new Map(S.exames.map((e) => [e.id, e]));
  return `<button type="button" class="pilula" data-acao="sd-ind-voltar" style="margin-top:10px">‹ Indicadores</button>
    <section class="fbox"><h2>${esc(nome)}</h2>
      ${grafico(doGrafico, ult)}
      ${outras.length ? `<p class="sd-obs-ia">⚠ Há valores em outra unidade (${esc(outras.join(', '))}); eles não entram no gráfico e nada é convertido.</p>` : ''}
      ${ult?.ref_min != null || ult?.ref_max != null ? `<p class="fsub">Faixa ao fundo: a referência impressa no exame mais recente${unidade ? ` (${esc(unidade)})` : ''}.</p>` : ''}
      ${nome === 'Peso' && S.medidas.length ? '<p class="fsub">Inclui os pesos registrados à mão e os das bioimpedâncias.</p>' : ''}
    </section>
    <section class="fbox"><h2>Resultados</h2><ul class="sd-lista">${l.slice().reverse().map((x) => `<li class="sd-res">
      <span><b>${x.valor != null ? num(x.valor) : esc(x.valor_texto || '—')}</b> ${esc(x.unidade || '')}<br><small class="fmuted">${esc([dataBR(x.data) || 'sem data', exames.get(x.exame_id)?.laboratorio].filter(Boolean).join(' · '))}</small></span>
      <span class="sd-res-dir">${seloFaixa(faixa(x.valor, x.ref_min, x.ref_max))}${x.texto_referencia ? `<small class="fmuted">${esc(x.texto_referencia)}</small>` : ''}</span></li>`).join('')}</ul></section>`;
}

/** Linha do tempo com a faixa de referência (do exame mais recente) ao fundo. Só desenho. */
function grafico(pts, ult) {
  if (!pts.length) return '<p class="vazio">Sem valores numéricos para desenhar.</p>';
  const W = 320, H = 190, ml = 40, mr = 12, mt = 12, mb = 26;
  const t = pts.map((p) => new Date(`${p.data}T12:00:00`).getTime());
  const rmin = ult?.ref_min, rmax = ult?.ref_max;
  let lo = Math.min(...pts.map((p) => p.valor), rmin ?? Infinity), hi = Math.max(...pts.map((p) => p.valor), rmax ?? -Infinity);
  if (lo === hi) { lo -= Math.abs(lo) * 0.1 || 1; hi += Math.abs(hi) * 0.1 || 1; }
  const folga = (hi - lo) * 0.12; lo -= folga; hi += folga;
  const t0 = Math.min(...t), t1 = Math.max(...t);
  const X = (ti) => (t1 === t0 ? (ml + W - mr) / 2 : ml + ((ti - t0) / (t1 - t0)) * (W - ml - mr));
  const Y = (v) => mt + (1 - (v - lo) / (hi - lo)) * (H - mt - mb);
  let faixaSvg = '';
  if (rmin != null || rmax != null) {
    const y1 = Y(Math.min(rmax ?? hi, hi)), y2 = Y(Math.max(rmin ?? lo, lo));
    faixaSvg = `<rect x="${ml}" y="${y1.toFixed(1)}" width="${W - ml - mr}" height="${Math.max(0, y2 - y1).toFixed(1)}" class="sd-g-faixa"/>`;
  }
  const ticks = [lo + (hi - lo) * 0.1, (lo + hi) / 2, hi - (hi - lo) * 0.1];
  const linha = pts.map((p, i) => `${i ? 'L' : 'M'}${X(t[i]).toFixed(1)},${Y(p.valor).toFixed(1)}`).join(' ');
  return `<svg class="sd-grafico" viewBox="0 0 ${W} ${H}" role="img" aria-label="Evolução">
    ${faixaSvg}
    ${ticks.map((v) => `<line x1="${ml}" x2="${W - mr}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}" class="sd-g-grade"/><text x="${ml - 6}" y="${(Y(v) + 4).toFixed(1)}" text-anchor="end" class="sd-g-txt">${num(+v.toPrecision(3))}</text>`).join('')}
    <path d="${linha}" class="sd-g-linha"/>
    ${pts.map((p, i) => `<circle cx="${X(t[i]).toFixed(1)}" cy="${Y(p.valor).toFixed(1)}" r="4" class="sd-g-ponto${faixa(p.valor, p.ref_min, p.ref_max) === 'fora' ? ' fora' : ''}"><title>${dataBR(p.data)}: ${num(p.valor)}</title></circle>`).join('')}
    <text x="${ml}" y="${H - 6}" class="sd-g-txt">${dataCurta(pts[0].data)}</text>
    ${pts.length > 1 ? `<text x="${W - mr}" y="${H - 6}" text-anchor="end" class="sd-g-txt">${dataCurta(pts[pts.length - 1].data)}</text>` : ''}
  </svg>`;
}

// ---------- eventos ----------
export function acaoSaude(acao, b) {
  if (acao.startsWith('sb-')) return acaoSaudeB(acao, b);
  if (acao.startsWith('sc-')) return acaoSaudeC(acao, b);
  switch (acao) {
    case 'sd-pessoa':
      S.pessoaId = b.dataset.id; S.indSel = null;
      try { localStorage.setItem('lifeos:saude-pessoa', S.pessoaId); } catch { /* ok */ }
      S.ficha = null; S.itens = []; S.exames = []; S.inds = [];
      carregarSaude(); break;
    case 'sd-sub': S.sub = b.dataset.sub; S.indSel = null; C.render(); break;
    case 'sd-item-novo': abrirItem(b.dataset.cat, null); break;
    case 'sd-item': { const i = S.itens.find((x) => x.id === b.dataset.id); if (i) abrirItem(i.categoria, i); break; }
    case 'sd-obs': salvarObs(); break;
    case 'sd-foto': document.getElementById('sd-foto')?.click(); break;
    case 'sd-arq': document.getElementById('sd-arq')?.click(); break;
    case 'sd-exame': abrirExame(b.dataset.id); break;
    case 'sd-ind': S.indSel = b.dataset.nome; C.render(); window.scrollTo(0, 0); break;
    case 'sd-ind-voltar': S.indSel = null; C.render(); break;
    case 'sd-menu': abrirMenuSaude(); break;
    case 'sd-peso': abrirPeso(); break;
    case 'sd-pesos': abrirPesos(); break;
  }
}

// ---------- ligação com a agenda ----------
/** Abre na Saúde o registro de um item da agenda (consulta, remédio, retorno, vacina, prevenção). */
export async function abrirNaSaude(item, { registrar = false } = {}) {
  if (item.pessoa_id && item.pessoa_id !== S.pessoaId) {
    S.pessoaId = item.pessoa_id;
    try { localStorage.setItem('lifeos:saude-pessoa', S.pessoaId); } catch { /* ok */ }
  }
  S.sub = { consulta: 'consultas', retorno: 'consultas', medicamento: 'remedios', receita: 'remedios', vacina: 'vacinas', prevencao: 'prevencao' }[item.origem_tipo] || 'resumo';
  await carregarSaude();
  if (registrar && item.origem_tipo === 'consulta') {
    const c = S.consultas.find((x) => x.id === item.origem_id);
    if (c) return abrirRegistro(c);
  }
  abrirItemSaude(item.id, item);
}

// ---------- Dossiê, exportar e excluir ----------
function abrirMenuSaude() {
  const m = membroAtual();
  C.abrirFolha(`<div class="alca"></div><p class="menu-email">Prontuário de ${esc(m.apelido || m.nome)}</p>
    <button type="button" class="linha-menu" data-m="dossie">📄 Dossiê em PDF</button>
    <button type="button" class="linha-menu" data-m="exportar">⬇️ Exportar tudo (arquivos + dados)</button>
    <button type="button" class="linha-menu perigo" data-m="excluir">Excluir o prontuário inteiro</button>`, (folha) => {
    folha.addEventListener('click', (ev) => {
      const op = ev.target.closest('[data-m]')?.dataset.m;
      if (op === 'dossie') abrirDossie();
      if (op === 'exportar') { C.fecharFolha(); exportar(); }
      if (op === 'excluir') excluirProntuario();
    });
  });
}

function abrirDossie() {
  const nomes = [...series().keys()].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  const hoje = new Date();
  const ate = hoje.toISOString().slice(0, 10);
  const de = new Date(hoje.getFullYear() - 2, hoje.getMonth(), hoje.getDate()).toISOString().slice(0, 10);
  const SECOES = [['ficha', 'Ficha (tipo sanguíneo, condições, cirurgias, observações)'], ['alergias', 'Alergias'], ['medicamentos', 'Medicamentos em uso'],
    ['exames', 'Exames do período'], ['historico', 'Histórico familiar'], ['indicadores', 'Evolução dos indicadores escolhidos']];
  C.abrirFolha(`<form class="form-conf" novalidate><div class="alca"></div><h2 style="margin:0 0 10px">Dossiê em PDF</h2>
    <div class="sd-checks">${SECOES.map(([k, r]) => `<label><input type="checkbox" name="sec" value="${k}" checked> ${r}</label>`).join('')}</div>
    <div class="duas" style="margin-top:10px"><label class="campo"><span>De</span><input type="date" name="de" value="${de}"></label>
      <label class="campo"><span>Até</span><input type="date" name="ate" value="${ate}"></label></div>
    ${nomes.length ? `<h3>Indicadores no dossiê</h3><div class="sd-checks sd-checks-ind">${nomes.map((n) =>
      `<label><input type="checkbox" name="ind" value="${esc(n)}" checked> ${esc(n)}</label>`).join('')}</div>` : ''}
    <p class="fsub">Na próxima tela, escolha "Salvar como PDF" como destino da impressão.</p>
    <div class="acoes"><span></span><button type="submit" class="primario">Gerar dossiê</button></div></form>`, (folha) => {
    const f = folha.querySelector('form');
    f.addEventListener('submit', (ev) => {
      ev.preventDefault();
      const secs = new Set([...f.querySelectorAll('input[name="sec"]:checked')].map((i) => i.value));
      const inds = [...f.querySelectorAll('input[name="ind"]:checked')].map((i) => i.value);
      if (!secs.size) return C.toast('Escolha ao menos uma seção.');
      C.fecharFolha(true);
      imprimirDossie(secs, f.de.value || '0000-01-01', f.ate.value || '9999-12-31', inds);
    });
  });
}

function imprimirDossie(secs, de, ate, nomesInd) {
  const m = membroAtual(), f = S.ficha || {};
  const noPeriodo = (d) => d && d >= de && d <= ate;
  const lista = (cat) => S.itens.filter((i) => i.categoria === cat);
  const ul = (itens, vazio) => (itens.length ? `<ul>${itens.map((i) => `<li><b>${esc(i.nome)}</b>${metaItem(i) ? ` — ${esc(metaItem(i))}` : ''}</li>`).join('')}</ul>` : `<p class="dz-vazio">${vazio}</p>`);
  const agora = new Date();
  const geradoEm = `${String(agora.getDate()).padStart(2, '0')}/${String(agora.getMonth() + 1).padStart(2, '0')}/${agora.getFullYear()}`;
  let h = `<header class="dz-cab"><div><p class="dz-marca">Life OS · Dossiê de saúde</p><h1>${esc(m.nome)}</h1>
    <p>Período: ${dataBR(de)} a ${dataBR(ate)}${f.tipo_sanguineo && secs.has('ficha') ? ` · Tipo sanguíneo: <b>${esc(f.tipo_sanguineo)}</b>` : ''}${secs.has('ficha') && f.altura_cm ? ` · Altura: <b>${num(f.altura_cm)} cm</b>` : ''}${secs.has('ficha') && ultimoPeso() ? ` · Peso: <b>${num(ultimoPeso().peso_kg)} kg</b> (${dataBR(ultimoPeso().data)})` : ''}</p></div></header>`;
  if (secs.has('alergias')) h += `<section><h2>Alergias</h2>${ul(lista('alergia'), 'Nenhuma alergia registrada.')}</section>`;
  if (secs.has('medicamentos')) {
    const emUso = S.meds.filter((x) => x.status === 'em_uso');
    h += `<section><h2>Medicamentos em uso</h2>${emUso.length ? `<ul>${emUso.map((x) => `<li><b>${esc(x.nome)}</b>${[x.dose, x.horarios?.length ? x.horarios.join(', ') : '', x.uso_continuo ? 'uso contínuo' : x.fim ? `até ${dataBR(x.fim)}` : '', x.prescrito_por ? `prescrito por ${x.prescrito_por}` : ''].filter(Boolean).map((t) => ` — ${esc(t)}`).join('')}</li>`).join('')}</ul>` : '<p class="dz-vazio">Nenhum medicamento em uso.</p>'}</section>`;
  }
  if (secs.has('ficha')) {
    h += `<section><h2>Doenças e condições</h2>${ul(lista('condicao'), 'Nada registrado.')}</section>`;
    h += `<section><h2>Cirurgias e internações</h2>${ul(lista('cirurgia'), 'Nada registrado.')}</section>`;
    if (f.observacoes) h += `<section><h2>Observações</h2><p class="dz-pre">${esc(f.observacoes)}</p></section>`;
  }
  if (secs.has('historico')) h += `<section><h2>Histórico familiar</h2>${ul(lista('historico_familiar'), 'Nada registrado.')}</section>`;
  if (secs.has('exames')) {
    const ex = S.exames.filter((e) => e.status === 'conferido' && noPeriodo(e.data));
    h += `<section><h2>Exames do período</h2>${ex.length ? ex.map((e) => {
      const its = S.inds.filter((x) => x.exame_id === e.id);
      return `<div class="dz-exame"><h3>${esc(e.titulo)} <small>${esc([dataBR(e.data), e.laboratorio].filter(Boolean).join(' · '))}</small></h3>
        ${e.resumo ? `<p class="dz-pre">${esc(e.resumo)}</p>` : ''}
        ${its.length ? `<table><thead><tr><th>Indicador</th><th>Resultado</th><th>Referência do exame</th></tr></thead><tbody>${its.map((x) =>
          `<tr><td>${esc(x.nome_padronizado)}</td><td>${x.valor != null ? num(x.valor) : esc(x.valor_texto || '—')} ${esc(x.unidade || '')}${faixa(x.valor, x.ref_min, x.ref_max) === 'fora' ? ' <span class="dz-fora">fora da faixa</span>' : ''}</td><td>${esc(x.texto_referencia || '')}</td></tr>`).join('')}</tbody></table>` : ''}
      </div>`;
    }).join('') : '<p class="dz-vazio">Nenhum exame conferido no período.</p>'}</section>`;
  }
  if (secs.has('indicadores') && nomesInd.length) {
    const ser = series();
    h += `<section><h2>Evolução dos indicadores</h2>${nomesInd.map((n) => {
      const l = (ser.get(n) || []).filter((x) => noPeriodo(x.data));
      if (!l.length) return '';
      const ult = l[l.length - 1];
      const pts = l.filter((x) => x.valor != null && (x.unidade || '') === (ult.unidade || ''));
      return `<div class="dz-ind"><h3>${esc(n)}${ult.unidade ? ` <small>(${esc(ult.unidade)})</small>` : ''}</h3>
        ${pts.length > 1 ? grafico(pts, ult) : ''}
        <p class="dz-serie">${l.map((x) => `${dataBR(x.data)}: <b>${x.valor != null ? num(x.valor) : esc(x.valor_texto || '—')}</b>`).join(' · ')}</p></div>`;
    }).join('')}</section>`;
  }
  h += `<footer class="dz-rodape">Gerado pelo Life OS em ${geradoEm} — não substitui avaliação médica</footer>`;
  document.getElementById('impressao')?.remove();
  const div = document.createElement('div');
  div.id = 'impressao';
  div.innerHTML = h;
  document.body.append(div);
  document.body.classList.add('imprimindo');
  const fim = () => { document.body.classList.remove('imprimindo'); div.remove(); window.removeEventListener('afterprint', fim); };
  window.addEventListener('afterprint', fim);
  setTimeout(() => window.print(), 80);
}

async function carregarJSZip() {
  if (window.JSZip) return window.JSZip;
  await new Promise((ok, falha) => {
    const s = document.createElement('script');
    s.src = 'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js';
    s.onload = ok; s.onerror = falha;
    document.head.append(s);
  });
  return window.JSZip;
}

async function exportar() {
  const m = membroAtual();
  const avisar = folhaEspera('Preparando a exportação…');
  try {
    const JSZip = await carregarJSZip();
    const zip = new JSZip();
    const exportado_em = new Date().toISOString();
    zip.file('prontuario.json', JSON.stringify({
      exportado_em, pessoa: { nome: m.nome, apelido: m.apelido }, ficha: S.ficha, itens: S.itens, exames: S.exames, indicadores: S.inds,
      medicamentos: S.meds, consultas: S.consultas, convenios: S.convenios, medicos: S.medicos, medidas: S.medidas, prevencao: S.prevencao, vacinas: S.vacinas,
      agenda_saude: S.itensS.filter((i) => i.status !== 'cancelado'),
    }, null, 2));
    const seguro = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w.-]+/g, '-').replace(/-+/g, '-').slice(0, 60);
    const todos = [
      ...S.exames.flatMap((e) => (e.arquivos || []).map((a, i) => ({ pasta: `exames/${e.data || 'sem-data'}_${seguro(e.titulo)}`, a, i }))),
      ...S.consultas.flatMap((c) => (c.anexos || []).map((a, i) => ({ pasta: `consultas/${seguro(c.especialidade || 'consulta')}_${c.id.slice(0, 8)}`, a, i }))),
      ...S.meds.flatMap((x) => (x.receita || []).map((a, i) => ({ pasta: `receitas/${seguro(x.nome)}`, a, i }))),
      ...S.convenios.flatMap((c) => (c.carteirinha || []).map((a, i) => ({ pasta: `convenio/${seguro(c.operadora)}`, a, i }))),
    ];
    const vistos = new Set();
    let n = 0;
    for (const { pasta, a, i } of todos) {
      avisar(`Baixando arquivo ${++n} de ${todos.length}…`);
      if (vistos.has(`${pasta}|${a.caminho}`)) continue;
      vistos.add(`${pasta}|${a.caminho}`);
      const blob = await C.loja.saude.baixarArquivo(a.caminho);
      const ext = (a.caminho.split('.').pop() || 'bin');
      zip.file(`arquivos/${pasta}/${String(i + 1).padStart(2, '0')}.${ext}`, blob);
    }
    avisar('Compactando…');
    const arquivo = await zip.generateAsync({ type: 'blob' });
    const url = URL.createObjectURL(arquivo);
    const link = document.createElement('a');
    link.href = url; link.download = `prontuario-${seguro(m.apelido || m.nome)}-${exportado_em.slice(0, 10)}.zip`;
    document.body.append(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
    C.fecharFolha(); C.toast('Exportação pronta ✓');
  } catch {
    C.fecharFolha(); C.toast('Não consegui exportar. Verifique a internet e tente de novo.');
  }
}

async function excluirProntuario() {
  const m = membroAtual();
  const nome = m.apelido || m.nome;
  C.fecharFolha(true);
  if (!confirm(`Excluir TODO o prontuário de ${nome}?\n\nApaga ficha, listas, exames, indicadores e arquivos. Não dá para desfazer.\nDica: exporte antes, se quiser guardar uma cópia.`)) return;
  const digitado = prompt(`Para confirmar, digite o nome: ${nome}`);
  if ((digitado || '').trim().toLowerCase() !== nome.toLowerCase()) return C.toast('Nome diferente: nada foi excluído.');
  const avisar = folhaEspera('Excluindo o prontuário…');
  avisar('Excluindo o prontuário…');
  try {
    await C.loja.saude.excluirProntuario(m);
    C.fecharFolha(); C.toast(`Prontuário de ${nome} excluído`); carregarSaude();
  } catch {
    C.fecharFolha(); C.toast('A exclusão não terminou. Tente de novo para concluir.');
  }
}
async function salvarObs() {
  const t = document.getElementById('sd-obs');
  try { S.ficha = await C.loja.saude.salvarFicha(S.pessoaId, { observacoes: t.value.trim() || null }); C.toast('Observações salvas'); C.render(); }
  catch { C.toast('Não consegui salvar.'); }
}
async function aoMudar(ev) {
  if (mudancaSaudeB(ev)) return;
  const el = ev.target;
  if (el.id === 'sd-altura') {
    const v = el.value === '' ? null : lerNumero(el.value);
    if (v != null && (v < 30 || v > 250)) return C.toast('Altura em centímetros (ex.: 175).');
    try { S.ficha = await C.loja.saude.salvarFicha(S.pessoaId, { altura_cm: v }); C.toast('Altura salva'); C.render(); }
    catch { C.toast('Não consegui salvar.'); }
    return;
  }
  if (el.id === 'sd-sangue') {
    try { S.ficha = await C.loja.saude.salvarFicha(S.pessoaId, { tipo_sanguineo: el.value || null }); C.toast('Tipo sanguíneo salvo'); }
    catch { C.toast('Não consegui salvar.'); }
  }
  if (el.id === 'sd-foto' || el.id === 'sd-arq') {
    const arquivos = [...(el.files || [])];
    el.value = '';
    if (!arquivos.length) return;
    for (const f of arquivos) {
      try { S.pendentes.push(await prepararArquivo(f)); } catch (e) { C.toast(e.message); }
    }
    if (S.pendentes.length) abrirPendentes();
  }
}
function aoDigitar(ev) {
  if (ev.target.id !== 'sd-busca') return;
  S.busca = ev.target.value;
  const tmp = document.createElement('div'); tmp.innerHTML = telaIndicadores();
  const nova = tmp.querySelector('#sd-lista-ind'), atual = document.getElementById('sd-lista-ind');
  if (nova && atual) atual.replaceWith(nova);
}
