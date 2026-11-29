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
    async membros() { return ok(await sb.from('lifeos_membros').select('id, nome, apelido, email, user_id').order('created_at')); },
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
    async membros() { return [{ id: 'm1', nome: 'Leandro', apelido: 'Leandro', user_id: 'u1' }, { id: 'm2', nome: 'Daniele', apelido: 'Dani', user_id: null }]; },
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
