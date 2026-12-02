// Life OS — Saúde, Fase B: resumo, médicos, convênio, consultas e remédios.
// Fonte única de datas: o item da agenda (lifeos_itens). Aqui só o conteúdo.
// A IA de receita só transcreve; quem decide horários e salva é o usuário, na conferência.

let X; // { S, C, esc, dataBR, prepararArquivo, folhaEspera, carregarSaude, membroAtual }
import { icone } from './componentes.js';
export function initSaudeB(ctx) { X = ctx; }

const esc = (s) => X.esc(s);
const DIAS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
const pad = (n) => String(n).padStart(2, '0');
const hojeISO = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const somaDiasISO = (iso, n) => { const [y, m, d] = iso.split('-').map(Number); const t = new Date(y, m - 1, d + n); return `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}`; };
const somaMesesISO = (iso, n) => { const [y, m, d] = iso.split('-').map(Number); const t = new Date(y, m - 1 + n, d); return `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}`; };
function dataHora(iso, diaInteiro) {
  if (!iso) return 'sem data';
  const d = new Date(iso);
  const base = `${DIAS[d.getDay()]} ${pad(d.getDate())}/${pad(d.getMonth() + 1)}${d.getFullYear() !== new Date().getFullYear() ? `/${d.getFullYear()}` : ''}`;
  return diaInteiro ? base : `${base} · ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
const localISO = (data, hora) => new Date(`${data}T${hora || '00:00'}:00`).toISOString();
const soDigitos = (s) => String(s || '').replace(/\D/g, '');
const medico = (id) => X.S.medicos.find((m) => m.id === id);
const itemDaConsulta = (c) => X.S.itensS.find((i) => i.origem_tipo === 'consulta' && i.origem_id === c.id);
const nomeConsulta = (c) => medico(c.medico_id)?.nome || c.especialidade || 'Consulta';

// ---------- dados extras da Fase B ----------
export async function carregarB(p) {
  const s = X.C.loja.saude;
  const [medicos, convenios, consultas, meds, itensS] = await Promise.all([s.medicos(), s.convenios(p), s.consultas(p), s.medicamentos(p), s.itensSaude(p)]);
  Object.assign(X.S, { medicos, convenios, consultas, meds, itensS });
}

// ---------- Resumo ----------
export function telaResumo() {
  const S = X.S;
  const conv = S.convenios[0];
  let h = `<section class="fbox sb-cartao">${conv ? `
      <div class="sd-cab"><h2>${esc(conv.operadora)}${conv.plano ? ` <small class="fmuted">${esc(conv.plano)}</small>` : ''}</h2>
        <button type="button" class="pilula" data-acao="sb-conv" data-id="${esc(conv.id)}">Editar</button></div>
      ${conv.carteirinha_numero ? `<p class="sb-num">${esc(conv.carteirinha_numero)}</p>` : ''}
      <div class="sb-botoes">${conv.carteirinha?.length ? '<button type="button" class="primario" data-acao="sb-carteirinha">🪪 Carteirinha</button>' : ''}
        ${conv.carteirinha_numero ? '<button type="button" class="pilula" data-acao="sb-copiar">Copiar nº</button>' : ''}
        ${conv.telefone_central ? `<a class="pilula" href="tel:${soDigitos(conv.telefone_central)}">${icone('telefone')} Central</a>` : ''}</div>`
    : `<div class="sd-cab"><h2>Convênio</h2></div><p class="vazio">Nenhum convênio cadastrado.</p>
       <button type="button" class="pilula" data-acao="sb-conv">+ Cadastrar convênio</button>`}</section>`;

  const agora = new Date().toISOString();
  const proximos = S.itensS.filter((i) => i.status === 'pendente' && i.recorrencia === 'nenhuma' && i.inicio && i.inicio >= agora.slice(0, 10))
    .sort((a, b) => a.inicio.localeCompare(b.inicio)).slice(0, 6);
  h += `<section class="fbox"><div class="sd-cab"><h2>Próximos</h2><button type="button" class="pilula" data-acao="sb-agendar">+ Consulta</button></div>
    ${proximos.length ? `<ul class="sd-lista">${proximos.map((i) => `<li><button type="button" data-acao="sb-item" data-id="${esc(i.id)}">
      <span class="titulo">${esc(i.titulo)}</span><span class="meta">${esc(dataHora(i.inicio, i.dia_inteiro))}</span></button></li>`).join('')}</ul>`
      : '<p class="vazio">Nada marcado.</p>'}</section>`;

  const emUso = S.meds.filter((m) => m.status === 'em_uso');
  h += `<section class="fbox"><div class="sd-cab"><h2>Remédios em uso</h2><button type="button" class="pilula" data-acao="sb-med-novo">+ Remédio</button></div>
    ${emUso.length ? `<ul class="sd-lista">${emUso.map((m) => `<li><button type="button" data-acao="sb-med" data-id="${esc(m.id)}">
      <span class="titulo">💊 ${esc(m.nome)}${m.dose ? ` <small class="fmuted">${esc(m.dose)}</small>` : ''}</span>
      <span class="meta">${esc(m.horarios.length ? m.horarios.join(' · ') : 'sem horário definido')}</span></button></li>`).join('')}</ul>`
      : '<p class="vazio">Nenhum remédio em uso.</p>'}</section>`;
  return h;
}

// ---------- Consultas ----------
export function telaConsultas() {
  const S = X.S;
  const filtro = S.filtroMedico || '';
  const lista = S.consultas.filter((c) => !filtro || c.medico_id === filtro)
    .map((c) => ({ c, it: itemDaConsulta(c) }))
    .sort((a, b) => (b.it?.inicio || '').localeCompare(a.it?.inicio || ''));
  const agora = new Date().toISOString();
  const proximas = lista.filter(({ c, it }) => c.status === 'agendada' && it?.inicio >= agora).reverse();
  const passadas = lista.filter((x) => !proximas.includes(x));
  const linha = ({ c, it }) => {
    const pendente = c.status === 'agendada' && it?.inicio < agora;
    return `<li><button type="button" data-acao="sb-consulta" data-id="${esc(c.id)}">
      <span class="titulo">${icone('estetoscopio', 'ic-titulo')} ${esc(nomeConsulta(c))}${pendente ? ' <span class="sd-pend">registrar</span>' : ''}${c.status === 'cancelada' ? ' <small class="fmuted">cancelada</small>' : ''}</span>
      <span class="meta">${esc([dataHora(it?.inicio), medico(c.medico_id)?.especialidade || (medico(c.medico_id) ? '' : '')].filter(Boolean).join(' · '))}</span></button></li>`;
  };
  return `<section class="fbox"><div class="duas"><button type="button" class="primario" data-acao="sb-agendar">+ Agendar consulta</button>
      <button type="button" class="pilula sd-btn" data-acao="sb-medicos">${icone('pessoa')} Médicos</button></div>
      ${S.medicos.length ? `<select id="sb-filtro-medico" class="sb-filtro" aria-label="Filtrar por médico"><option value="">Todos os médicos</option>
        ${S.medicos.map((m) => `<option value="${esc(m.id)}"${filtro === m.id ? ' selected' : ''}>${esc(m.nome)}</option>`).join('')}</select>` : ''}</section>
    <section class="fbox"><h2>Próximas</h2>${proximas.length ? `<ul class="sd-lista">${proximas.map(linha).join('')}</ul>` : '<p class="vazio">Nenhuma consulta marcada.</p>'}</section>
    <section class="fbox"><h2>Histórico</h2>${passadas.length ? `<ul class="sd-lista v-lt">${passadas.map(linha).join('')}</ul>` : '<p class="vazio">Nada ainda.</p>'}</section>`;
}

function opcoesMedico(sel) {
  return `<option value="">— sem médico cadastrado —</option>${X.S.medicos.map((m) => `<option value="${esc(m.id)}"${sel === m.id ? ' selected' : ''}>${esc(m.nome)}${m.especialidade ? ` · ${esc(m.especialidade)}` : ''}</option>`).join('')}<option value="__novo">+ Novo médico…</option>`;
}

function abrirAgendar(consulta) {
  const it = consulta ? itemDaConsulta(consulta) : null;
  const ini = it?.inicio ? new Date(it.inicio) : null;
  const dataV = ini ? `${ini.getFullYear()}-${pad(ini.getMonth() + 1)}-${pad(ini.getDate())}` : '';
  const horaV = ini ? `${pad(ini.getHours())}:${pad(ini.getMinutes())}` : '';
  X.C.abrirFolha(`<form class="form-conf" novalidate><div class="alca"></div>
    <h2 style="margin:0 0 10px">${consulta ? 'Remarcar consulta' : `Agendar consulta · ${esc(X.membroAtual().apelido || '')}`}</h2>
    ${consulta ? '' : `<label class="campo"><span>Médico</span><select name="medico">${opcoesMedico('')}</select></label>
    <div class="sb-novo-medico" hidden><div class="duas"><label class="campo"><span>Nome</span><input name="novo_nome" placeholder="Ex.: Dra. Ana"></label>
      <label class="campo"><span>Especialidade</span><input name="novo_esp" placeholder="Ex.: Cardiologia"></label></div></div>
    <label class="campo sb-esp"><span>Especialidade (se não houver médico)</span><input name="especialidade" placeholder="Ex.: Dermatologia"></label>`}
    <div class="duas"><label class="campo"><span>Data</span><input type="date" name="data" value="${dataV}" required></label>
      <label class="campo"><span>Hora</span><input type="time" name="hora" value="${horaV}" required></label></div>
    ${consulta ? '' : `<label class="campo"><span>Lembrete</span><select name="lembrete"><option value="60">1 h antes</option><option value="120">2 h antes</option><option value="1440" selected>1 dia antes</option><option value="">Sem lembrete</option></select></label>
    <label class="sd-checks"><span><input type="checkbox" name="avisar"> Avisar os dois (Google Agenda de todos)</span></label>`}
    <div class="acoes"><span></span><button type="submit" class="primario">${consulta ? 'Salvar nova data' : 'Agendar'}</button></div></form>`, (folha) => {
    const f = folha.querySelector('form');
    f.medico?.addEventListener('change', () => {
      folha.querySelector('.sb-novo-medico').hidden = f.medico.value !== '__novo';
      folha.querySelector('.sb-esp').hidden = !!f.medico.value;
    });
    f.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      if (!f.data.value || !f.hora.value) return X.C.toast('Escolha data e hora.');
      const inicio = localISO(f.data.value, f.hora.value);
      try {
        if (consulta) {
          await X.C.loja.saude.remarcarConsulta(consulta.id, inicio);
        } else {
          let medicoId = f.medico.value || null, esp = f.especialidade.value.trim() || null;
          if (medicoId === '__novo') {
            if (!f.novo_nome.value.trim()) return X.C.toast('Escreva o nome do médico.');
            const novo = await X.C.loja.saude.salvarMedico({ nome: f.novo_nome.value.trim(), especialidade: f.novo_esp.value.trim() || null, atende: [X.S.pessoaId] });
            medicoId = novo.id; esp = novo.especialidade;
          } else if (medicoId) esp = medico(medicoId)?.especialidade || null;
          const m = medicoId ? (medico(medicoId)?.nome || f.novo_nome?.value.trim()) : esp;
          await X.C.loja.saude.agendarConsulta(X.membroAtual(), {
            medico_id: medicoId, especialidade: esp, titulo: `🩺 Consulta${m ? `: ${m}` : ''}`, inicio,
            lembrete_min: f.lembrete.value === '' ? null : Number(f.lembrete.value), avisar_todos: f.avisar.checked,
          });
        }
        X.C.fecharFolha(); X.C.toast(consulta ? 'Consulta remarcada' : 'Consulta agendada ✓'); await X.carregarSaude(); X.C.agendaMudou();
      } catch { X.C.toast('Não consegui salvar. Verifique a internet.'); }
    });
  });
}

export async function abrirConsulta(id) {
  const c = X.S.consultas.find((x) => x.id === id);
  if (!c) return;
  const it = itemDaConsulta(c);
  const med = medico(c.medico_id);
  X.C.abrirFolha(`<div class="alca"></div>
    <h2 style="margin:0">${icone('estetoscopio')} ${esc(nomeConsulta(c))}</h2>
    <p class="fsub" style="margin:4px 0 10px">${esc([dataHora(it?.inicio), med?.especialidade, { agendada: 'agendada', realizada: 'realizada', cancelada: 'cancelada' }[c.status]].filter(Boolean).join(' · '))}</p>
    ${med ? botoesContato(med) : ''}
    ${c.status === 'realizada' ? `
      ${c.informacoes ? `<h3>O que o médico informou</h3><p class="sd-resumo">${esc(c.informacoes)}</p>` : ''}
      ${c.orientacoes ? `<h3>Orientações</h3><p class="sd-resumo">${esc(c.orientacoes)}</p>` : ''}
      ${c.pedidos_exame ? `<h3>Pedidos de exame</h3><p class="sd-resumo">${esc(c.pedidos_exame)}</p>` : ''}
      ${c.retorno_data ? `<p><b>Retorno:</b> ${X.dataBR(c.retorno_data)}</p>` : ''}` : ''}
    ${(c.anexos || []).length ? `<div class="sd-arqs">${c.anexos.map((a, i) => `<button type="button" class="pilula" data-c="abrir" data-i="${i}">${a.tipo === 'application/pdf' ? '📄' : '🖼️'} Anexo ${i + 1}</button>`).join('')}</div>` : ''}
    <div class="acoes sd-acoes"><button type="button" class="perigo" data-c="${c.status === 'agendada' ? 'cancelar' : 'excluir'}">${c.status === 'agendada' ? 'Cancelar consulta' : 'Excluir'}</button>
      <span>${c.status === 'agendada' ? '<button type="button" class="pilula" data-c="remarcar">Remarcar</button> ' : ''}<button type="button" class="primario" data-c="registrar">${c.status === 'realizada' ? 'Editar registro' : 'Registrar consulta'}</button></span></div>`, (folha) => {
    folha.addEventListener('click', async (ev) => {
      const b = ev.target.closest('[data-c]'); if (!b) return;
      const op = b.dataset.c;
      if (op === 'abrir') abrirAnexo(c.anexos[+b.dataset.i]);
      if (op === 'remarcar') abrirAgendar(c);
      if (op === 'registrar') abrirRegistro(c);
      if (op === 'cancelar') {
        if (!confirm('Cancelar esta consulta? Ela sai da agenda e do Google Agenda.')) return;
        try { await X.C.loja.saude.salvarConsulta({ id: c.id, status: 'cancelada' }); X.C.fecharFolha(); X.C.toast('Consulta cancelada'); await X.carregarSaude(); X.C.agendaMudou(); }
        catch { X.C.toast('Não consegui cancelar.'); }
      }
      if (op === 'excluir') {
        if (!confirm('Excluir esta consulta e os anexos? Não dá para desfazer.')) return;
        try { await X.C.loja.saude.excluirConsulta(c); X.C.fecharFolha(); X.C.toast('Consulta excluída'); await X.carregarSaude(); X.C.agendaMudou(); }
        catch { X.C.toast('Não consegui excluir.'); }
      }
    });
  });
}

/** Registro pós-consulta: o que importa em poucos toques. Retorno → item na agenda (pelo banco). */
export function abrirRegistro(c) {
  const anexos = [...(c.anexos || [])];
  let novos = [];
  const hoje = hojeISO();
  X.C.abrirFolha(`<form class="form-conf" novalidate><div class="alca"></div>
    <h2 style="margin:0 0 10px">Registro · ${esc(nomeConsulta(c))}</h2>
    <label class="campo"><span>O que o médico informou</span><textarea name="informacoes" rows="3">${esc(c.informacoes || '')}</textarea></label>
    <label class="campo"><span>Orientações</span><textarea name="orientacoes" rows="3">${esc(c.orientacoes || '')}</textarea></label>
    <label class="campo"><span>Pedidos de exame</span><textarea name="pedidos_exame" rows="2">${esc(c.pedidos_exame || '')}</textarea></label>
    <label class="campo"><span>Retorno</span><input type="date" name="retorno" value="${esc(c.retorno_data || '')}"></label>
    <div class="sb-chips">${[['30 dias', 30, 'd'], ['3 meses', 3, 'm'], ['6 meses', 6, 'm'], ['1 ano', 12, 'm']].map(([r, n, u]) =>
      `<button type="button" class="pilula" data-r="${u}${n}">${r}</button>`).join('')}<button type="button" class="pilula" data-r="x">Sem retorno</button></div>
    <h3>Receitas e pedidos (foto ou PDF)</h3>
    <div class="sb-anexos"></div>
    <div class="duas"><label class="pilula sd-btn">${icone('camera')} Foto<input type="file" accept="image/*" capture="environment" hidden data-up></label>
      <label class="pilula sd-btn">${icone('documento')} Arquivo<input type="file" accept="application/pdf,image/*" multiple hidden data-up></label></div>
    <label class="sd-checks" style="margin-top:10px"><span><input type="checkbox" name="ler_receita"> Ler a receita com IA e cadastrar os remédios</span></label>
    <div class="acoes"><span></span><button type="submit" class="primario">Salvar registro</button></div></form>`, (folha) => {
    const f = folha.querySelector('form');
    const caixa = folha.querySelector('.sb-anexos');
    const desenhar = () => { caixa.innerHTML = [...anexos, ...novos].map((a, i) => `<div class="sd-pend-arq"><span>${a.tipo === 'application/pdf' ? '📄' : '🖼️'} ${esc(a.nome || `Anexo ${i + 1}`)}</span>${i >= anexos.length ? `<button type="button" class="icone" data-rm="${i - anexos.length}">×</button>` : ''}</div>`).join(''); };
    desenhar();
    let preparando = Promise.resolve();
    folha.addEventListener('change', (ev) => {
      if (!ev.target.matches('[data-up]')) return;
      const files = [...ev.target.files]; ev.target.value = '';
      preparando = preparando.then(async () => {
        for (const file of files) { try { novos.push(await X.prepararArquivo(file)); } catch (e) { X.C.toast(e.message); } }
        desenhar();
      });
    });
    folha.addEventListener('click', (ev) => {
      const rm = ev.target.closest('[data-rm]'); if (rm) { novos.splice(+rm.dataset.rm, 1); desenhar(); return; }
      const r = ev.target.closest('[data-r]'); if (!r) return;
      const v = r.dataset.r;
      const base = itemDaConsulta(c)?.inicio?.slice(0, 10) || hoje;
      f.retorno.value = v === 'x' ? '' : v[0] === 'd' ? somaDiasISO(base, +v.slice(1)) : somaMesesISO(base, +v.slice(1));
    });
    f.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      await preparando; // não perde anexo escolhido logo antes de salvar
      const avisar = X.folhaEspera('Salvando…');
      try {
        let enviados = [];
        if (novos.length) { avisar('Enviando anexos…'); enviados = await X.C.loja.saude.enviarAnexos(X.membroAtual(), 'consultas', novos); }
        const val = (n) => f.elements[n].value.trim() || null;
        await X.C.loja.saude.salvarConsulta({ id: c.id, status: 'realizada', informacoes: val('informacoes'), orientacoes: val('orientacoes'),
          pedidos_exame: val('pedidos_exame'), retorno_data: f.retorno.value || null, anexos: [...anexos, ...enviados] });
        const lerReceita = f.ler_receita.checked && enviados.length;
        await X.carregarSaude(); X.C.agendaMudou();
        if (lerReceita) await lerReceitaEConferir(enviados, medico(c.medico_id)?.nome || null, c.medico_id);
        else { X.C.fecharFolha(); X.C.toast('Consulta registrada ✓'); }
      } catch { X.C.fecharFolha(); X.C.toast('Não consegui salvar. Verifique a internet.'); }
    });
  });
}

// ---------- Médicos ----------
function botoesContato(m) {
  const tel = soDigitos(m.telefone), wa = soDigitos(m.whatsapp);
  const b = [];
  if (tel) b.push(`<a class="pilula" href="tel:${tel}">${icone('telefone')} Ligar</a>`);
  if (wa) b.push(`<a class="pilula" href="https://wa.me/${wa.length <= 11 ? `55${wa}` : wa}" target="_blank" rel="noopener">${icone('mensagem')} WhatsApp</a>`);
  if (m.endereco) b.push(`<a class="pilula" href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(m.endereco)}" target="_blank" rel="noopener">📍 Mapa</a>`);
  return b.length ? `<div class="sb-botoes">${b.join('')}</div>` : '';
}
function abrirMedicos() {
  const nomesPessoa = new Map(X.S.membros.map((p) => [p.id, p.apelido || p.nome]));
  X.C.abrirFolha(`<div class="alca"></div><div class="sd-cab"><h2 style="margin:0">Médicos da família</h2>
      <button type="button" class="mais" data-m="novo" aria-label="Novo médico">+</button></div>
    ${X.S.medicos.length ? X.S.medicos.map((m) => `<div class="sb-medico">
      <button type="button" class="sb-medico-nome" data-m="editar" data-id="${esc(m.id)}"><b>${esc(m.nome)}</b>
        <span class="meta">${esc([m.especialidade, (m.atende || []).map((i) => nomesPessoa.get(i)).filter(Boolean).join(' e '), (m.convenios || []).join(', ')].filter(Boolean).join(' · '))}</span></button>
      ${botoesContato(m)}</div>`).join('') : '<p class="vazio">Nenhum médico ainda.</p>'}`, (folha) => {
    folha.addEventListener('click', (ev) => {
      const b = ev.target.closest('[data-m]'); if (!b) return;
      abrirMedico(b.dataset.m === 'novo' ? null : medico(b.dataset.id));
    });
  });
}
function abrirMedico(m) {
  const v = m || { atende: [X.S.pessoaId] };
  X.C.abrirFolha(`<form class="form-conf" novalidate><div class="alca"></div><h2 style="margin:0 0 10px">${m ? 'Editar médico' : 'Novo médico'}</h2>
    <div class="duas"><label class="campo"><span>Nome</span><input name="nome" value="${esc(v.nome || '')}" placeholder="Ex.: Dra. Ana Souza"></label>
      <label class="campo"><span>Especialidade</span><input name="especialidade" value="${esc(v.especialidade || '')}" placeholder="Ex.: Cardiologia"></label></div>
    <div class="duas"><label class="campo"><span>Telefone</span><input name="telefone" inputmode="tel" value="${esc(v.telefone || '')}"></label>
      <label class="campo"><span>WhatsApp</span><input name="whatsapp" inputmode="tel" value="${esc(v.whatsapp || '')}"></label></div>
    <label class="campo"><span>Endereço</span><input name="endereco" value="${esc(v.endereco || '')}"></label>
    <label class="campo"><span>Convênios aceitos (separados por vírgula)</span><input name="convenios" value="${esc((v.convenios || []).join(', '))}"></label>
    <div class="campo"><span>Atende</span><div class="sd-checks">${X.S.membros.map((p) => `<label><input type="checkbox" name="atende" value="${esc(p.id)}"${(v.atende || []).includes(p.id) ? ' checked' : ''}> ${esc(p.apelido || p.nome)}</label>`).join('')}</div></div>
    <label class="campo"><span>Observações</span><textarea name="observacoes" rows="2">${esc(v.observacoes || '')}</textarea></label>
    <div class="acoes">${m ? '<button type="button" class="perigo" data-f="excluir">Excluir</button>' : '<span></span>'}<button type="submit" class="primario">Salvar</button></div></form>`, (folha) => {
    const f = folha.querySelector('form');
    f.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      if (!f.nome.value.trim()) return X.C.toast('Escreva o nome.');
      const val = (n) => f.elements[n].value.trim() || null;
      const row = { nome: f.nome.value.trim(), especialidade: val('especialidade'), telefone: val('telefone'), whatsapp: val('whatsapp'), endereco: val('endereco'),
        convenios: (f.convenios.value || '').split(',').map((s) => s.trim()).filter(Boolean),
        atende: [...f.querySelectorAll('input[name="atende"]:checked')].map((i) => i.value), observacoes: val('observacoes') };
      if (m) row.id = m.id;
      try { await X.C.loja.saude.salvarMedico(row); await X.carregarSaude(); abrirMedicos(); X.C.toast('Médico salvo'); }
      catch { X.C.toast('Não consegui salvar.'); }
    });
    f.addEventListener('click', async (ev) => {
      if (ev.target.closest('[data-f]')?.dataset.f !== 'excluir') return;
      if (!confirm(`Excluir ${m.nome}? As consultas continuam no histórico.`)) return;
      try { await X.C.loja.saude.excluirMedico(m.id); await X.carregarSaude(); abrirMedicos(); X.C.toast('Médico excluído'); }
      catch { X.C.toast('Não consegui excluir.'); }
    });
  });
}

// ---------- Convênio ----------
function abrirConvenio(c) {
  const v = c || {};
  let fotos = [];
  X.C.abrirFolha(`<form class="form-conf" novalidate><div class="alca"></div><h2 style="margin:0 0 10px">Convênio · ${esc(X.membroAtual().apelido || '')}</h2>
    <div class="duas"><label class="campo"><span>Operadora</span><input name="operadora" value="${esc(v.operadora || '')}" placeholder="Ex.: Unimed"></label>
      <label class="campo"><span>Plano</span><input name="plano" value="${esc(v.plano || '')}"></label></div>
    <label class="campo"><span>Nº da carteirinha</span><input name="carteirinha_numero" value="${esc(v.carteirinha_numero || '')}" inputmode="numeric"></label>
    <label class="campo"><span>Telefone da central</span><input name="telefone_central" value="${esc(v.telefone_central || '')}" inputmode="tel"></label>
    <label class="campo"><span>Reembolso e observações</span><textarea name="observacoes" rows="3">${esc(v.observacoes || '')}</textarea></label>
    <h3>Fotos da carteirinha ${v.carteirinha?.length ? `<small class="fmuted">(${v.carteirinha.length} salva${v.carteirinha.length > 1 ? 's' : ''}; novas substituem)</small>` : ''}</h3>
    <div class="sb-anexos"></div>
    <label class="pilula sd-btn">${icone('camera')} Frente e verso<input type="file" accept="image/*" multiple hidden data-up></label>
    <div class="acoes">${c ? '<button type="button" class="perigo" data-f="excluir">Excluir</button>' : '<span></span>'}<button type="submit" class="primario">Salvar</button></div></form>`, (folha) => {
    const f = folha.querySelector('form');
    const caixa = folha.querySelector('.sb-anexos');
    let preparando = Promise.resolve();
    folha.addEventListener('change', (ev) => {
      if (!ev.target.matches('[data-up]')) return;
      const files = [...ev.target.files].slice(0, 2); ev.target.value = '';
      preparando = preparando.then(async () => {
        for (const file of files) { try { fotos.push(await X.prepararArquivo(file)); } catch (e) { X.C.toast(e.message); } }
        fotos = fotos.slice(-2);
        caixa.innerHTML = fotos.map((a) => `<div class="sd-pend-arq">🖼️ ${esc(a.nome)}</div>`).join('');
      });
    });
    f.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      await preparando;
      if (!f.operadora.value.trim()) return X.C.toast('Escreva a operadora.');
      const val = (n) => f.elements[n].value.trim() || null;
      const row = { pessoa_id: X.S.pessoaId, operadora: f.operadora.value.trim(), plano: val('plano'), carteirinha_numero: val('carteirinha_numero'), telefone_central: val('telefone_central'), observacoes: val('observacoes') };
      if (c) row.id = c.id;
      try {
        if (fotos.length) row.carteirinha = await X.C.loja.saude.enviarAnexos(X.membroAtual(), 'convenio', fotos);
        await X.C.loja.saude.salvarConvenio(row);
        X.C.fecharFolha(); X.C.toast('Convênio salvo'); X.carregarSaude();
      } catch { X.C.toast('Não consegui salvar.'); }
    });
    f.addEventListener('click', async (ev) => {
      if (ev.target.closest('[data-f]')?.dataset.f !== 'excluir') return;
      if (!confirm('Excluir este convênio e as fotos da carteirinha?')) return;
      try { await X.C.loja.saude.excluirConvenio(c); X.C.fecharFolha(); X.C.toast('Convênio excluído'); X.carregarSaude(); }
      catch { X.C.toast('Não consegui excluir.'); }
    });
  });
}
async function abrirAnexo(a) {
  const janela = window.open('', '_blank');
  try {
    const url = await X.C.loja.saude.linkArquivo(a.caminho);
    if (!url) { janela?.close(); return X.C.toast('Arquivo indisponível na demonstração.'); }
    if (janela) janela.location = url; else location.href = url;
  } catch { janela?.close(); X.C.toast('Não consegui abrir o arquivo.'); }
}
async function verCarteirinha() {
  const c = X.S.convenios[0];
  const urls = [];
  for (const a of c.carteirinha || []) { try { urls.push(await X.C.loja.saude.linkArquivo(a.caminho)); } catch { /* segue */ } }
  X.C.abrirFolha(`<div class="alca"></div><h2 style="margin:0 0 6px">${esc(c.operadora)}</h2>
    ${c.carteirinha_numero ? `<p class="sb-num">${esc(c.carteirinha_numero)}</p>` : ''}
    <div class="sb-fotos">${urls.filter(Boolean).map((u) => `<img src="${esc(u)}" alt="Carteirinha">`).join('') || '<p class="vazio">Foto indisponível.</p>'}</div>`, () => {});
}

// ---------- Remédios ----------
export function telaRemedios() {
  const S = X.S;
  const emUso = S.meds.filter((m) => m.status === 'em_uso'), enc = S.meds.filter((m) => m.status !== 'em_uso');
  const hoje = hojeISO();
  const linha = (m) => {
    const fim = m.uso_continuo ? 'uso contínuo' : m.fim ? `até ${X.dataBR(m.fim)}` : '';
    const rec = m.receita_validade ? (m.receita_validade < hoje ? '⚠ receita vencida' : `receita até ${X.dataBR(m.receita_validade)}`) : '';
    return `<li><button type="button" data-acao="sb-med" data-id="${esc(m.id)}">
      <span class="titulo">💊 ${esc(m.nome)}${m.dose ? ` <small class="fmuted">${esc(m.dose)}</small>` : ''}${m.avisar_todos ? ' <small class="fmuted">· avisa os dois</small>' : ''}</span>
      <span class="meta">${esc([textoDias(m.dias_semana), m.horarios.length ? m.horarios.join(' · ') : 'sem horário', fim, rec].filter(Boolean).join(' · '))}</span></button></li>`;
  };
  return `<section class="fbox"><div class="duas"><button type="button" class="primario" data-acao="sb-med-novo">+ Remédio</button>
      <label class="pilula sd-btn">${icone('camera')} Ler receita<input type="file" accept="application/pdf,image/*" multiple hidden id="sb-receita"></label></div>
      <p class="fsub" style="margin:8px 0 0">A IA só transcreve a receita; você confere e escolhe os horários. Os lembretes vão para a agenda e o Google.</p></section>
    <section class="fbox"><h2>Em uso <span class="cont">${emUso.length}</span></h2>${emUso.length ? `<ul class="sd-lista">${emUso.map(linha).join('')}</ul>` : '<p class="vazio">Nenhum.</p>'}</section>
    ${enc.length ? `<details class="fbox sb-enc"><summary><h2 style="display:inline">Encerrados <span class="cont">${enc.length}</span></h2></summary><ul class="sd-lista">${enc.map(linha).join('')}</ul></details>` : ''}`;
}

const LETRAS = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];
/** Frequência: vazio = todo dia; senão, os dias da semana marcados (0 = domingo). */
const diasHtml = (dias, nome) => `<div class="sb-dias" role="group" aria-label="Dias da semana">${LETRAS.map((l, d) =>
  `<label title="${DIAS[d]}"><input type="checkbox" ${nome ? `name="${nome}"` : 'data-dia'} value="${d}"${dias.includes(d) ? ' checked' : ''}><span>${l}</span></label>`).join('')}</div>`;
const textoDias = (dias) => (!dias?.length ? '' : dias.length === 7 ? 'todo dia' : dias.slice().sort().map((d) => DIAS[d]).join(', '));

const horariosHtml = (lista) => `<div class="sb-horarios">${lista.map((h, i) => `<span class="sb-hora">${esc(h)}<button type="button" data-h="rm" data-i="${i}" aria-label="Remover ${esc(h)}">×</button></span>`).join('')}
  <input type="time" data-h="novo" aria-label="Adicionar horário"><button type="button" class="pilula" data-h="add">+ Horário</button></div>`;

function abrirRemedio(m) {
  const v = m || { inicio: hojeISO(), horarios: [], uso_continuo: false };
  let horarios = [...(v.horarios || [])];
  X.C.abrirFolha(`<form class="form-conf" novalidate><div class="alca"></div><h2 style="margin:0 0 10px">${m ? esc(m.nome) : `Novo remédio · ${esc(X.membroAtual().apelido || '')}`}</h2>
    <div class="duas"><label class="campo"><span>Nome</span><input name="nome" value="${esc(v.nome || '')}" placeholder="Ex.: Losartana"></label>
      <label class="campo"><span>Dose</span><input name="dose" value="${esc(v.dose || '')}" placeholder="Ex.: 50 mg, 1 comprimido"></label></div>
    <div class="campo"><span>Horários (lembretes)</span><div class="sb-h-caixa">${horariosHtml(horarios)}</div></div>
    <div class="campo"><span>Quando</span><div class="seg" role="radiogroup">
      <label><input type="radio" name="freq" value="dia"${(v.dias_semana || []).length ? '' : ' checked'}><span>Todo dia</span></label>
      <label><input type="radio" name="freq" value="semana"${(v.dias_semana || []).length ? ' checked' : ''}><span>Dias da semana</span></label></div>
      <div class="sb-dias-caixa"${(v.dias_semana || []).length ? '' : ' hidden'}>${diasHtml(v.dias_semana || [], 'dias')}</div></div>
    <div class="duas"><label class="campo"><span>Início</span><input type="date" name="inicio" value="${esc(v.inicio || hojeISO())}"></label>
      <label class="campo"><span>Fim</span><input type="date" name="fim" value="${esc(v.fim || '')}"${v.uso_continuo ? ' disabled' : ''}></label></div>
    <label class="sd-checks"><span><input type="checkbox" name="uso_continuo"${v.uso_continuo ? ' checked' : ''}> Uso contínuo</span></label>
    <div class="duas"><label class="campo"><span>Prescrito por</span><input name="prescrito_por" list="sb-medicos-dl" value="${esc(v.prescrito_por || '')}">
      <datalist id="sb-medicos-dl">${X.S.medicos.map((x) => `<option value="${esc(x.nome)}">`).join('')}</datalist></label>
      <label class="campo"><span>Validade da receita</span><input type="date" name="receita_validade" value="${esc(v.receita_validade || '')}"></label></div>
    <label class="campo"><span>Motivo</span><input name="motivo" value="${esc(v.motivo || '')}"></label>
    <label class="sd-checks"><span><input type="checkbox" name="avisar_todos"${v.avisar_todos ? ' checked' : ''}> Avisar os dois (Google Agenda de todos)</span></label>
    <div class="acoes">${m ? `<button type="button" class="perigo" data-f="${m.status === 'em_uso' ? 'suspender' : 'excluir'}">${m.status === 'em_uso' ? 'Suspender' : 'Excluir'}</button>` : '<span></span>'}
      <button type="submit" class="primario">Salvar</button></div></form>`, (folha) => {
    const f = folha.querySelector('form');
    const caixaH = folha.querySelector('.sb-h-caixa');
    f.uso_continuo.addEventListener('change', () => { f.fim.disabled = f.uso_continuo.checked; if (f.uso_continuo.checked) f.fim.value = ''; });
    f.querySelectorAll('input[name="freq"]').forEach((r) => r.addEventListener('change', () => { folha.querySelector('.sb-dias-caixa').hidden = f.freq.value !== 'semana'; }));
    caixaH.addEventListener('click', (ev) => {
      const b = ev.target.closest('[data-h]'); if (!b) return;
      if (b.dataset.h === 'rm') horarios.splice(+b.dataset.i, 1);
      if (b.dataset.h === 'add') { const t = caixaH.querySelector('[data-h="novo"]').value; if (!t) return X.C.toast('Escolha o horário.'); if (!horarios.includes(t)) horarios.push(t); }
      horarios.sort(); caixaH.innerHTML = horariosHtml(horarios);
    });
    f.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      if (!f.nome.value.trim()) return X.C.toast('Escreva o nome do remédio.');
      const pendente = caixaH.querySelector('[data-h="novo"]').value;
      if (pendente && !horarios.includes(pendente)) horarios.push(pendente);
      const val = (n) => f.elements[n].value.trim() || null;
      const dias = f.freq.value === 'semana' ? [...f.querySelectorAll('input[name="dias"]:checked')].map((i) => +i.value) : [];
      if (f.freq.value === 'semana' && !dias.length) return X.C.toast('Marque os dias da semana.');
      const row = { pessoa_id: X.S.pessoaId, nome: f.nome.value.trim(), dose: val('dose'), horarios: horarios.sort(), dias_semana: dias.length === 7 ? [] : dias, inicio: f.inicio.value || hojeISO(),
        fim: f.uso_continuo.checked ? null : val('fim'), uso_continuo: f.uso_continuo.checked, prescrito_por: val('prescrito_por'),
        receita_validade: val('receita_validade'), motivo: val('motivo'), avisar_todos: f.avisar_todos.checked };
      if (row.fim && row.fim < row.inicio) return X.C.toast('O fim não pode ser antes do início.');
      if (m) row.id = m.id;
      try { await X.C.loja.saude.salvarMedicamento(row); X.C.fecharFolha(); X.C.toast(horarios.length ? 'Salvo · lembretes na agenda' : 'Salvo'); await X.carregarSaude(); X.C.agendaMudou(); }
      catch { X.C.toast('Não consegui salvar.'); }
    });
    f.addEventListener('click', async (ev) => {
      const op = ev.target.closest('[data-f]')?.dataset.f; if (!op) return;
      if (op === 'suspender') {
        if (!confirm(`Suspender ${m.nome}? Os lembretes futuros saem da agenda e do Google; os passados ficam no histórico.`)) return;
        try { await X.C.loja.saude.salvarMedicamento({ id: m.id, status: 'encerrado', fim: m.fim && m.fim < hojeISO() ? m.fim : hojeISO(), uso_continuo: false }); X.C.fecharFolha(); X.C.toast('Remédio suspenso'); await X.carregarSaude(); X.C.agendaMudou(); }
        catch { X.C.toast('Não consegui suspender.'); }
      }
      if (op === 'excluir') {
        if (!confirm(`Excluir ${m.nome} do histórico?`)) return;
        try { await X.C.loja.saude.excluirMedicamento(m); X.C.fecharFolha(); X.C.toast('Excluído'); await X.carregarSaude(); X.C.agendaMudou(); }
        catch { X.C.toast('Não consegui excluir.'); }
      }
    });
  });
}

/** Receita: envia → IA transcreve → conferência → só então cria os remédios. */
export async function receitaDeArquivos(files) {
  const prontos = [];
  for (const f of files) { try { prontos.push(await X.prepararArquivo(f)); } catch (e) { X.C.toast(e.message); } }
  if (!prontos.length) return;
  const avisar = X.folhaEspera('Enviando a receita…');
  let enviados;
  try { enviados = await X.C.loja.saude.enviarAnexos(X.membroAtual(), 'receitas', prontos); }
  catch { X.C.fecharFolha(); return X.C.toast('Não consegui enviar. Verifique a internet.'); }
  avisar('Lendo a receita com IA…');
  await lerReceitaEConferir(enviados, null, null);
}
async function lerReceitaEConferir(anexos, medicoNome, medicoId) {
  X.folhaEspera('Lendo a receita com IA… leva de 10 a 40 segundos.');
  let dados = null;
  try { dados = (await X.C.loja.saude.lerReceitaIA(anexos)).dados; }
  catch (e) { X.C.toast(e.message || 'A leitura falhou. Cadastre à mão.'); }
  conferirReceita(dados, anexos, medicoNome, medicoId);
}
function conferirReceita(d, anexos, medicoNome, medicoId) {
  const hoje = hojeISO();
  const itens = (d?.medicamentos || []).map((x) => ({
    incluir: true, nome: [x.nome, x.concentracao].filter(Boolean).join(' '), dose: x.dose_texto || '', posologia: x.posologia_texto || '',
    duracao: x.duracao_texto || '', horarios: (x.horarios_impressos || []).filter((h) => /^\d{2}:\d{2}$/.test(h)), dias: [],
    uso_continuo: !!x.uso_continuo_impresso, legivel: x.legivel !== false, observacao: x.observacao || '',
  }));
  if (!itens.length) itens.push({ incluir: true, nome: '', dose: '', posologia: '', duracao: '', horarios: [], dias: [], uso_continuo: false, legivel: true, observacao: '' });
  const prescritor = medicoNome || d?.medico || '';
  const card = (x, i) => `<div class="sd-conf-ind${x.legivel ? '' : ' ilegivel'}" data-i="${i}">
    <label class="sd-checks"><span><input type="checkbox" data-k="incluir"${x.incluir ? ' checked' : ''}> Cadastrar este remédio</span></label>
    <div class="duas"><label class="campo"><span>Nome</span><input data-k="nome" value="${esc(x.nome)}"></label>
      <label class="campo"><span>Dose</span><input data-k="dose" value="${esc(x.dose)}"></label></div>
    ${x.posologia ? `<p class="sb-posologia"><small class="fmuted">Na receita:</small> ${esc(x.posologia)}${x.duracao && !x.posologia.includes(x.duracao) ? ` · ${esc(x.duracao)}` : ''}</p>` : ''}
    ${!x.legivel || x.observacao ? `<small class="sd-obs-ia">⚠ ${esc(x.observacao || 'Trecho ilegível: confira na receita.')}</small>` : ''}
    <div class="campo"><span>Horários que você vai seguir</span><div class="sb-h-caixa" data-hc="${i}">${horariosHtml(x.horarios)}</div></div>
    <div class="campo"><span>Dias da semana <small class="fmuted">(nenhum marcado = todo dia)</small></span><div data-dc="${i}">${diasHtml(x.dias, null)}</div></div>
    <div class="duas"><label class="campo"><span>Início</span><input type="date" data-k="inicio" value="${hoje}"></label>
      <label class="campo"><span>Fim</span><input type="date" data-k="fim"${x.uso_continuo ? ' disabled' : ''}></label></div>
    <label class="sd-checks"><span><input type="checkbox" data-k="uso_continuo"${x.uso_continuo ? ' checked' : ''}> Uso contínuo</span></label>
  </div>`;
  X.C.abrirFolha(`<form class="form-conf" novalidate><div class="alca"></div><h2 style="margin:0">Conferir receita</h2>
    <p class="fsub" style="margin:4px 0 10px"><b>Nada é salvo</b> até você confirmar. A IA só copiou o texto da receita; os horários são escolha sua, conforme a orientação médica.</p>
    ${(d?.avisos || []).length ? `<div class="ferro sd-aviso">${d.avisos.map((a) => `<div>⚠ ${esc(a)}</div>`).join('')}</div>` : ''}
    <div class="duas"><label class="campo"><span>Prescrito por</span><input name="prescritor" value="${esc(prescritor)}"></label>
      <label class="campo"><span>Validade da receita</span><input type="date" name="validade" value="${esc(d?.validade || '')}"></label></div>
    <div id="rc-itens">${itens.map(card).join('')}</div>
    <label class="sd-checks" style="margin-top:8px"><span><input type="checkbox" name="avisar"> Avisar os dois (Google Agenda de todos)</span></label>
    <div class="acoes"><button type="button" class="perigo" data-f="cancelar">Agora não</button><button type="submit" class="primario">Salvar remédios</button></div></form>`, (folha) => {
    const f = folha.querySelector('form');
    const caixa = folha.querySelector('#rc-itens');
    caixa.addEventListener('input', (ev) => { const el = ev.target.closest('[data-k]'); if (!el) return; const x = itens[+el.closest('[data-i]').dataset.i]; x[el.dataset.k] = el.type === 'checkbox' ? el.checked : el.value; });
    caixa.addEventListener('change', (ev) => {
      if (ev.target.matches('[data-dia]')) { // dias da semana de um remédio
        const dc = ev.target.closest('[data-dc]');
        itens[+dc.dataset.dc].dias = [...dc.querySelectorAll('[data-dia]:checked')].map((i) => +i.value);
        return;
      }
      const el = ev.target.closest('[data-k]'); if (!el) return;
      const card1 = el.closest('[data-i]'), x = itens[+card1.dataset.i];
      x[el.dataset.k] = el.type === 'checkbox' ? el.checked : el.value;
      if (el.dataset.k === 'uso_continuo') { const fim = card1.querySelector('[data-k="fim"]'); fim.disabled = el.checked; if (el.checked) { fim.value = ''; x.fim = ''; } }
    });
    caixa.addEventListener('click', (ev) => {
      const b = ev.target.closest('[data-h]'); if (!b || b.dataset.h === 'novo') return;
      const hc = b.closest('[data-hc]'), x = itens[+hc.dataset.hc];
      if (b.dataset.h === 'rm') x.horarios.splice(+b.dataset.i, 1);
      if (b.dataset.h === 'add') { const t = hc.querySelector('[data-h="novo"]').value; if (!t) return X.C.toast('Escolha o horário.'); if (!x.horarios.includes(t)) x.horarios.push(t); }
      x.horarios.sort(); hc.innerHTML = horariosHtml(x.horarios);
    });
    f.addEventListener('click', (ev) => { if (ev.target.closest('[data-f]')?.dataset.f === 'cancelar') { X.C.fecharFolha(); X.C.toast('Receita guardada nos anexos; nenhum remédio cadastrado.'); } });
    f.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      caixa.querySelectorAll('[data-hc]').forEach((hc) => { const t = hc.querySelector('[data-h="novo"]').value; const x = itens[+hc.dataset.hc]; if (t && !x.horarios.includes(t)) x.horarios.push(t); });
      const escolhidos = itens.filter((x) => x.incluir && x.nome.trim());
      if (!escolhidos.length) return X.C.toast('Marque pelo menos um remédio com nome.');
      const semHorario = escolhidos.filter((x) => !x.horarios.length).map((x) => x.nome);
      if (semHorario.length && !confirm(`Sem horário, não haverá lembrete para: ${semHorario.join(', ')}. Salvar assim?`)) return;
      try {
        for (const x of escolhidos) {
          await X.C.loja.saude.salvarMedicamento({
            pessoa_id: X.S.pessoaId, nome: x.nome.trim(), dose: x.dose.trim() || null, horarios: x.horarios.sort(), inicio: x.inicio || hoje,
            dias_semana: (x.dias || []).length === 7 ? [] : (x.dias || []),
            fim: x.uso_continuo ? null : (x.fim || null), uso_continuo: !!x.uso_continuo, prescrito_por: f.prescritor.value.trim() || null, medico_id: medicoId || null,
            receita: anexos, receita_validade: f.validade.value || null, avisar_todos: f.avisar.checked,
            observacao: x.posologia ? `Na receita: ${x.posologia}` : null,
          });
        }
        X.C.fecharFolha(); X.C.toast(`${escolhidos.length} remédio(s) salvo(s) ✓`); X.S.sub = 'remedios'; await X.carregarSaude(); X.C.agendaMudou();
      } catch { X.C.toast('Não consegui salvar. Verifique a internet.'); }
    });
  });
}

// ---------- ações ----------
export function acaoSaudeB(acao, b) {
  switch (acao) {
    case 'sb-conv': abrirConvenio(X.S.convenios.find((c) => c.id === b.dataset.id) || null); break;
    case 'sb-carteirinha': verCarteirinha(); break;
    case 'sb-copiar': navigator.clipboard?.writeText(X.S.convenios[0]?.carteirinha_numero || '').then(() => X.C.toast('Número copiado')); break;
    case 'sb-agendar': abrirAgendar(null); break;
    case 'sb-medicos': abrirMedicos(); break;
    case 'sb-consulta': abrirConsulta(b.dataset.id); break;
    case 'sb-med-novo': abrirRemedio(null); break;
    case 'sb-med': abrirRemedio(X.S.meds.find((m) => m.id === b.dataset.id)); break;
    case 'sb-item': abrirItemSaude(b.dataset.id); break;
  }
}
/** Abre o registro da Saúde que corresponde a um item da agenda. */
export function abrirItemSaude(itemId, itemDaAgenda) {
  const it = X.S.itensS.find((i) => i.id === itemId) || itemDaAgenda;
  if (!it) return;
  const id = String(it.origem_id || '').split('@')[0];
  if (it.origem_tipo === 'consulta' || it.origem_tipo === 'retorno') return abrirConsulta(id);
  if (it.origem_tipo === 'medicamento' || it.origem_tipo === 'receita') return abrirRemedio(X.S.meds.find((m) => m.id === id));
  return X.abrirOutro?.(it);
}
export function mudancaSaudeB(ev) {
  if (ev.target.id === 'sb-filtro-medico') { X.S.filtroMedico = ev.target.value; X.C.render(); return true; }
  if (ev.target.id === 'sb-receita') { const files = [...ev.target.files]; ev.target.value = ''; if (files.length) receitaDeArquivos(files); return true; }
  return false;
}
