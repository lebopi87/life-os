// Life OS — Saúde, Fase B: prevenção e vacinas.
// Prevenção: a periodicidade é SEMPRE definida pelo usuário (orientação médica). O app nunca inventa.
// "Próximo" é calculado pelo banco; a tarefa "Agendar X" (30 dias antes) também é criada pelo banco.

let X; // { S, C, esc, dataBR, prepararArquivo, folhaEspera, carregarSaude, membroAtual }
import { icone } from './componentes.js';
export function initSaudeC(ctx) { X = ctx; }

const esc = (s) => X.esc(s);
const pad = (n) => String(n).padStart(2, '0');
const hojeISO = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const diasAte = (iso) => { const [y, m, d] = iso.split('-').map(Number); const h = new Date(); return Math.round((new Date(y, m - 1, d) - new Date(h.getFullYear(), h.getMonth(), h.getDate())) / 86400000); };
const SUGESTOES = ['Exames de sangue', 'Check-up geral', 'Oftalmologista', 'Dentista', 'Dermatologista', 'Ginecologista', 'Urologista', 'Cardiologista', 'Mamografia', 'Papanicolau', 'Colonoscopia', 'Densitometria'];
const VACINAS = ['Influenza (gripe)', 'COVID-19', 'Hepatite B', 'Hepatite A', 'dT (difteria e tétano)', 'dTpa', 'Febre amarela', 'HPV', 'Tríplice viral', 'Pneumocócica', 'Meningocócica', 'Herpes zóster', 'Dengue'];
const GATILHOS = [['manual', 'Nada (atualizo à mão)'], ['exame_laboratorial', 'Exame laboratorial conferido'], ['exame_imagem', 'Exame de imagem conferido'], ['consulta_especialidade', 'Consulta de uma especialidade']];

export async function carregarC(p) {
  const [prevencao, vacinas] = await Promise.all([X.C.loja.saude.prevencao(p), X.C.loja.saude.vacinas(p)]);
  Object.assign(X.S, { prevencao, vacinas });
}

/** em_dia | vence (≤ 30 dias) | atrasado | planejar */
export function situacao(p) {
  if (!p.periodicidade_meses || !p.ultimo_realizado || !p.proximo) return 'planejar';
  const d = diasAte(p.proximo);
  if (d < 0) return 'atrasado';
  if (d <= 30) return 'vence';
  return 'em_dia';
}
const ROTULO = { em_dia: 'em dia', vence: 'vence em 30 dias', atrasado: 'atrasado', planejar: 'a planejar' };
const selo = (s) => `<span class="sc-sit ${s}">${ROTULO[s]}</span>`;

// ---------- Prevenção ----------
export function cardPrevencaoResumo() {
  const alertas = (X.S.prevencao || []).map((p) => ({ p, s: situacao(p) })).filter((x) => x.s === 'atrasado' || x.s === 'vence');
  if (!alertas.length) return '';
  return `<section class="fbox"><div class="sd-cab"><h2>Prevenção</h2><button type="button" class="pilula" data-acao="sd-sub" data-sub="prevencao">Ver tudo</button></div>
    <ul class="sd-lista">${alertas.map(({ p, s }) => `<li><button type="button" data-acao="sc-prev" data-id="${esc(p.id)}">
      <span class="titulo">${icone('escudo', 'ic-titulo')} ${esc(p.cuidado)} ${selo(s)}</span><span class="meta">${p.proximo ? `próximo: ${X.dataBR(p.proximo)}` : ''}</span></button></li>`).join('')}</ul></section>`;
}

export function telaPrevencao() {
  const ordem = { atrasado: 0, vence: 1, em_dia: 2, planejar: 3 };
  const lista = (X.S.prevencao || []).map((p) => ({ p, s: situacao(p) })).sort((a, b) => ordem[a.s] - ordem[b.s] || a.p.cuidado.localeCompare(b.p.cuidado, 'pt-BR'));
  return `<section class="fbox"><button type="button" class="primario" data-acao="sc-prev-novo" style="width:100%">+ Cuidado de prevenção</button>
      <p class="fsub" style="margin:8px 0 0">A periodicidade é a que o seu médico orientou; o app nunca define sozinho. 30 dias antes do vencimento aparece a tarefa "Agendar" na agenda.</p></section>
    <section class="fbox">${lista.length ? `<ul class="sd-lista">${lista.map(({ p, s }) => `<li><button type="button" data-acao="sc-prev" data-id="${esc(p.id)}">
      <span class="titulo">${icone('escudo', 'ic-titulo')} ${esc(p.cuidado)} ${selo(s)}</span>
      <span class="meta">${esc([p.periodicidade_meses ? `a cada ${p.periodicidade_meses} ${p.periodicidade_meses === 1 ? 'mês' : 'meses'}` : 'sem periodicidade',
        p.ultimo_realizado ? `último: ${X.dataBR(p.ultimo_realizado)}` : 'nunca registrado', p.proximo ? `próximo: ${X.dataBR(p.proximo)}` : '',
        p.orientado_por ? `orientado por ${p.orientado_por}` : ''].filter(Boolean).join(' · '))}</span></button></li>`).join('')}</ul>`
      : '<p class="vazio">Nenhum cuidado cadastrado.</p>'}</section>`;
}

function abrirPrevencao(p) {
  const v = p || { gatilho_tipo: 'manual' };
  const especialidades = [...new Set(X.S.medicos.map((m) => m.especialidade).filter(Boolean))];
  X.C.abrirFolha(`<form class="form-conf" novalidate><div class="alca"></div><h2 style="margin:0 0 10px">${p ? esc(p.cuidado) : `Novo cuidado · ${esc(X.membroAtual().apelido || '')}`}</h2>
    <label class="campo"><span>Cuidado</span><input name="cuidado" list="sc-sug" value="${esc(v.cuidado || '')}" placeholder="Ex.: Exames de sangue">
      <datalist id="sc-sug">${SUGESTOES.map((s) => `<option value="${s}">`).join('')}</datalist></label>
    <div class="duas"><label class="campo"><span>A cada (meses)</span><input name="periodicidade" type="number" min="1" max="120" inputmode="numeric" value="${esc(v.periodicidade_meses ?? '')}" placeholder="vazio = a planejar"></label>
      <label class="campo"><span>Orientado por</span><input name="orientado_por" list="sc-med" value="${esc(v.orientado_por || '')}">
        <datalist id="sc-med">${X.S.medicos.map((m) => `<option value="${esc(m.nome)}">`).join('')}</datalist></label></div>
    <label class="campo"><span>Último realizado</span><input type="date" name="ultimo" value="${esc(v.ultimo_realizado || '')}"></label>
    <label class="campo"><span>Atualizar sozinho quando eu registrar…</span><select name="gatilho">${GATILHOS.map(([k, r]) => `<option value="${k}"${v.gatilho_tipo === k ? ' selected' : ''}>${r}</option>`).join('')}</select></label>
    <label class="campo sc-esp"${v.gatilho_tipo === 'consulta_especialidade' ? '' : ' hidden'}><span>Especialidade da consulta</span><input name="especialidade" list="sc-esps" value="${esc(v.gatilho_valor || '')}" placeholder="Ex.: Oftalmologia">
      <datalist id="sc-esps">${especialidades.map((e) => `<option value="${esc(e)}">`).join('')}</datalist></label>
    <label class="campo"><span>Observação</span><input name="observacao" value="${esc(v.observacao || '')}"></label>
    <div class="acoes">${p ? '<button type="button" class="perigo" data-f="excluir">Excluir</button>' : '<span></span>'}
      <span class="sd-acoes" style="display:flex;gap:8px">${p ? '<button type="button" class="pilula" data-f="hoje">Feito hoje</button>' : ''}<button type="submit" class="primario">Salvar</button></span></div></form>`, (folha) => {
    const f = folha.querySelector('form');
    f.gatilho.addEventListener('change', () => { folha.querySelector('.sc-esp').hidden = f.gatilho.value !== 'consulta_especialidade'; });
    const salvar = async (extra = {}) => {
      if (!f.cuidado.value.trim()) return X.C.toast('Escreva o cuidado.');
      const per = f.periodicidade.value ? parseInt(f.periodicidade.value, 10) : null;
      if (per != null && !(per > 0)) return X.C.toast('A periodicidade precisa ser um número de meses.');
      if (f.gatilho.value === 'consulta_especialidade' && !f.especialidade.value.trim()) return X.C.toast('Informe a especialidade.');
      const row = { pessoa_id: X.S.pessoaId, cuidado: f.cuidado.value.trim(), periodicidade_meses: per, orientado_por: f.orientado_por.value.trim() || null,
        ultimo_realizado: f.ultimo.value || null, gatilho_tipo: f.gatilho.value,
        gatilho_valor: f.gatilho.value === 'consulta_especialidade' ? f.especialidade.value.trim() : null, observacao: f.observacao.value.trim() || null, ...extra };
      if (p) row.id = p.id;
      try { await X.C.loja.saude.salvarPrevencao(row); X.C.fecharFolha(); X.C.toast('Salvo'); await X.carregarSaude(); X.C.agendaMudou(); }
      catch { X.C.toast('Não consegui salvar.'); }
    };
    f.addEventListener('submit', (ev) => { ev.preventDefault(); salvar(); });
    f.addEventListener('click', async (ev) => {
      const op = ev.target.closest('[data-f]')?.dataset.f; if (!op) return;
      if (op === 'hoje') salvar({ ultimo_realizado: hojeISO() });
      if (op === 'excluir') {
        if (!confirm(`Excluir "${p.cuidado}"? A tarefa na agenda também sai.`)) return;
        try { await X.C.loja.saude.excluirPrevencao(p.id); X.C.fecharFolha(); X.C.toast('Excluído'); await X.carregarSaude(); X.C.agendaMudou(); }
        catch { X.C.toast('Não consegui excluir.'); }
      }
    });
  });
}

// ---------- Vacinas ----------
export function telaVacinas() {
  const lista = X.S.vacinas || [];
  const hoje = hojeISO();
  return `<section class="fbox"><button type="button" class="primario" data-acao="sc-vac-novo" style="width:100%">+ Vacina</button></section>
    <section class="fbox">${lista.length ? `<ul class="sd-lista">${lista.map((v) => `<li><button type="button" data-acao="sc-vac" data-id="${esc(v.id)}">
      <span class="titulo">${icone('seringa', 'ic-titulo')} ${esc(v.vacina)}${v.dose ? ` <small class="fmuted">${esc(v.dose)}</small>` : ''}${v.comprovante?.length ? ' <small class="fmuted">· comprovante</small>' : ''}</span>
      <span class="meta">${esc([v.data ? X.dataBR(v.data) : 'sem data', v.local, v.proxima_dose ? `${v.proxima_dose < hoje ? '⚠ ' : ''}próxima: ${X.dataBR(v.proxima_dose)}` : ''].filter(Boolean).join(' · '))}</span></button></li>`).join('')}</ul>`
      : '<p class="vazio">Nenhuma vacina registrada.</p>'}</section>`;
}

function abrirVacina(v0) {
  const v = v0 || { data: hojeISO() };
  let fotos = [];
  X.C.abrirFolha(`<form class="form-conf" novalidate><div class="alca"></div><h2 style="margin:0 0 10px">${v0 ? esc(v0.vacina) : `Nova vacina · ${esc(X.membroAtual().apelido || '')}`}</h2>
    <div class="duas"><label class="campo"><span>Vacina</span><input name="vacina" list="sc-vacs" value="${esc(v.vacina || '')}" placeholder="Ex.: Influenza">
      <datalist id="sc-vacs">${VACINAS.map((s) => `<option value="${s}">`).join('')}</datalist></label>
      <label class="campo"><span>Dose</span><input name="dose" list="sc-doses" value="${esc(v.dose || '')}" placeholder="Ex.: 1ª dose">
      <datalist id="sc-doses">${['1ª dose', '2ª dose', '3ª dose', 'Reforço', 'Dose única', 'Dose anual'].map((s) => `<option value="${s}">`).join('')}</datalist></label></div>
    <div class="duas"><label class="campo"><span>Data</span><input type="date" name="data" value="${esc(v.data || '')}"></label>
      <label class="campo"><span>Próxima dose</span><input type="date" name="proxima" value="${esc(v.proxima_dose || '')}"></label></div>
    <div class="duas"><label class="campo"><span>Local</span><input name="local" value="${esc(v.local || '')}"></label>
      <label class="campo"><span>Lote (opcional)</span><input name="lote" value="${esc(v.lote || '')}"></label></div>
    <label class="campo"><span>Observação</span><input name="observacao" value="${esc(v.observacao || '')}"></label>
    <h3>Comprovante ${v.comprovante?.length ? `<button type="button" class="pilula" data-f="ver">Ver foto</button>` : ''}</h3>
    <div class="sb-anexos"></div>
    <label class="pilula sd-btn">📷 Foto do comprovante<input type="file" accept="image/*,application/pdf" hidden data-up></label>
    <p class="fsub">A próxima dose vira item na agenda (e no Google Agenda).</p>
    <div class="acoes">${v0 ? '<button type="button" class="perigo" data-f="excluir">Excluir</button>' : '<span></span>'}<button type="submit" class="primario">Salvar</button></div></form>`, (folha) => {
    const f = folha.querySelector('form');
    let preparando = Promise.resolve();
    folha.addEventListener('change', (ev) => {
      if (!ev.target.matches('[data-up]')) return;
      const files = [...ev.target.files].slice(0, 1); ev.target.value = '';
      preparando = preparando.then(async () => {
        fotos = [];
        for (const file of files) { try { fotos.push(await X.prepararArquivo(file)); } catch (e) { X.C.toast(e.message); } }
        folha.querySelector('.sb-anexos').innerHTML = fotos.map((a) => `<div class="sd-pend-arq">🖼️ ${esc(a.nome)}</div>`).join('');
      });
    });
    f.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      await preparando;
      if (!f.vacina.value.trim()) return X.C.toast('Escreva a vacina.');
      const val = (n) => f.elements[n].value.trim() || null;
      const row = { pessoa_id: X.S.pessoaId, vacina: f.vacina.value.trim(), dose: val('dose'), data: val('data'), proxima_dose: val('proxima'),
        local: val('local'), lote: val('lote'), observacao: val('observacao') };
      if (v0) row.id = v0.id;
      try {
        if (fotos.length) row.comprovante = await X.C.loja.saude.enviarAnexos(X.membroAtual(), 'vacinas', fotos);
        await X.C.loja.saude.salvarVacina(row);
        X.C.fecharFolha(); X.C.toast('Vacina salva'); await X.carregarSaude(); X.C.agendaMudou();
      } catch { X.C.toast('Não consegui salvar.'); }
    });
    f.addEventListener('click', async (ev) => {
      const op = ev.target.closest('[data-f]')?.dataset.f; if (!op) return;
      if (op === 'ver') {
        const janela = window.open('', '_blank');
        try { const url = await X.C.loja.saude.linkArquivo(v0.comprovante[0].caminho); if (!url) { janela?.close(); return X.C.toast('Indisponível na demonstração.'); } if (janela) janela.location = url; else location.href = url; }
        catch { janela?.close(); X.C.toast('Não consegui abrir.'); }
      }
      if (op === 'excluir') {
        if (!confirm(`Excluir o registro de ${v0.vacina}? O lembrete da próxima dose também sai.`)) return;
        try { await X.C.loja.saude.excluirVacina(v0); X.C.fecharFolha(); X.C.toast('Excluído'); await X.carregarSaude(); X.C.agendaMudou(); }
        catch { X.C.toast('Não consegui excluir.'); }
      }
    });
  });
}

// ---------- ações e ligação com a agenda ----------
export function acaoSaudeC(acao, b) {
  switch (acao) {
    case 'sc-prev-novo': abrirPrevencao(null); break;
    case 'sc-prev': abrirPrevencao((X.S.prevencao || []).find((p) => p.id === b.dataset.id)); break;
    case 'sc-vac-novo': abrirVacina(null); break;
    case 'sc-vac': abrirVacina((X.S.vacinas || []).find((v) => v.id === b.dataset.id)); break;
  }
}
/** Abre o registro de prevenção ou vacina que corresponde a um item da agenda. */
export function abrirOutroItem(it) {
  if (it.origem_tipo === 'prevencao') return abrirPrevencao((X.S.prevencao || []).find((p) => p.id === it.origem_id));
  if (it.origem_tipo === 'vacina') return abrirVacina((X.S.vacinas || []).find((v) => v.id === it.origem_id));
}
