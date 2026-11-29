// Life OS — acesso aos dados.
// "supabase": banco real (projeto Farol finance). "demo" (?demo na URL): dados de exemplo só na memória.
import { ymd, somaDias, montarInicio } from './nucleo.js';

// Chave pública (anon): pode ficar no código — quem protege os dados é o RLS do banco.
const SUPABASE_URL = 'https://brdfotmskbhfomtehbsj.supabase.co';
const SUPABASE_ANON = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJyZGZvdG1za2JoZm9tdGVoYnNqIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODA3MzA2NjYsImV4cCI6MjA5NjMwNjY2Nn0.-ffGBSMYbvck2Zx5KbuTqdPFTXrdrzQIH4F_zApIAP0';

const ok = ({ data, error }) => { if (error) throw error; return data; };

async function lojaSupabase() {
  // Link de convite / redefinição: o Supabase devolve "#access_token=...&type=invite" na URL.
  // Guardamos o tipo ANTES de o cliente ler e limpar a URL, para mostrar a tela "Criar senha".
  const tipoLink = new URLSearchParams(location.hash.slice(1)).get('type');
  const erroLink = new URLSearchParams(location.hash.slice(1)).get('error_description');
  const { createClient } = await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/+esm');
  const sb = createClient(SUPABASE_URL, SUPABASE_ANON, { auth: { persistSession: true, autoRefreshToken: true } });
  return {
    demo: false,
    tipoLink: ['invite', 'recovery'].includes(tipoLink) ? tipoLink : null,
    erroLink,
    async definirSenha(senha) { ok(await sb.auth.updateUser({ password: senha })); },
    // manda por e-mail um link que abre o Life OS na tela "Criar senha" (esqueci a senha / primeiro acesso)
    async pedirLinkSenha(email) {
      ok(await sb.auth.resetPasswordForEmail(email, { redirectTo: `${location.origin}${location.pathname}` }));
    },
    async membros() { return ok(await sb.from('lifeos_membros').select('id, familia_id, nome, apelido, email, user_id').order('created_at')); },
    saude: saudeSupabase(sb),
    async convidar(membroId, email) {
      const { data, error } = await sb.functions.invoke('lifeos-convidar', { body: { membro_id: membroId, email } });
      if (error) {
        let msg = 'Não consegui enviar o convite.';
        try { const j = await error.context.json(); if (j?.erro) msg = j.erro; } catch { /* sem corpo */ }
        throw new Error(msg);
      }
      return data;
    },
    async sessao() { return (await sb.auth.getSession()).data.session; },
    async entrar(email, senha) { ok(await sb.auth.signInWithPassword({ email, password: senha })); },
    async sair() { await sb.auth.signOut(); },
    aoSair(fn) { sb.auth.onAuthStateChange((ev) => { if (ev === 'SIGNED_OUT') fn(); }); },
    async listarItens() {
      return ok(await sb.from('lifeos_itens').select('*').neq('status', 'cancelado').order('inicio', { nullsFirst: false }).limit(5000));
    },
    async listarFeitos(desde) {
      return ok(await sb.from('lifeos_feitos').select('item_id,data').gte('data', desde).limit(20000));
    },
    async criar(row) { return ok(await sb.from('lifeos_itens').insert(row).select().single()); },
    async atualizar(id, patch) { return ok(await sb.from('lifeos_itens').update(patch).eq('id', id).select().single()); },
    // "Excluir" marca como cancelado: assim a sincronia consegue apagar o evento no Google Agenda.
    async excluir(id) { ok(await sb.from('lifeos_itens').update({ status: 'cancelado' }).eq('id', id)); },
    // Ritmo (Edge Function lifeos-ritmo): números já calculados pelo Ritmo, buscados na hora. Só leitura.
    async ritmo(params) {
      const { data, error } = await sb.functions.invoke('lifeos-ritmo', { body: params || {} });
      if (error) {
        let msg = 'Não consegui falar com o Ritmo.', status;
        try { status = error.context?.status; const j = await error.context.json(); if (j?.erro) msg = j.erro; } catch { /* sem corpo */ }
        const e = new Error(msg); e.status = status; throw e;
      }
      return data;
    },
    // Google Agenda (Edge Function lifeos-gcal): 'status' | 'link' | 'sincronizar' | 'desconectar'
    async google(acao) {
      const { data, error } = await sb.functions.invoke('lifeos-gcal', { body: { acao } });
      if (error) throw error;
      return data;
    },
    async marcar(id, data) { ok(await sb.from('lifeos_feitos').upsert({ item_id: id, data }, { onConflict: 'item_id,data', ignoreDuplicates: true })); },
    async desmarcar(id, data) { ok(await sb.from('lifeos_feitos').delete().eq('item_id', id).eq('data', data)); },
    // Rotina do compasso: SOMENTE LEITURA. Nunca escrever em agenda_estado.
    async rotina() {
      return ok(await sb.from('agenda_estado').select('modelos:dados->modelos, dias:dados->dias').maybeSingle());
    },
  };
}

function lojaDemo() {
  const saudeDemoInst = saudeDemo();
  const hoje = new Date();
  const d = (n) => ymd(somaDias(hoje, n));
  let seq = 0;
  const novo = (o) => ({ id: `demo-${++seq}`, tipo: 'tarefa', descricao: null, fim: null, dia_inteiro: false, recorrencia: 'nenhuma',
    status: 'pendente', prioridade: 'media', lembrete_min: null, origem_modulo: 'agenda', compartilhado: false, ...o });
  const itens = [
    novo({ titulo: 'Dentista', tipo: 'compromisso', inicio: montarInicio(d(0), '15:00'), lembrete_min: 30 }),
    novo({ titulo: 'Remédio', tipo: 'tarefa', inicio: montarInicio(d(-10), '08:00'), recorrencia: 'diaria' }),
    novo({ titulo: 'Mandar contrato', inicio: montarInicio(d(0), null), dia_inteiro: true, prioridade: 'alta' }),
    novo({ titulo: 'Renovar seguro do carro', inicio: montarInicio(d(-2), null), dia_inteiro: true }),
    novo({ titulo: 'Comprar pão', inicio: null }),
    novo({ titulo: 'Ligar pro João', inicio: null, prioridade: 'alta' }),
    novo({ titulo: 'Aniversário Ana', tipo: 'aniversario', inicio: montarInicio(d(3), null), dia_inteiro: true, recorrencia: 'anual' }),
    novo({ titulo: 'Reunião de pais', tipo: 'compromisso', inicio: montarInicio(d(1), '19:00') }),
    novo({ titulo: 'Pagar luz', inicio: montarInicio(d(5), null), dia_inteiro: true, recorrencia: 'mensal' }),
    novo({ titulo: 'Jantar com a Bia', tipo: 'compromisso', inicio: montarInicio(d(9), '20:00') }),
  ];
  const feitos = [];
  const espera = () => new Promise((r) => setTimeout(r, 120));
  return {
    demo: true,
    async sessao() { return { user: { email: 'demonstração' } }; },
    async entrar() {}, async sair() { location.search = ''; }, aoSair() {},
    async listarItens() { await espera(); return itens.map((i) => ({ ...i })); },
    async listarFeitos() { return feitos.map((f) => ({ ...f })); },
    async criar(row) { const i = novo(row); itens.push(i); return { ...i }; },
    async atualizar(id, patch) { const i = itens.find((x) => x.id === id); Object.assign(i, patch); return { ...i }; },
    async excluir(id) { itens.splice(itens.findIndex((x) => x.id === id), 1); },
    async google() { return { conectado: false }; },
    tipoLink: null, erroLink: null,
    async definirSenha() {},
    async pedirLinkSenha() {},
    saude: saudeDemoInst,
    async membros() { return saudeDemoInst.membros.map((m) => ({ ...m })); },
    async convidar() { throw new Error('No modo demonstração nenhum convite é enviado.'); },
    async ritmo(params) { await espera(); return ritmoDemo(params?.mes); },
    async marcar(id, data) { feitos.push({ item_id: id, data }); },
    async desmarcar(id, data) { const k = feitos.findIndex((f) => f.item_id === id && f.data === data); if (k >= 0) feitos.splice(k, 1); },
    async rotina() {
      const t = ['05:30 Acordar', '06:00 Academia', '07:30 Café da manhã', '08:00 Trabalho', '12:00 Almoço', '18:30 Jantar', '22:00 Dormir'];
      return {
        modelos: { m: { nome: 'Dia de exemplo', dias: [0, 1, 2, 3, 4, 5, 6], del: false,
          itens: t.map((x, k) => ({ id: `r${k}`, hora: x.slice(0, 5), titulo: x.slice(6) })) } },
        dias: { [d(0)]: { feitos: { r0: 1, r1: 1 } } },
      };
    },
  };
}

// ---------- Saúde (prontuário da família) ----------
const normNome = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

function saudeSupabase(sb) {
  const erroFn = async (error, padrao) => {
    let msg = padrao;
    try { const j = await error.context.json(); if (j?.erro) msg = j.erro; } catch { /* sem corpo */ }
    return new Error(msg);
  };
  return {
    async ficha(pessoaId) {
      const [f, itens] = await Promise.all([
        sb.from('lifeos_saude_ficha').select('*').eq('pessoa_id', pessoaId).maybeSingle(),
        sb.from('lifeos_saude_itens').select('*').eq('pessoa_id', pessoaId).order('data', { ascending: false, nullsFirst: false }).order('created_at'),
      ]);
      return { ficha: ok(f), itens: ok(itens) };
    },
    async salvarFicha(pessoaId, campos) {
      return ok(await sb.from('lifeos_saude_ficha').upsert({ pessoa_id: pessoaId, ...campos }).select().single());
    },
    async salvarItem(row) {
      const q = row.id ? sb.from('lifeos_saude_itens').update(row).eq('id', row.id) : sb.from('lifeos_saude_itens').insert(row);
      return ok(await q.select().single());
    },
    async excluirItem(id) { ok(await sb.from('lifeos_saude_itens').delete().eq('id', id)); },

    async exames(pessoaId) {
      return ok(await sb.from('lifeos_exames').select('*').eq('pessoa_id', pessoaId).order('data', { ascending: false, nullsFirst: true }).order('created_at', { ascending: false }));
    },
    async indicadoresDoExame(exameId) {
      return ok(await sb.from('lifeos_indicadores').select('*').eq('exame_id', exameId).order('created_at'));
    },
    async indicadores(pessoaId) {
      return ok(await sb.from('lifeos_indicadores').select('id, exame_id, nome_padronizado, nome_original, valor, valor_texto, unidade, ref_min, ref_max, texto_referencia, data').eq('pessoa_id', pessoaId).order('data').limit(5000));
    },
    /** Cria o exame e sobe os arquivos em {familia}/{pessoa}/{exame}/. aoProgresso(i, total) */
    async criarExame(membro, arquivos, aoProgresso) {
      const exame = ok(await sb.from('lifeos_exames').insert({ pessoa_id: membro.id, titulo: 'Exame em leitura…' }).select().single());
      const lista = [];
      for (let i = 0; i < arquivos.length; i++) {
        aoProgresso?.(i, arquivos.length);
        const a = arquivos[i];
        const ext = a.tipo === 'application/pdf' ? 'pdf' : (a.tipo.split('/')[1] || 'jpg').replace('jpeg', 'jpg');
        const caminho = `${membro.familia_id}/${membro.id}/${exame.id}/${String(i + 1).padStart(2, '0')}.${ext}`;
        ok(await sb.storage.from('saude').upload(caminho, a.blob, { contentType: a.tipo, upsert: false }));
        lista.push({ caminho, nome: a.nome, tipo: a.tipo, tamanho: a.blob.size });
      }
      return ok(await sb.from('lifeos_exames').update({ arquivos: lista }).eq('id', exame.id).select().single());
    },
    async lerComIA(exameId) {
      const { data, error } = await sb.functions.invoke('lifeos-exames-ia', { body: { exame_id: exameId } });
      if (error) throw await erroFn(error, 'A leitura por IA falhou. Você pode preencher à mão.');
      return data;
    },
    /** Grava a conferência: dados do exame, indicadores (substitui os anteriores) e o dicionário de nomes. */
    async salvarConferencia(exame, campos, indicadores) {
      ok(await sb.from('lifeos_exames').update({ ...campos, status: 'conferido' }).eq('id', exame.id));
      ok(await sb.from('lifeos_indicadores').delete().eq('exame_id', exame.id));
      if (indicadores.length) {
        ok(await sb.from('lifeos_indicadores').insert(indicadores.map((x) => ({ ...x, exame_id: exame.id, pessoa_id: exame.pessoa_id, data: campos.data }))));
        const nomes = new Map();
        for (const x of indicadores) if (x.nome_original) nomes.set(normNome(x.nome_original), x.nome_padronizado);
        const linhas = [...nomes].map(([nome_original_norm, nome_padronizado]) => ({ nome_original_norm, nome_padronizado }));
        if (linhas.length) ok(await sb.from('lifeos_indicadores_nomes').upsert(linhas, { onConflict: 'familia_id,nome_original_norm' }));
      }
    },
    async dicionario() { return ok(await sb.from('lifeos_indicadores_nomes').select('nome_original_norm, nome_padronizado')); },
    async excluirExame(exame) {
      const caminhos = (exame.arquivos || []).map((a) => a.caminho);
      if (caminhos.length) ok(await sb.storage.from('saude').remove(caminhos));
      ok(await sb.from('lifeos_exames').delete().eq('id', exame.id));
    },
    /** Link temporário (5 min) para abrir um arquivo do bucket privado. */
    async linkArquivo(caminho) {
      return ok(await sb.storage.from('saude').createSignedUrl(caminho, 300)).signedUrl;
    },
    async baixarArquivo(caminho) { return ok(await sb.storage.from('saude').download(caminho)); },
    /** Apaga TODO o prontuário de uma pessoa: arquivos, exames (e indicadores), itens e ficha. O membro continua. */
    async excluirProntuario(membro) {
      const exames = ok(await sb.from('lifeos_exames').select('arquivos').eq('pessoa_id', membro.id));
      const caminhos = exames.flatMap((e) => (e.arquivos || []).map((a) => a.caminho));
      // sobras na pasta da pessoa (ex.: envio interrompido)
      const pasta = `${membro.familia_id}/${membro.id}`;
      const { data: subpastas } = await sb.storage.from('saude').list(pasta, { limit: 1000 });
      for (const s of subpastas || []) {
        const { data: arqs } = await sb.storage.from('saude').list(`${pasta}/${s.name}`, { limit: 1000 });
        for (const a of arqs || []) caminhos.push(`${pasta}/${s.name}/${a.name}`);
      }
      const unicos = [...new Set(caminhos)];
      for (let i = 0; i < unicos.length; i += 100) ok(await sb.storage.from('saude').remove(unicos.slice(i, i + 100)));
      ok(await sb.from('lifeos_exames').delete().eq('pessoa_id', membro.id));
      ok(await sb.from('lifeos_saude_itens').delete().eq('pessoa_id', membro.id));
      ok(await sb.from('lifeos_saude_ficha').delete().eq('pessoa_id', membro.id));
    },
  };
}

function saudeDemo() {
  const membros = [{ id: 'm1', familia_id: 'f1', nome: 'Leandro', apelido: 'Leandro', user_id: 'u1' }, { id: 'm2', familia_id: 'f1', nome: 'Daniele', apelido: 'Dani', user_id: 'u2' }];
  const fichas = { m1: { pessoa_id: 'm1', tipo_sanguineo: 'O+', observacoes: 'Dados de exemplo.' } };
  let seq = 0; const id = () => `d${++seq}`;
  const itens = [
    { id: id(), pessoa_id: 'm1', categoria: 'alergia', nome: 'Dipirona' },
    { id: id(), pessoa_id: 'm1', categoria: 'condicao', nome: 'Rinite alérgica', status: 'ativa' },
    { id: id(), pessoa_id: 'm1', categoria: 'cirurgia', nome: 'Apendicectomia', data: '2015-03-10' },
    { id: id(), pessoa_id: 'm1', categoria: 'historico_familiar', nome: 'Hipertensão', parentesco: 'Pai' },
    { id: id(), pessoa_id: 'm1', categoria: 'medicamento', nome: 'Loratadina', dose: '10 mg', horario: 'manhã' },
  ];
  const exames = [], inds = [];
  const ex = (data, lab, vals) => {
    const e = { id: id(), pessoa_id: 'm1', titulo: 'Exames de sangue', tipo: 'laboratorial', data, laboratorio: lab, arquivos: [], status: 'conferido' };
    exames.push(e);
    for (const [n, v, u, mi, ma] of vals) inds.push({ id: id(), exame_id: e.id, pessoa_id: 'm1', nome_padronizado: n, nome_original: n.toUpperCase(), valor: v, unidade: u, ref_min: mi, ref_max: ma, texto_referencia: mi != null ? `${mi} a ${ma} ${u}` : `< ${ma} ${u}`, data });
  };
  ex('2025-05-12', 'Laboratório A', [['Colesterol total', 212, 'mg/dL', null, 190], ['Glicose', 92, 'mg/dL', 70, 99], ['Hemoglobina', 15.1, 'g/dL', 13.5, 17.5]]);
  ex('2025-11-20', 'Laboratório B', [['Colesterol total', 198, 'mg/dL', null, 190], ['Glicose', 101, 'mg/dL', 70, 99], ['Hemoglobina', 14.8, 'g/dL', 13.5, 17.5]]);
  ex('2026-10-03', 'Laboratório A', [['Colesterol total', 176, 'mg/dL', null, 190], ['Glicose', 88, 'mg/dL', 70, 99], ['Hemoglobina', 15.4, 'g/dL', 13.5, 17.5], ['Vitamina D', 24, 'ng/mL', 30, 100]]);
  const espera = () => new Promise((r) => setTimeout(r, 150));
  return {
    membros,
    async ficha(p) { await espera(); return { ficha: fichas[p] || null, itens: itens.filter((i) => i.pessoa_id === p).map((i) => ({ ...i })) }; },
    async salvarFicha(p, c) { fichas[p] = { ...(fichas[p] || { pessoa_id: p }), ...c }; return fichas[p]; },
    async salvarItem(row) {
      if (row.id) { const i = itens.find((x) => x.id === row.id); Object.assign(i, row); return { ...i }; }
      const n = { ...row, id: id() }; itens.push(n); return { ...n };
    },
    async excluirItem(i) { itens.splice(itens.findIndex((x) => x.id === i), 1); },
    async exames(p) { await espera(); return exames.filter((e) => e.pessoa_id === p).sort((a, b) => (b.data || '9').localeCompare(a.data || '9')).map((e) => ({ ...e })); },
    async indicadoresDoExame(e) { return inds.filter((i) => i.exame_id === e).map((i) => ({ ...i })); },
    async indicadores(p) { return inds.filter((i) => i.pessoa_id === p).sort((a, b) => a.data.localeCompare(b.data)).map((i) => ({ ...i })); },
    async criarExame(m, arqs, prog) {
      for (let i = 0; i < arqs.length; i++) { prog?.(i, arqs.length); await espera(); }
      const e = { id: id(), pessoa_id: m.id, titulo: 'Exame em leitura…', tipo: 'laboratorial', data: null, arquivos: arqs.map((a) => ({ caminho: 'demo', nome: a.nome, tipo: a.tipo, tamanho: a.blob.size })), status: 'aguardando_revisao' };
      exames.push(e); return { ...e };
    },
    async lerComIA() {
      await new Promise((r) => setTimeout(r, 900));
      return { ok: true, dados: {
        titulo_sugerido: 'Hemograma e bioquímica', tipo: 'laboratorial', data_exame: '2026-11-25', laboratorio: 'Laboratório A', medico_solicitante: 'Dra. Exemplo', resumo_laudo: null,
        avisos: ['Exemplo: a página 2 estava levemente cortada.'],
        indicadores: [
          { nome_original: 'COLESTEROL TOTAL - SORO', nome_padronizado: 'Colesterol total', valor: 185, valor_texto: null, unidade: 'mg/dL', ref_min: null, ref_max: 190, texto_referencia: 'Desejável: < 190 mg/dL', legivel: true, observacao: null },
          { nome_original: 'GLICOSE', nome_padronizado: 'Glicose', valor: 104, valor_texto: null, unidade: 'mg/dL', ref_min: 70, ref_max: 99, texto_referencia: '70 a 99 mg/dL', legivel: true, observacao: null },
          { nome_original: 'VITAMINA D (25-OH)', nome_padronizado: 'Vitamina D', valor: 31, valor_texto: null, unidade: 'ng/mL', ref_min: 30, ref_max: 100, texto_referencia: '30 a 100 ng/mL', legivel: true, observacao: null },
          { nome_original: 'HBSAG', nome_padronizado: 'HBsAg', valor: null, valor_texto: 'Não reagente', unidade: null, ref_min: null, ref_max: null, texto_referencia: 'Não reagente', legivel: true, observacao: null },
          { nome_original: 'FERRITINA', nome_padronizado: 'Ferritina', valor: null, valor_texto: null, unidade: 'µg/L', ref_min: null, ref_max: null, texto_referencia: null, legivel: false, observacao: 'Valor ilegível na foto' },
        ],
      } };
    },
    async salvarConferencia(e, campos, lista) {
      Object.assign(exames.find((x) => x.id === e.id), campos, { status: 'conferido' });
      for (let i = inds.length - 1; i >= 0; i--) if (inds[i].exame_id === e.id) inds.splice(i, 1);
      for (const x of lista) inds.push({ ...x, id: id(), exame_id: e.id, pessoa_id: e.pessoa_id, data: campos.data });
    },
    async dicionario() { return []; },
    async excluirExame(e) { exames.splice(exames.findIndex((x) => x.id === e.id), 1); },
    async linkArquivo() { return null; },
    async baixarArquivo() { return new Blob(['arquivo de demonstração'], { type: 'text/plain' }); },
    async excluirProntuario(m) {
      delete fichas[m.id];
      for (const arr of [itens, exames, inds]) for (let i = arr.length - 1; i >= 0; i--) if (arr[i].pessoa_id === m.id) arr.splice(i, 1);
    },
  };
}

/** Números inventados, no mesmo formato que a Ritmo API devolve (só para o modo demonstração). */
function ritmoDemo(mes) {
  const cats = [['🛒', 'Mercado', 1500, 1180], ['🍽️', 'Alimentação', 900, 610], ['🎉', 'Lazer', 600, 520], ['🚌', 'Transporte', 400, 210], ['💈', 'Cuidados pessoais', 250, 90]];
  const frac = 26 / 30;
  const categorias = cats.map(([icone, nome, meta, gasto]) => ({
    nome, icone, meta, gasto, deveria: meta * frac, ritmo: gasto / (meta * frac), saldoSemana: meta / 30 * 7 - gasto * 0.2, saldoMes: meta - gasto,
  }));
  const gasto = categorias.reduce((s, c) => s + c.gasto, 0), meta = categorias.reduce((s, c) => s + c.meta, 0), deveria = meta * frac;
  const pessoas = [{ nome: 'Leandro', valor: 9000 }, { nome: 'Daniele', valor: 6500 }];
  const fixos = [{ nome: 'Aluguel', valor: 3800 }, { nome: 'Condomínio', valor: 900 }, { nome: 'Escola', valor: 1800 }, { nome: 'Plano de saúde', valor: 1300 }, { nome: 'Parcelas do cartão', valor: 640, cartao: true }];
  const economia = [{ nome: 'Economia (meta)', valor: 2500 }];
  const variaveis = cats.map(([, nome, valor]) => ({ nome, valor }));
  const soma = (a) => a.reduce((s, x) => s + x.valor, 0);
  const R = soma(pessoas), F = soma(fixos), V = soma(variaveis), E = soma(economia), SL = R - F - V - E;
  const chave = mes || '2026-11';
  return {
    versao: 1, geradoEm: new Date().toISOString(),
    mes: { data: '2026-11-26', nome: 'Novembro 2026', existe: true, gasto, meta, deveria, situacao: gasto - deveria > 0 ? 'acima' : 'abaixo', diferenca: Math.abs(gasto - deveria), categorias },
    fluxo: {
      chave, nome: { '2026-10': 'Outubro 2026', '2026-11': 'Novembro 2026', '2026-12': 'Dezembro 2026' }[chave] || chave, atual: chave === '2026-11',
      meses: [{ chave: '2026-10', rotulo: 'out/26' }, { chave: '2026-11', rotulo: 'nov/26', atual: true }, { chave: '2026-12', rotulo: 'dez/26' }],
      pessoas, fixos, economia, variaveis,
      totais: { renda: R, fixos: F, variaveis: V, economia: E, saldoLivre: SL, despesas: F + V, sobra: E + SL },
    },
  };
}

export async function criarLoja(demo) { return demo ? lojaDemo() : lojaSupabase(); }
