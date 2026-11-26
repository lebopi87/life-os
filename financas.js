// Life OS — Finanças (dados do Ritmo, SOMENTE LEITURA).
// Todos os números já vêm calculados pelo Ritmo (função dadosLifeOS no Apps Script).
// Aqui só se formata e desenha: nada é recalculado.

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt2 = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmt0 = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: 0, maximumFractionDigits: 0 });
export const rs = (v) => fmt2.format(Number(v) || 0);
export const rs0 = (v) => fmt0.format(Number(v) || 0);
const pctTxt = (v) => `${Math.round((Number(v) || 0) * 100)}%`;
const mesCurto = (nome) => String(nome || '').split(' ')[0].toLowerCase();

/** Barra gasto/meta com a marca de "deveria estar". */
function barra(gasto, meta, deveria) {
  const p = meta > 0 ? Math.min(100, (gasto / meta) * 100) : (gasto > 0 ? 100 : 0);
  const marca = deveria != null && meta > 0 ? `<em style="left:${Math.min(100, (deveria / meta) * 100)}%"></em>` : '';
  return `<div class="fbar"><i class="${gasto > meta ? 'over' : ''}" style="width:${p}%"></i>${marca}</div>`;
}
const pillRitmo = (m) => `<span class="fpill ${m.situacao === 'acima' ? 'neg' : 'pos'}">${rs(m.diferenca)} ${m.situacao === 'acima' ? 'acima' : 'abaixo'} do ritmo</span>`;

// ---------- card compacto da tela Hoje ----------
export function cardHoje(fin) {
  if (!fin || fin.semAcesso) return '';
  const m = fin.dados?.mes;
  let corpo;
  if (fin.erro && !m) corpo = `<p class="fsub">${esc(fin.erro)}</p>`;
  else if (!m) corpo = '<p class="fsub">Buscando no Ritmo…</p>';
  else if (!m.existe) corpo = `<p class="fsub">Ainda não há aba de ${esc(m.nome)} no Ritmo.</p>`;
  else {
    corpo = `<div class="fcard-linha"><span class="fval"><b>${rs0(m.gasto)}</b> <span>/ ${rs0(m.meta)}</span></span>${pillRitmo(m)}</div>
      ${barra(m.gasto, m.meta, m.deveria)}`;
  }
  return `<section><button type="button" class="fcard" data-acao="abrir-fin" aria-label="Abrir finanças">
    <span class="fcard-topo"><span>Variável de ${esc(mesCurto(m?.nome) || 'mês')}</span><span class="fseta">Ritmo ›</span></span>
    ${corpo}</button></section>`;
}

// ---------- aba Finanças ----------
export function telaFinancas(fin) {
  const sub = fin.sub || 'mes';
  const seg = `<div class="seg fseg" role="tablist">
    <button type="button" role="tab" data-acao="fin-sub" data-sub="mes" aria-selected="${sub === 'mes'}">Mês</button>
    <button type="button" role="tab" data-acao="fin-sub" data-sub="renda" aria-selected="${sub === 'renda'}">Renda</button></div>`;
  let corpo;
  if (fin.semAcesso) corpo = '<p class="vazio">Esta conta não tem acesso às finanças.</p>';
  else if (!fin.dados) corpo = fin.erro ? erroBox(fin.erro) : '<p class="vazio">Buscando no Ritmo…</p>';
  else corpo = (fin.erro ? erroBox(fin.erro) : '') + (sub === 'mes' ? abaMes(fin.dados.mes) : abaRenda(fin.dados.fluxo));
  const quando = fin.dados?.geradoEm ? new Date(fin.dados.geradoEm).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : '';
  return `<header class="topo"><div><p class="sobre">Finanças · do Ritmo</p><h1>${sub === 'mes' ? 'Mês' : 'Renda'}</h1></div>
      <button class="icone${fin.carregando ? ' girando' : ''}" type="button" data-acao="fin-atualizar" aria-label="Atualizar">↻</button></header>
    ${seg}${corpo}
    <p class="nota-fin">${fin.carregando ? 'Atualizando…' : quando ? `Atualizado às ${quando}` : ''} · lançamentos só no Ritmo</p>`;
}
const erroBox = (msg) => `<p class="ferro">${esc(msg)}</p>`;

function abaMes(m) {
  if (!m?.existe) return `<p class="vazio">Ainda não há aba de ${esc(m?.nome || 'este mês')} no Ritmo.</p>`;
  let h = `<section class="fbox">
    <h2>Variável de ${esc(m.nome.toLowerCase())}</h2>
    <div class="fkpis"><div><small>Gasto</small><b>${rs(m.gasto)}</b></div><div><small>Meta</small><b>${rs(m.meta)}</b></div></div>
    ${barra(m.gasto, m.meta, m.deveria)}
    <div class="flinha"><span>Deveria estar em</span><b>${rs(m.deveria)}</b></div>
    <div class="flinha"><span>Situação</span>${pillRitmo(m)}</div>
  </section>`;
  h += `<section class="fbox"><h2>Por categoria</h2>${(m.categorias || []).map((c) => `
    <div class="fcat">
      <div class="fcat-topo"><span>${esc(c.icone)} ${esc(c.nome)}</span><span><b>${rs(c.gasto)}</b> <span class="fmuted">/ ${rs0(c.meta)}</span></span></div>
      ${barra(c.gasto, c.meta, c.deveria)}
      ${c.deveria != null ? `<div class="fcat-sub"><span>deveria estar em ${rs(c.deveria)}</span>${c.ritmo != null ? `<span class="${c.ritmo > 1 ? 'neg' : 'pos'}">${pctTxt(c.ritmo)} do ritmo</span>` : ''}</div>` : ''}
      <div class="fcat-sub"><span class="${c.saldoSemana < 0 ? 'neg' : ''}">semana ${rs(c.saldoSemana)}</span><span class="${c.saldoMes < 0 ? 'neg' : ''}">mês ${rs(c.saldoMes)}</span></div>
    </div>`).join('')}</section>`;
  return h;
}

// ---------- Para onde vai a renda ----------
const CORES = { fixos: 'var(--compromisso)', variaveis: 'var(--tarefa)', economia: 'var(--primaria)', livre: 'var(--texto-2)' };

function abaRenda(f) {
  if (!f?.chave) return '<p class="vazio">Ainda não há meses na planilha do Ritmo.</p>';
  const t = f.totais;
  const i = f.meses.findIndex((m) => m.chave === f.chave);
  const ant = f.meses[i - 1], prox = f.meses[i + 1];
  const opts = f.meses.map((m) => `<option value="${esc(m.chave)}"${m.chave === f.chave ? ' selected' : ''}>${esc(m.rotulo)}${m.atual ? ' · atual' : ''}</option>`).join('');
  let h = `<section class="fbox">
    <div class="fnav"><h2>${esc(f.nome)}</h2><div>
      <button type="button" class="icone" data-acao="fin-mes" data-mes="${esc(ant?.chave || '')}" ${ant ? '' : 'disabled'} aria-label="Mês anterior">‹</button>
      <select id="fin-sel" aria-label="Mês">${opts}</select>
      <button type="button" class="icone" data-acao="fin-mes" data-mes="${esc(prox?.chave || '')}" ${prox ? '' : 'disabled'} aria-label="Próximo mês">›</button></div></div>
    <div class="fkpis tres"><div><small>Renda total</small><b>${rs0(t.renda)}</b></div><div><small>Despesas</small><b>${rs0(t.despesas)}</b></div>
      <div><small>Sobra</small><b class="${t.sobra < 0 ? 'neg' : 'pos'}">${rs0(t.sobra)}</b></div></div>
    ${fluxoSvg(f)}
    ${t.saldoLivre < -0.005 ? `<p class="ferro">O planejado passa da renda em <b>${rs(-t.saldoLivre)}</b>.</p>` : ''}
    <p class="fsub">Valores planejados do mês, não gastos realizados.</p>
  </section>`;
  const grupo = (titulo, cor, itens) => {
    const pos = (itens || []).filter((x) => x.valor > 0.004).sort((a, b) => b.valor - a.valor);
    if (!pos.length) return '';
    return `<section class="fbox"><h2><i class="fdot" style="background:${cor}"></i>${titulo}</h2>${pos.map((x) =>
      `<div class="flinha"><span>${esc(x.nome)}</span><span><b>${rs(x.valor)}</b> <span class="fmuted">${t.renda > 0 ? pctTxt(x.valor / t.renda) : ''}</span></span></div>`).join('')}</section>`;
  };
  h += grupo('Custos fixos', CORES.fixos, f.fixos) + grupo('Custos variáveis (metas)', CORES.variaveis, f.variaveis) + grupo('Economia planejada', CORES.economia, f.economia);
  return h;
}

/** Fluxo em duas colunas: pessoas → custos fixos / variáveis / economia / saldo livre. Só desenho. */
function fluxoSvg(f) {
  const t = f.totais;
  const pessoas = (f.pessoas || []).filter((p) => p.valor > 0.004).sort((a, b) => b.valor - a.valor);
  const grupos = [
    { nome: 'Custos fixos', valor: t.fixos, cor: CORES.fixos },
    { nome: 'Custos variáveis', valor: t.variaveis, cor: CORES.variaveis },
    { nome: 'Economia planejada', valor: t.economia, cor: CORES.economia },
    { nome: 'Saldo livre', valor: Math.max(0, t.saldoLivre), cor: CORES.livre },
  ].filter((g) => g.valor > 0.004);
  const somaP = pessoas.reduce((s, p) => s + p.valor, 0), somaG = grupos.reduce((s, g) => s + g.valor, 0);
  if (!(somaP > 0) || !(somaG > 0)) return '';
  const W = 340, bw = 8, alt = 230, gap = 14, topo = 6;
  const escala = (alt - gap * (Math.max(pessoas.length, grupos.length) - 1)) / Math.max(somaP, somaG);
  let y = topo;
  const P = pessoas.map((p) => { const n = { ...p, y, h: p.valor * escala, sai: y }; y += n.h + gap; return n; });
  // centraliza a coluna menor
  const altP = y - gap - topo;
  y = topo;
  const G = grupos.map((g) => { const n = { ...g, y, h: g.valor * escala, chega: y }; y += n.h + gap; return n; });
  const altG = y - gap - topo, dif = Math.abs(altP - altG) / 2;
  for (const n of altP < altG ? P : G) { n.y += dif; n.sai = n.chega = n.y; }
  const H = Math.max(P.at(-1).y + P.at(-1).h, G.at(-1).y + G.at(-1).h) + topo;
  const x0 = bw, x1 = W - bw, mx = W / 2;
  const fitas = [];
  // cada pessoa se divide entre os grupos na proporção do planejado (só para desenhar as faixas)
  for (const p of P) for (const g of G) {
    const h = p.h * (g.valor / somaG);
    if (h < 0.3) continue;
    fitas.push(`<path d="M${x0},${p.sai} C${mx},${p.sai} ${mx},${g.chega} ${x1},${g.chega} L${x1},${g.chega + h} C${mx},${g.chega + h} ${mx},${p.sai + h} ${x0},${p.sai + h} Z" fill="${g.cor}" fill-opacity=".28"/>`);
    p.sai += h; g.chega += h;
  }
  const rotulo = (x, yy, h, anchor, nome, valor) => {
    const cy = yy + h / 2;
    return `<text x="${x}" y="${cy - 2}" text-anchor="${anchor}" class="fx-nome">${esc(nome)}</text><text x="${x}" y="${cy + 11}" text-anchor="${anchor}" class="fx-val">${rs0(valor)}</text>`;
  };
  return `<svg class="fxsvg" viewBox="0 0 ${W} ${H.toFixed(0)}" role="img" aria-label="Fluxo da renda de ${esc(f.nome)}">
    ${fitas.join('')}
    ${P.map((p) => `<rect x="0" y="${p.y}" width="${bw}" height="${Math.max(2, p.h)}" rx="2" fill="var(--primaria)"/>${rotulo(bw + 6, p.y, p.h, 'start', p.nome, p.valor)}`).join('')}
    ${G.map((g) => `<rect x="${x1}" y="${g.y}" width="${bw}" height="${Math.max(2, g.h)}" rx="2" fill="${g.cor}"/>${rotulo(x1 - 6, g.y, g.h, 'end', g.nome, g.valor)}`).join('')}
  </svg>`;
}
