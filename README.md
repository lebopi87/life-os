# Life OS — Agenda

PWA pessoal (HTML/JS puro, sem build) publicado no GitHub Pages.
Dados no Supabase (projeto "Farol finance"), tabelas `lifeos_itens` e `lifeos_feitos`, com RLS.

- `index.html`, `estilo.css`, `app.js`: telas Hoje / Semana / Mês e o registro rápido
- `nucleo.js`: datas, recorrência e o interpretador de frases ("dentista amanhã 15h")
- `dados.js`: acesso ao Supabase; com `?demo` na URL usa dados de exemplo em memória
- `sw.js`, `manifest.webmanifest`, `icones/`: instalação no celular e funcionamento offline

A rotina do dia é lida do compasso (`agenda_estado`) **somente leitura**.

Testes do núcleo: `node --test testes/nucleo.test.mjs`

Ao publicar uma versão nova, troque `CACHE` em `sw.js` (ex.: `lifeos-v2`) para os celulares pegarem a atualização.
