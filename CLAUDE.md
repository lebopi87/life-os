# Life OS

PWA pessoal e da família (agenda, compras, projetos, finanças do Ritmo, saúde e pets).
JavaScript puro, sem build, publicado no GitHub Pages; dados no Supabase.

## Identidade visual — "Pôr do sol"

Siga esta identidade em todo trabalho visual. Os valores ficam em `tema.css`, o arquivo de tema central:
use sempre as variáveis de lá. Nada de cores, fontes ou durações soltas no código.

Clima: retrô anos 70, alegre, acolhedor, de família.

Cores:
- Fundo creme #FBEBD0 · Texto marrom #4A2412 · Trilho/vazio #F3D9AE
- Listras (sempre nesta ordem): #7A3B1D, #C8501E, #EE8A2B, #F5C044
- Destaque principal: #C8501E · Sol/realce: #F5C044

Fontes (Google Fonts):
- Títulos e números grandes: Shrikhand (só em destaques, nunca em texto corrido)
- Texto e interface: Bricolage Grotesque (400 e 500)

Elementos de assinatura:
- 4 listras horizontais no topo e 3 no rodapé das telas principais
- Sol em semicírculo atrás do título da tela inicial
- Progresso em anel (metas) e em barra listrada nas cores das listras
- Cartões com contorno marrom de 2px e cantos de 16px, sem sombra

Movimento:
- Na abertura: listras deslizam da esquerda, cartões entram em cascata (~0,1s entre eles), números contam do zero, anéis e barras se enchem
- Ao tocar: efeito mola (o cartão encolhe levemente e volta)
- Contínuo: só o sol, respirando bem devagar
- Navegação do dia a dia: rápida e discreta (máx. 0,3s); animação forte só na abertura e em celebrações (meta batida)
- Respeitar "reduzir movimento" do sistema

Evitar: gradientes, sombras, roxo/azul, cards genéricos iguais, Shrikhand em texto longo.
Legibilidade vem primeiro: no módulo Saúde e em listas, manter o texto calmo e o estilo nas bordas e destaques.

### Como aplicar no código
- Tokens (cores, fontes, raios, bordas, durações e curvas de movimento) só em `tema.css`, em `:root[data-tema="sol"]`.
- Contraste (WCAG AA): texto pequeno só em marrom (#4A2412 ou #7A3B1D) sobre creme, trilho ou sol.
  O laranja #C8501E fica para bordas, anéis, ícones e textos grandes; #EE8A2B e #F5C044 só como preenchimento.
- O tema é o padrão desde 02/12/2026, em todas as telas (lista `TELAS_SOL` em `app.js`; o app marca `<body data-sol>`).
  Quem preferir o visual anterior escolhe no menu ⋯ (ou `?tema=nenhum`); a escolha fica no aparelho.
- Regras do tema começam por `:root[data-tema="sol"] body[data-sol]`, para vencer as do visual anterior (`visual.css`).
- Tela nova: entra em `TELAS_SOL`, abre com `LISTRAS_TOPO` (de `componentes.js`) e usa os componentes que já existem
  (cartão `.fbox`, `anel`, barra listrada, linha do tempo `.v-lt`, celebração `festaSol` só para meta batida).
- O tema é só claro: o modo escuro do celular não muda as cores.
