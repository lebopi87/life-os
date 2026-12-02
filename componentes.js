// Life OS — componentes visuais do visual novo (só desenho: nada de dados nem regras aqui).

/** visual novo ligado? (padrão; o antigo pelo menu ou ?visual=antigo) */
export const visualNovo = () => document.documentElement.dataset.visual === 'novo';
/** as 4 listras do topo das telas principais (só aparecem nas telas já no tema) */
export const LISTRAS_TOPO = '<div class="sol-listras cima" aria-hidden="true"><i></i><i></i><i></i><i></i></div>';
/** celebração (meta batida): o sol nasce atrás do texto, sobre as listras. anima = só na primeira vez que aparece */
export const festaSol = (texto, anima) => `<div class="sol-festa${anima ? ' anima' : ''}" role="status"><span class="sol-festa-sol" aria-hidden="true"></span><p>${texto}</p></div>`;
/** tema "Pôr do sol" ligado? (padrão; o visual anterior pelo menu ou ?tema=nenhum) */
export const temaSol = () => document.documentElement.dataset.tema === 'sol';

const reduzir = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const FMT = {
  brl0: new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 }),
  int: new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 }),
};
/** números contam do zero até o valor (só na abertura; respeita "reduzir movimento"). O texto final é o original. */
export function contarNumeros(raiz, ms = 900) {
  if (reduzir()) return;
  for (const el of raiz.querySelectorAll('[data-contar]')) {
    const alvo = Number(el.dataset.contar), final = el.textContent, fmt = el.dataset.fmt || 'int';
    if (!Number.isFinite(alvo) || alvo === 0) continue;
    const ini = performance.now();
    const passo = (t) => {
      if (!el.isConnected) return;
      const p = Math.min(1, (t - ini) / ms), e = 1 - (1 - p) ** 4;
      if (p >= 1) { el.textContent = final; return; }
      const v = Math.round(alvo * e);
      el.textContent = fmt === 'pct' ? `${v}%` : (FMT[fmt] || FMT.int).format(v);
      requestAnimationFrame(passo);
    };
    requestAnimationFrame(passo);
  }
}

// Ícones de linha (24×24, traço fino, cor do texto).
const P = {
  sol: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M4.6 4.6 6 6M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4 6 18M18 6l1.4-1.4"/>',
  calendario: '<rect x="3.5" y="5" width="17" height="15.5" rx="3.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
  carrinho: '<path d="M3 4h2.2l2.1 10.1a2 2 0 0 0 2 1.6h7.5a2 2 0 0 0 1.9-1.4L20.5 8H6.2"/><circle cx="10" cy="19.6" r="1.3"/><circle cx="17" cy="19.6" r="1.3"/>',
  alvo: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="1"/>',
  carteira: '<rect x="3" y="6.5" width="18" height="13" rx="3.5"/><path d="M6.5 6.5V6a2.5 2.5 0 0 1 2.5-2.5h7.5M15.5 13h2.5"/>',
  coracao: '<path d="M12 20s-7.2-4.4-8.7-9.1A4.7 4.7 0 0 1 12 6.8a4.7 4.7 0 0 1 8.7 4.1C19.2 15.6 12 20 12 20Z"/>',
  pata: '<circle cx="6.6" cy="10" r="1.7"/><circle cx="10" cy="6.4" r="1.7"/><circle cx="14" cy="6.4" r="1.7"/><circle cx="17.4" cy="10" r="1.7"/><path d="M12 11.5c-2.6 0-5.2 2.8-5.2 5.3 0 1.6 1.4 2.6 3 2.2.9-.2 1.4-.6 2.2-.6s1.3.4 2.2.6c1.6.4 3-.6 3-2.2 0-2.5-2.6-5.3-5.2-5.3Z"/>',
  mais: '<path d="M12 5.5v13M5.5 12h13"/>',
  relogio: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  alerta: '<path d="M10.3 4.3 2.9 17.2A2 2 0 0 0 4.6 20h14.8a2 2 0 0 0 1.7-2.8L13.7 4.3a2 2 0 0 0-3.4 0Z"/><path d="M12 9.5v4M12 16.8v.2"/>',
  lista: '<path d="M9 6.5h11M9 12h11M9 17.5h11"/><path d="m3.8 6.4 1.2 1.2 2-2.2M3.8 11.9l1.2 1.2 2-2.2M3.8 17.4l1.2 1.2 2-2.2"/>',
  repetir: '<path d="M4 12a8 8 0 0 1 13.7-5.6L20 8.5M20 4v4.5h-4.5M20 12a8 8 0 0 1-13.7 5.6L4 15.5M4 20v-4.5h4.5"/>',
  mais_h: '<circle cx="5.5" cy="12" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="18.5" cy="12" r="1.2"/>',
  seta: '<path d="m9 6 6 6-6 6"/>',
  seringa: '<path d="m18 2.5 3.5 3.5M16 4.5 19.5 8M6.6 14l3.4 3.4"/><path d="M18 6 9 15l-3.2.6.6-3.2 9-9"/><path d="m6 18-3.5 3.5"/>',
  capsula: '<rect x="2.8" y="8.3" width="18.4" height="7.4" rx="3.7" transform="rotate(-45 12 12)"/><path d="m8.6 8.6 6.8 6.8"/>',
  escudo: '<path d="M12 3 4.5 6v5.5c0 4.6 3.2 8.2 7.5 9.5 4.3-1.3 7.5-4.9 7.5-9.5V6L12 3Z"/>',
  curativo: '<rect x="2.6" y="8.2" width="18.8" height="7.6" rx="3.8" transform="rotate(-45 12 12)"/><path d="M10.6 10.6h.01M13.4 13.4h.01M10.6 13.4h.01M13.4 10.6h.01"/>',
  balanca: '<rect x="3.5" y="3.5" width="17" height="17" rx="4.5"/><path d="M8 9.8a5.6 5.6 0 0 1 8 0l-2.2 2.4h-3.6Z"/>',
  estetoscopio: '<path d="M5 3v5a4.5 4.5 0 0 0 9 0V3"/><path d="M9.5 12.5V15a4.5 4.5 0 0 0 9 0v-2.3"/><circle cx="18.5" cy="10.5" r="2.1"/>',
  telefone: '<path d="M5.2 3.8h3.3l1.6 4.1-2.1 1.4a11.4 11.4 0 0 0 6.7 6.7l1.4-2.1 4.1 1.6v3.3a2 2 0 0 1-2.2 2A16.5 16.5 0 0 1 3.2 6a2 2 0 0 1 2-2.2Z"/>',
  mensagem: '<path d="M4 19.5V6.5A2.5 2.5 0 0 1 6.5 4h11A2.5 2.5 0 0 1 20 6.5v8a2.5 2.5 0 0 1-2.5 2.5H8.2Z"/>',
  local: '<path d="M12 21s-6.5-5.7-6.5-11a6.5 6.5 0 0 1 13 0c0 5.3-6.5 11-6.5 11Z"/><circle cx="12" cy="10" r="2.3"/>',
  camera: '<path d="M4 8.5A2.5 2.5 0 0 1 6.5 6h1.8l1.4-2h4.6l1.4 2h1.8A2.5 2.5 0 0 1 20 8.5v8a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 16.5Z"/><circle cx="12" cy="12.5" r="3.3"/>',
  documento: '<path d="M7 3h6.5L18 7.5V19a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z"/><path d="M13 3v5h5M8.5 13h7M8.5 16.5h5"/>',
  clipe: '<path d="m20 11.5-7.8 7.8a5 5 0 0 1-7-7l8-8a3.3 3.3 0 0 1 4.7 4.7l-7.9 7.9a1.7 1.7 0 0 1-2.4-2.4l7.2-7.2"/>',
  moedas: '<ellipse cx="12" cy="6.5" rx="7" ry="3"/><path d="M5 6.5v5c0 1.7 3.1 3 7 3s7-1.3 7-3v-5M5 11.5v5c0 1.7 3.1 3 7 3s7-1.3 7-3v-5"/>',
  evolucao: '<path d="M4 19.5h16"/><path d="m5.5 15 4-4.2 3 3 6-6.3"/><path d="M14.8 7.5h3.7v3.7"/>',
  pessoa: '<circle cx="12" cy="8" r="3.6"/><path d="M5 20.2a7 7 0 0 1 14 0"/>',
};
export const icone = (nome, cls = '') => `<svg class="ic ${cls}" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${P[nome] || ''}</svg>`;
/** ícone dentro do quadradinho claro arredondado; tom: azul, verde, coral, ciano, violeta, ambar */
export const quadradinho = (nome, tom = 'azul') => `<span class="v-qd v-${tom}">${icone(nome)}</span>`;

/** degradê azul → violeta usado por anéis e barras (um só no documento) */
export const DEFS = `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>
  <linearGradient id="v-grad" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="var(--v-a1)"/><stop offset="1" stop-color="var(--v-a2)"/></linearGradient></defs></svg>`;

/**
 * Medidor em anel com o texto no centro.
 * pct 0..100 (passa de 100 mostra cheio e muda de cor se `alerta`), centro/sub: textos do meio.
 */
export function anel(pct, centro, { sub = '', tam = 76, alerta = false, rotulo = '' } = {}) {
  const r = 30, c = 2 * Math.PI * r, p = Math.max(0, Math.min(100, Number(pct) || 0));
  return `<span class="v-anel${alerta ? ' alerta' : ''}" style="--tam:${tam}px" role="img" aria-label="${rotulo || `${Math.round(p)}%`}">
    <svg viewBox="0 0 76 76"><circle cx="38" cy="38" r="${r}" class="v-anel-trilho"/>
      ${p > 0 ? `<circle cx="38" cy="38" r="${r}" class="v-anel-valor" stroke-dasharray="${((p / 100) * c).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 38 38)"/>` : ''}</svg>
    <span class="v-anel-txt"><b>${centro}</b>${sub ? `<small>${sub}</small>` : ''}</span></span>`;
}

/** linha suave (sparkline) de uma série de números */
export function sparkline(valores, { w = 120, h = 40 } = {}) {
  const v = valores.map(Number).filter((x) => Number.isFinite(x));
  if (v.length < 2) return '';
  let lo = Math.min(...v), hi = Math.max(...v); if (lo === hi) { lo -= 1; hi += 1; }
  const X = (i) => 3 + (i / (v.length - 1)) * (w - 6), Y = (y) => 4 + (1 - (y - lo) / (hi - lo)) * (h - 8);
  // curva suave (Catmull-Rom → Bézier)
  const pts = v.map((y, i) => [X(i), Y(y)]);
  let d = `M${pts[0][0].toFixed(1)},${pts[0][1].toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] || pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] || p2;
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6], c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += ` C${c1[0].toFixed(1)},${c1[1].toFixed(1)} ${c2[0].toFixed(1)},${c2[1].toFixed(1)} ${p2[0].toFixed(1)},${p2[1].toFixed(1)}`;
  }
  const [ux, uy] = pts[pts.length - 1];
  return `<svg class="v-spark" viewBox="0 0 ${w} ${h}" style="width:${w}px;height:${h}px" aria-hidden="true">
    <path d="${d} L${ux.toFixed(1)},${h} L${pts[0][0].toFixed(1)},${h} Z" class="v-spark-area"/><path d="${d}" class="v-spark-linha"/>
    <circle cx="${ux.toFixed(1)}" cy="${uy.toFixed(1)}" r="3" class="v-spark-ponto"/></svg>`;
}

/** barra fina arredondada (pct 0..100), com marca opcional */
export const barraFina = (pct, { marca = null, tom = '' } = {}) => `<span class="v-barra${tom ? ` v-${tom}` : ''}"><i style="width:${Math.max(0, Math.min(100, pct || 0))}%"></i>${marca != null ? `<em style="left:${Math.max(0, Math.min(100, marca))}%"></em>` : ''}</span>`;

/** faixa com os dias da semana em pílulas; o dia atual com o degradê */
export function faixaSemana(dias) {
  // dias: [{ dia: 'YYYY-MM-DD', sem: 'seg', num: 30, hoje: bool, itens: n }]
  return `<div class="v-semana" role="list">${dias.map((d) => `<span role="listitem" class="v-dia${d.hoje ? ' hoje' : ''}${d.passado ? ' passado' : ''}"
    aria-label="${d.sem} ${d.num}${d.itens ? `, ${d.itens} itens` : ''}"><small>${d.sem}</small><b>${d.num}</b><i class="${d.itens ? 'tem' : ''}"></i></span>`).join('')}</div>`;
}

/** linha do tempo com bolinhas coloridas: [{ quando, titulo, sub, tom }] */
export const linhaTempo = (eventos) => `<ol class="v-tempo">${eventos.map((e) => `<li class="v-${e.tom || 'azul'}">
  <span class="v-tempo-quando">${e.quando}</span><span class="v-tempo-txt"><b>${e.titulo}</b>${e.sub ? `<small>${e.sub}</small>` : ''}</span></li>`).join('')}</ol>`;

/** cabeçalho de card: quadradinho com ícone, título e (opcional) botão + discreto no canto */
export const cabCard = (ic, tom, titulo, { mais = '', maisRotulo = 'Adicionar', extra = '' } = {}) => `<div class="v-cab">${quadradinho(ic, tom)}<h2>${titulo}</h2>${extra}
  ${mais ? `<button type="button" class="v-mais" ${mais} aria-label="${maisRotulo}">${icone('mais')}</button>` : ''}</div>`;
