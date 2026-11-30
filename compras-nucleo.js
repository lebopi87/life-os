// Life OS — Lista de compras: regras puras (sem tela), testáveis com node --test.

export const SECOES = [
  ['hortifruti', '🥬', 'Hortifrúti'], ['padaria', '🥖', 'Padaria'], ['acougue', '🥩', 'Açougue'], ['frios', '🧀', 'Frios e laticínios'],
  ['mercearia', '🥫', 'Mercearia'], ['bebidas', '🥤', 'Bebidas'], ['limpeza', '🧽', 'Limpeza'], ['higiene', '🧴', 'Higiene'], ['outros', '📦', 'Outros'],
];

/** "Pão Francês!" → "pao frances" */
export const normalizar = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
  .replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();

// Dicionário simples: palavra (ou expressão) → seção. Casa no começo de cada palavra, então "tomates" acha "tomate".
const DIC = {
  hortifruti: 'alface tomate cebola alho batata cenoura banana maca laranja limao limoes mamao melancia melao uva morango abacate abacaxi manga pera kiwi couve brocolis repolho pepino abobrinha abobora berinjela pimentao rucula agriao espinafre salsinha cebolinha coentro manjericao hortela gengibre mandioca aipim inhame beterraba chuchu quiabo vagem ovo fruta verdura legume cogumelo maracuja goiaba tangerina mexerica ameixa caqui jabuticaba acerola salsa',
  padaria: 'pao paes baguete bisnaguinha broa bolo croissant rosca sonho|pao de queijo|pao de forma|pao frances',
  acougue: 'carne frango coxa sobrecoxa file picanha alcatra contrafile patinho acem musculo costela linguica porco lombo bisteca peixe salmao tilapia camarao hamburguer figado cupim fraldinha maminha|carne moida|peito de frango|coracao de frango',
  frios: 'queijo presunto mussarela mucarela muzzarela salame mortadela requeijao iogurte leite manteiga margarina ricota nata coalhada bacon salsicha kefir parmesao provolone|peito de peru|cream cheese',
  mercearia: 'arroz feijao macarrao massa farinha acucar sal oleo azeite cafe achocolatado biscoito bolacha cereal aveia granola molho extrato atum sardinha ervilha fermento tempero vinagre maionese ketchup mostarda pipoca chocolate gelatina mel geleia amendoim castanha farofa fuba tapioca polvilho lentilha granulado cha|leite condensado|creme de leite|leite de coco|grao de bico|milho de pipoca|milho em lata',
  bebidas: 'agua refrigerante coca guarana suco cerveja vinho cachaca vodka whisky energetico isotonico espumante|agua de coco|cha gelado|agua com gas',
  limpeza: 'sabao detergente amaciante desinfetante alvejante esponja multiuso cloro vassoura rodo inseticida cera guardanapo|agua sanitaria|papel toalha|saco de lixo|limpa vidro|lustra moveis|papel aluminio|filme plastico|pedra sanitaria|tira manchas|lava roupa|sabao em po',
  higiene: 'sabonete shampoo xampu condicionador desodorante absorvente fralda lenco cotonete algodao barbeador hidratante enxaguante|papel higienico|creme dental|pasta de dente|escova de dente|fio dental|protetor solar|alcool gel|aparelho de barbear',
};
const CHAVES = Object.entries(DIC).flatMap(([secao, txt]) => {
  const [palavras, ...frases] = txt.split('|');
  return [...palavras.split(' '), ...frases].filter(Boolean).map((k) => ({ k, secao }));
}).sort((a, b) => b.k.length - a.k.length); // a mais longa vence ("leite condensado" antes de "leite")

/** seção pelo dicionário (sem memória) */
export function secaoPorDicionario(nome) {
  const n = ` ${normalizar(nome)} `;
  for (const { k, secao } of CHAVES) {
    // palavras curtas ("sal", "cha") só valem inteiras (com plural); as outras casam no começo da palavra
    const ok = k.length <= 3 ? new RegExp(` ${k}(s|es)? `).test(n) : n.includes(` ${k}`);
    if (ok) return secao;
  }
  return 'outros';
}

const UNID = '(?:kg|quilos?|g|gr|gramas?|l|lts?|litros?|ml|un|unds?|unid|unidades?|x|dz|d[uú]zias?|pcts?|pacotes?|caixas?|cx|latas?|garrafas?|potes?|macos?|bandejas?|fardos?|rolos?|sacos?|vidros?)';
const RE_QTD = new RegExp(`^((?:\\d+(?:[.,]\\d+)?|\\d+/\\d+|meia|meio|uma?|dois|duas|tres|três)\\s*${UNID}?\\.?)\\s+(?:de\\s+)?(.+)$`, 'i');
const RE_QTD_X = /^(\d+)\s*x\s*(.+)$/i; // "3x iogurte"
const RE_QTD_FIM = new RegExp(`^(.+?)\\s+(\\d+(?:[.,]\\d+)?\\s*${UNID}?\\.?)$`, 'i');

/** "2 pães" → { nome: 'Pães', quantidade: '2' }; "1,5 kg de carne" → { nome: 'Carne', quantidade: '1,5 kg' } */
export function lerItem(texto) {
  let t = String(texto || '').trim().replace(/\s+/g, ' ');
  if (!t) return null;
  let quantidade = null;
  const mx = RE_QTD_X.exec(t);
  const m = mx ? null : RE_QTD.exec(t);
  const mf = mx || m ? null : RE_QTD_FIM.exec(t); // "leite 3", "banana 1 dz"
  if (mx) { quantidade = mx[1]; t = mx[2]; }
  else if (m) { quantidade = m[1].trim().replace(/\s+/g, ' '); t = m[2]; }
  else if (mf) { quantidade = mf[2].trim().replace(/\s+/g, ' '); t = mf[1]; }
  t = t.trim();
  if (!t) return null;
  return { nome: t.charAt(0).toUpperCase() + t.slice(1), quantidade };
}

/** "leite, 2 pães; ovos" → itens (a vírgula de "1,5 kg" não separa) */
export function lerLista(texto) {
  return String(texto || '').split(/[;\n]|,(?!\d)/).map(lerItem).filter(Boolean);
}
