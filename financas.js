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

import { anel, cabCard, barraFina, visualNovo, LISTRAS_TOPO } from './componentes.js';
import { corpoMissoes } from './missoes.js';

/** cartão de Finanças no Hoje, visual novo: anel gasto × meta, barra com a marca de "deveria estar". */
export function cardHojeV2(fin) {
  if (!fin || fin.semAcesso) return '';
  const m = fin.dados?.mes;
  let corpo;
  if (fin.erro && !m) corpo = `<p class="vh-sub">${esc(fin.erro)}</p>`;
  else if (!m) corpo = '<p class="vh-sub">Buscando no Ritmo…</p>';
  else if (!m.existe) corpo = `<p class="vh-sub">Ainda não há aba de ${esc(m.nome)} no Ritmo.</p>`;
  else {
    const pct = m.meta > 0 ? (m.gasto / m.meta) * 100 : 0, acima = m.situacao === 'acima';
    corpo = `<div class="vh-num">${anel(pct, `<span data-contar="${Math.round(pct)}" data-fmt="pct">${Math.round(pct)}%</span>`, { sub: 'da meta', alerta: m.gasto > m.meta, rotulo: `${Math.round(pct)}% da meta gastos` })}
      <div class="vh-num-txt"><span class="grande"><span data-contar="${Math.round(m.gasto)}" data-fmt="brl0">${rs0(m.gasto)}</span> <small>/ ${rs0(m.meta)}</small></span>
        <span class="vh-selo ${acima ? 'neg' : 'pos'}">${rs(m.diferenca)} ${acima ? 'acima' : 'abaixo'} do ritmo</span></div></div>
      <div style="margin-top:12px">${barraFina(pct, { marca: m.meta > 0 ? (m.deveria / m.meta) * 100 : null, tom: m.gasto > m.meta ? 'coral' : '' })}</div>
      <p class="vh-sub" style="margin:6px 0 0">A marca na barra é onde o gasto deveria estar hoje.</p>`;
  }
  return `<section><button type="button" class="v-card vh-card-botao" data-acao="abrir-fin" aria-label="Abrir finanças">
    ${cabCard('carteira', 'verde', `Variável de ${esc(mesCurto(m?.nome) || 'mês')}`, { extra: '<span class="v-link">Ritmo ›</span>' })}${corpo}</button></section>`;
}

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
    <button type="button" role="tab" data-acao="fin-sub" data-sub="renda" aria-selected="${sub === 'renda'}">Renda</button>
    <button type="button" role="tab" data-acao="fin-sub" data-sub="missoes" aria-selected="${sub === 'missoes'}">Missões</button></div>`;
  // Missões: pontos ☀️ dos projetos (não dependem do acesso ao Ritmo)
  if (sub === 'missoes') return `${LISTRAS_TOPO}<header class="topo"><div><p class="sobre">Finanças · pontos ☀️</p><h1>Missões</h1></div>
      <button class="icone" type="button" data-acao="ms-nova" aria-label="Nova missão">+</button></header>
    ${seg}${corpoMissoes()}`;
  let corpo;
  if (fin.semAcesso) corpo = '<p class="vazio">Esta conta não tem acesso às finanças.</p>';
  else if (!fin.dados) corpo = fin.erro ? erroBox(fin.erro) : '<p class="vazio">Buscando no Ritmo…</p>';
  else corpo = (fin.erro ? erroBox(fin.erro) : '') + (sub === 'mes' ? abaMes(fin.dados.mes) : abaRenda(fin.dados.fluxo));
  const quando = fin.dados?.geradoEm ? new Date(fin.dados.geradoEm).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : '';
  return `${LISTRAS_TOPO}<header class="topo"><div><p class="sobre">Finanças · do Ritmo</p><h1>${sub === 'mes' ? 'Mês' : 'Renda'}</h1></div>
      <button class="icone${fin.carregando ? ' girando' : ''}" type="button" data-acao="fin-atualizar" aria-label="Atualizar">↻</button></header>
    ${seg}${corpo}
    <p class="nota-fin">${fin.carregando ? 'Atualizando…' : quando ? `Atualizado às ${quando}` : ''} · lançamentos só no Ritmo</p>`;
}
const erroBox = (msg) => `<p class="ferro">${esc(msg)}</p>`;

function abaMes(m) {
  if (!m?.existe) return `<p class="vazio">Ainda não há aba de ${esc(m?.nome || 'este mês')} no Ritmo.</p>`;
  let h = `<section class="fbox">
    <h2>Variável de ${esc(m.nome.toLowerCase())}</h2>
    ${visualNovo() ? `<div class="vh-num" style="margin-bottom:12px">${anel(m.meta > 0 ? (m.gasto / m.meta) * 100 : 0, `${m.meta > 0 ? Math.round((m.gasto / m.meta) * 100) : 0}%`, { sub: 'da meta', alerta: m.gasto > m.meta, tam: 88 })}
      <div class="fkpis" style="margin:0;flex:1"><div><small>Gasto</small><b>${rs(m.gasto)}</b></div><div><small>Meta</small><b>${rs(m.meta)}</b></div></div></div>`
    : `<div class="fkpis"><div><small>Gasto</small><b>${rs(m.gasto)}</b></div><div><small>Meta</small><b>${rs(m.meta)}</b></div></div>`}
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
// cores do gráfico "para onde vai a renda": variáveis próprias (o tema define), com as antigas como reserva
const CORES = { fixos: 'var(--fin-fixos, var(--compromisso))', variaveis: 'var(--fin-variaveis, var(--tarefa))', economia: 'var(--fin-economia, var(--primaria))', livre: 'var(--fin-livre, var(--texto-2))' };

function abaRenda(f) {
  if (!f?.chave) return '<p class="vazio">Ainda não há meses na planilha do Ritmo.</p>';
  const t = f.totais;
  const i = f.meses.findIndex((m) => m.chave === f.chave);
  const ant = f.meses[i - 1], prox = f.meses[i + 1];
  const opts = f.meses.map((m) => `<option value="${esc(m.chave)}"${m.chave === f.chave ? ' selected' : ''}>${esc(m.rotulo)}${m.atual ? ' · atual' : ''}</option>`).join('');
  return `<section class="fbox">
    <div class="fnav"><h2>${esc(f.nome)}</h2><div>
      <button type="button" class="icone" data-acao="fin-mes" data-mes="${esc(ant?.chave || '')}" ${ant ? '' : 'disabled'} aria-label="Mês anterior">‹</button>
      <select id="fin-sel" aria-label="Mês">${opts}</select>
      <button type="button" class="icone" data-acao="fin-mes" data-mes="${esc(prox?.chave || '')}" ${prox ? '' : 'disabled'} aria-label="Próximo mês">›</button></div></div>
    <div class="fkpis tres"><div><small>Renda total</small><b>${rs0(t.renda)}</b></div><div><small>Despesas</small><b>${rs0(t.despesas)}</b></div>
      <div><small>Sobra</small><b class="${t.sobra < 0 ? 'neg' : 'pos'}">${rs0(t.sobra)}</b></div></div>
    ${fluxoSvg(f)}
    ${t.saldoLivre < -0.005 ? `<p class="ferro">O planejado passa da renda em <b>${rs(-t.saldoLivre)}</b>.</p>` : ''}
    <p class="fsub">Valores planejados do mês, não gastos realizados. Itens com valor zero ficam de fora; a largura das faixas é proporcional ao valor.</p>
  </section>`;
}

/**
 * "Para onde vai a renda" em três níveis, como no Ritmo:
 * renda familiar (pessoas empilhadas) → custos fixos / variáveis / economia / saldo livre → cada item.
 * As faixas da renda seguem a ordem do empilhamento (sem cruzar). Só desenho: os valores vêm prontos.
 */
function fluxoSvg(f) {
  const t = f.totais;
  const pos = (a) => (a || []).filter((x) => x.valor > 0.004).sort((a, b) => b.valor - a.valor);
  const pessoas = pos(f.pessoas);
  const grupos = [
    { nome: 'Custos fixos', valor: t.fixos, cor: CORES.fixos, itens: pos(f.fixos) },
    { nome: 'Custos variáveis', valor: t.variaveis, cor: CORES.variaveis, itens: pos(f.variaveis) },
    { nome: 'Economia planejada', valor: t.economia, cor: CORES.economia, itens: [], fim: true },
    { nome: 'Saldo livre previsto', valor: Math.max(0, t.saldoLivre), cor: CORES.livre, itens: [], fim: true },
  ].filter((g) => g.valor > 0.004);
  const R = t.renda, base = Math.max(R, grupos.reduce((s, g) => s + g.valor, 0));
  if (!(base > 0) || !pessoas.length) return '';

  const larg = typeof window !== 'undefined' ? window.innerWidth - 66 : 340;
  const W = Math.round(Math.max(300, Math.min(560, larg)));
  const bw = 5, x0 = 0, x1 = Math.round(W * 0.29), x2 = Math.round(W * 0.49), xl = x2 + bw + 7;
  const k = 300 / base, SLOT = 19, topo = 34, cabGrupo = 30;
  const pct = (v) => (R > 0 ? `${((v / R) * 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%` : '');
  const maxNome = Math.max(8, Math.floor((W - xl - 58) / 6.2));
  const corta = (s) => (s.length > maxNome ? `${s.slice(0, maxNome - 1)}…` : s);
  const fitas = [], barras = [], textos = [];
  const fita = (xa, ya, xb, yb, h, cor, op) => {
    const mx = (xa + xb) / 2;
    fitas.push(`<path d="M${xa},${ya.toFixed(1)} C${mx},${ya.toFixed(1)} ${mx},${yb.toFixed(1)} ${xb},${yb.toFixed(1)} L${xb},${(yb + h).toFixed(1)} C${mx},${(yb + h).toFixed(1)} ${mx},${(ya + h).toFixed(1)} ${xa},${(ya + h).toFixed(1)} Z" fill="${cor}" fill-opacity="${op}"/>`);
  };
  const barra = (x, y, h, cor) => barras.push(`<rect x="${x}" y="${y.toFixed(1)}" width="${bw}" height="${Math.max(1.5, h).toFixed(1)}" rx="1.5" fill="${cor}"/>`);
  const texto = (x, y, s, cls, anchor = 'start') => textos.push(`<text x="${x}" y="${y.toFixed(1)}" class="${cls}" text-anchor="${anchor}">${esc(s)}</text>`);

  // ---- coluna 2 (grupos) e coluna 3 (itens)
  let y = topo;
  for (const g of grupos) {
    if (!g.fim) y += cabGrupo; // nome do grupo vai em cima da barra
    g.y = y; g.h = g.valor * k;
    barra(x1, g.y, g.h, g.cor);
    if (g.fim) {
      texto(x1 + bw + 7, g.y + Math.max(g.h, 2) / 2 - 1, g.nome, 'fx-nome');
      texto(x1 + bw + 7, g.y + Math.max(g.h, 2) / 2 + 12, `${rs(g.valor)} · ${pct(g.valor)}`, 'fx-val');
      y = g.y + Math.max(g.h, 26) + 14;
      continue;
    }
    // título acima da barra, avançando sobre a coluna de itens (que só começa na altura da barra)
    texto(x1, g.y - 18, g.nome, 'fx-nome');
    texto(x1, g.y - 6, `${rs(g.valor)} · ${pct(g.valor)}`, 'fx-val');
    let ySai = g.y, yi = g.y;
    for (const it of g.itens) {
      const h = it.valor * k;
      barra(x2, yi, h, g.cor);
      fita(x1 + bw, ySai, x2, yi, h, g.cor, 0.45);
      const cy = yi + Math.max(h, 1.5) / 2 + 4;
      texto(xl, cy, corta(it.nome), 'fx-item');
      texto(W, cy, rs0(it.valor), 'fx-val', 'end');
      ySai += h; yi += Math.max(h + 4, SLOT); // respiro entre os itens, como no Ritmo
    }
    y = Math.max(g.y + g.h, yi) + 16;
  }
  const H = y + 4;

  // ---- coluna 1 (renda familiar: pessoas empilhadas) e as faixas até os grupos, em ordem
  texto(0, 12, 'Renda familiar', 'fx-nome');
  texto(0, 25, `${rs(R)} · 100%`, 'fx-val');
  let acc = 0;
  for (const p of pessoas) {
    const a = acc, b = acc + p.valor; acc = b;
    const yp = topo + a * k, hp = p.valor * k;
    barra(x0, yp, hp, 'var(--fin-renda, var(--primaria))');
    let ga = 0;
    for (const g of grupos) {
      const c = ga, d = ga + g.valor; ga = d;
      const ini = Math.max(a, c), fim = Math.min(b, d);
      if (fim - ini > 0.004) fita(x0 + bw, topo + ini * k, x1, g.y + (ini - c) * k, (fim - ini) * k, g.cor, 0.35);
    }
    texto(bw + 7, yp + hp / 2 - 1, p.nome, 'fx-nome');
    texto(bw + 7, yp + hp / 2 + 12, rs0(p.valor), 'fx-val');
  }

  return `<svg class="fxsvg" viewBox="0 0 ${W} ${Math.round(H)}" style="max-width:${W}px" role="img" aria-label="Para onde vai a renda de ${esc(f.nome)}">
    ${fitas.join('')}${barras.join('')}${textos.join('')}</svg>`;
}
