// Life OS — acesso aos dados.
// "supabase": banco real (projeto Farol finance). "demo" (?demo na URL): dados de exemplo só na memória.
import { ymd, somaDias, montarInicio } from './nucleo.js';
import { periodosFechados, limiteDaMissao } from './missoes-nucleo.js';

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
    projetos: projetosSupabase(sb),
    missoes: missoesSupabase(sb),
    compras: comprasSupabase(sb),
    chat: chatSupabase(sb),
    pets: petsSupabase(sb),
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
    // Foto da família: bucket privado, só quem é da família consegue ler (link temporário de 1 h).
    async fotoFamilia(familiaId) {
      const lista = ok(await sb.storage.from('saude').list(`${familiaId}/app`, { limit: 50 })).filter((f) => f.name.startsWith('familia-'));
      if (!lista.length) return null;
      const ultima = lista.sort((a, b) => b.name.localeCompare(a.name))[0];
      return ok(await sb.storage.from('saude').createSignedUrl(`${familiaId}/app/${ultima.name}`, 3600)).signedUrl;
    },
    async trocarFotoFamilia(familiaId, arq) {
      const antigas = ok(await sb.storage.from('saude').list(`${familiaId}/app`, { limit: 50 })).filter((f) => f.name.startsWith('familia-'));
      ok(await sb.storage.from('saude').upload(`${familiaId}/app/familia-${Date.now()}.jpg`, arq.blob, { contentType: arq.tipo, upsert: false }));
      ok(await sb.from('lifeos_familias').update({ foto_ajuste: null }).eq('id', familiaId)); // foto nova: enquadramento padrão
      if (antigas.length) ok(await sb.storage.from('saude').remove(antigas.map((f) => `${familiaId}/app/${f.name}`)));
    },
    /** enquadramento da foto (ponto focal x/y em % e zoom), igual para toda a família: coluna em lifeos_familias */
    async ajusteFoto(familiaId) {
      return ok(await sb.from('lifeos_familias').select('foto_ajuste').eq('id', familiaId).maybeSingle())?.foto_ajuste || null;
    },
    async salvarAjusteFoto(familiaId, ajuste) {
      ok(await sb.from('lifeos_familias').update({ foto_ajuste: ajuste }).eq('id', familiaId));
    },
    async tirarFotoFamilia(familiaId) {
      const antigas = ok(await sb.storage.from('saude').list(`${familiaId}/app`, { limit: 50 })).filter((f) => f.name.startsWith('familia-'));
      if (antigas.length) ok(await sb.storage.from('saude').remove(antigas.map((f) => `${familiaId}/app/${f.name}`)));
      ok(await sb.from('lifeos_familias').update({ foto_ajuste: null }).eq('id', familiaId));
    },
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
    // itens que vieram da Saúde (da família)
    novo({ titulo: '💊 Loratadina 10 mg', tipo: 'compromisso', inicio: montarInicio(d(-30), '08:00'), recorrencia: 'diaria', lembrete_min: 0,
      origem_modulo: 'saude', origem_tipo: 'medicamento', origem_id: `${saudeDemoInst.demoIds.med}@08:00`, pessoa_id: 'm1', compartilhado: true }),
    novo({ titulo: '🩺 Consulta: Dr. Bruno Exemplo', tipo: 'consulta', inicio: montarInicio(d(0), '17:00'), lembrete_min: 60,
      origem_modulo: 'saude', origem_tipo: 'consulta', origem_id: saudeDemoInst.demoIds.consulta, pessoa_id: 'm1', compartilhado: true }),
  ];
  const feitos = [];
  const espera = () => new Promise((r) => setTimeout(r, 120));
  return {
    demo: true,
    async sessao() { return { user: { id: 'u1', email: 'demonstração' } }; },
    _foto: null,
    async fotoFamilia() { return this._foto; },
    async trocarFotoFamilia(f, arq) { this._foto = URL.createObjectURL(arq.blob); this._ajuste = null; },
    async tirarFotoFamilia() { this._foto = null; this._ajuste = null; },
    _ajuste: null,
    async ajusteFoto() { return this._ajuste; },
    async salvarAjusteFoto(f, a) { this._ajuste = a; },
    async entrar() {}, async sair() { location.search = ''; }, aoSair() {},
    async listarItens() { await espera(); return itens.filter((i) => i.status !== 'cancelado').map((i) => ({ ...i })); },
    async listarFeitos() { return feitos.map((f) => ({ ...f })); },
    async criar(row) { const i = novo(row); itens.push(i); return { ...i }; },
    async atualizar(id, patch) {
      const i = itens.find((x) => x.id === id); Object.assign(i, patch);
      if (i.origem_modulo === 'projetos' && 'status' in patch) this.projetos._itemMudou(i); // imita o gatilho do banco
      return { ...i };
    },
    async excluir(id) { itens.splice(itens.findIndex((x) => x.id === id), 1); },
    async google() { return { conectado: false }; },
    tipoLink: null, erroLink: null,
    async definirSenha() {},
    async pedirLinkSenha() {},
    saude: saudeDemoInst,
    projetos: projetosDemo(itens, novo),
    missoes: missoesDemo(),
    compras: comprasDemo(),
    chat: chatDemo(),
    pets: petsDemo(itens, novo),
    async membros() { return saudeDemoInst.membros.map((m) => ({ ...m })); },
    async convidar() { throw new Error('No modo demonstração nenhum convite é enviado.'); },
    async ritmo(params) { await espera(); return ritmoDemo(params?.mes, params); },
    async marcar(id, data) { feitos.push({ item_id: id, data }); },
    async desmarcar(id, data) { const k = feitos.findIndex((f) => f.item_id === id && f.data === data); if (k >= 0) feitos.splice(k, 1); },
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

    // ----- Fase B -----
    /** Sobe anexos (receitas, pedidos, carteirinha...) para {familia}/{pessoa}/{pasta}/{id}/NN.ext */
    async enviarAnexos(membro, pasta, arquivos) {
      const lote = crypto.randomUUID();
      const lista = [];
      for (let i = 0; i < arquivos.length; i++) {
        const a = arquivos[i];
        const ext = a.tipo === 'application/pdf' ? 'pdf' : (a.tipo.split('/')[1] || 'jpg').replace('jpeg', 'jpg');
        const caminho = `${membro.familia_id}/${membro.id}/${pasta}/${lote}/${String(i + 1).padStart(2, '0')}.${ext}`;
        ok(await sb.storage.from('saude').upload(caminho, a.blob, { contentType: a.tipo, upsert: false }));
        lista.push({ caminho, nome: a.nome, tipo: a.tipo, tamanho: a.blob.size });
      }
      return lista;
    },
    async lerReceitaIA(arquivos) {
      const { data, error } = await sb.functions.invoke('lifeos-exames-ia', { body: { modo: 'receita', arquivos } });
      if (error) throw await erroFn(error, 'A leitura da receita falhou. Você pode preencher à mão.');
      return data;
    },
    async medicos() { return ok(await sb.from('lifeos_medicos').select('*').order('nome')); },
    async salvarMedico(row) {
      const q = row.id ? sb.from('lifeos_medicos').update(row).eq('id', row.id) : sb.from('lifeos_medicos').insert(row);
      return ok(await q.select().single());
    },
    async excluirMedico(id) { ok(await sb.from('lifeos_medicos').delete().eq('id', id)); },
    async convenios(pessoaId) { return ok(await sb.from('lifeos_convenios').select('*').eq('pessoa_id', pessoaId).order('created_at')); },
    async salvarConvenio(row) {
      const q = row.id ? sb.from('lifeos_convenios').update(row).eq('id', row.id) : sb.from('lifeos_convenios').insert(row);
      return ok(await q.select().single());
    },
    async excluirConvenio(c) {
      const caminhos = (c.carteirinha || []).map((a) => a.caminho);
      if (caminhos.length) ok(await sb.storage.from('saude').remove(caminhos));
      ok(await sb.from('lifeos_convenios').delete().eq('id', c.id));
    },
    async consultas(pessoaId) { return ok(await sb.from('lifeos_consultas').select('*').eq('pessoa_id', pessoaId).order('created_at', { ascending: false })); },
    /** Itens da agenda que pertencem à Saúde desta pessoa (datas de consultas, lembretes, retornos...). */
    async itensSaude(pessoaId) {
      return ok(await sb.from('lifeos_itens').select('id, titulo, tipo, inicio, dia_inteiro, recorrencia, recorrencia_fim, status, origem_tipo, origem_id, avisar_todos, lembrete_min')
        .eq('origem_modulo', 'saude').eq('pessoa_id', pessoaId).limit(2000));
    },
    /** Consulta + o item da agenda que é a data dela (fonte única: o item). */
    async agendarConsulta(membro, { medico_id, especialidade, titulo, inicio, lembrete_min, avisar_todos }) {
      const c = ok(await sb.from('lifeos_consultas').insert({ pessoa_id: membro.id, medico_id, especialidade }).select().single());
      const { data: { session } } = await sb.auth.getSession();
      const item = await sb.from('lifeos_itens').insert({
        user_id: session.user.id, familia_id: membro.familia_id, pessoa_id: membro.id, compartilhado: true,
        origem_modulo: 'saude', origem_tipo: 'consulta', origem_id: c.id, titulo, tipo: 'consulta',
        inicio, dia_inteiro: false, lembrete_min, avisar_todos,
      });
      if (item.error) { await sb.from('lifeos_consultas').delete().eq('id', c.id); throw item.error; }
      return c;
    },
    async remarcarConsulta(consultaId, inicio, extra = {}) {
      ok(await sb.from('lifeos_itens').update({ inicio, status: 'pendente', ...extra }).eq('origem_modulo', 'saude').eq('origem_tipo', 'consulta').eq('origem_id', consultaId));
    },
    async salvarConsulta(row) { return ok(await sb.from('lifeos_consultas').update(row).eq('id', row.id).select().single()); },
    async excluirConsulta(c) {
      const caminhos = (c.anexos || []).map((a) => a.caminho);
      if (caminhos.length) ok(await sb.storage.from('saude').remove(caminhos));
      ok(await sb.from('lifeos_consultas').delete().eq('id', c.id));
    },
    async medidas(pessoaId) { return ok(await sb.from('lifeos_medidas').select('*').eq('pessoa_id', pessoaId).order('data')); },
    async salvarMedida(row) { return ok(await sb.from('lifeos_medidas').insert(row).select().single()); },
    async excluirMedida(id) { ok(await sb.from('lifeos_medidas').delete().eq('id', id)); },
    async prevencao(pessoaId) { return ok(await sb.from('lifeos_prevencao').select('*').eq('pessoa_id', pessoaId).order('cuidado')); },
    async salvarPrevencao(row) {
      const q = row.id ? sb.from('lifeos_prevencao').update(row).eq('id', row.id) : sb.from('lifeos_prevencao').insert(row);
      return ok(await q.select().single());
    },
    async excluirPrevencao(id) { ok(await sb.from('lifeos_prevencao').delete().eq('id', id)); },
    async vacinas(pessoaId) { return ok(await sb.from('lifeos_vacinas').select('*').eq('pessoa_id', pessoaId).order('data', { ascending: false, nullsFirst: false })); },
    async salvarVacina(row) {
      const q = row.id ? sb.from('lifeos_vacinas').update(row).eq('id', row.id) : sb.from('lifeos_vacinas').insert(row);
      return ok(await q.select().single());
    },
    async excluirVacina(v) {
      const caminhos = (v.comprovante || []).map((a) => a.caminho);
      if (caminhos.length) ok(await sb.storage.from('saude').remove(caminhos));
      ok(await sb.from('lifeos_vacinas').delete().eq('id', v.id));
    },
    async medicamentos(pessoaId) { return ok(await sb.from('lifeos_medicamentos').select('*').eq('pessoa_id', pessoaId).order('nome')); },
    async salvarMedicamento(row) {
      const q = row.id ? sb.from('lifeos_medicamentos').update(row).eq('id', row.id) : sb.from('lifeos_medicamentos').insert(row);
      return ok(await q.select().single());
    },
    async excluirMedicamento(m) {
      // a receita pode ser compartilhada com outros remédios da mesma receita: só apaga o arquivo se ninguém mais usa
      const caminhos = (m.receita || []).map((a) => a.caminho);
      ok(await sb.from('lifeos_medicamentos').delete().eq('id', m.id));
      if (caminhos.length) {
        const outros = ok(await sb.from('lifeos_medicamentos').select('receita').eq('pessoa_id', m.pessoa_id));
        const emUso = new Set(outros.flatMap((x) => (x.receita || []).map((a) => a.caminho)));
        const livres = caminhos.filter((c) => !emUso.has(c));
        if (livres.length) ok(await sb.storage.from('saude').remove(livres));
      }
    },
    /** Apaga TODO o prontuário de uma pessoa: arquivos, exames (e indicadores), itens e ficha. O membro continua. */
    async excluirProntuario(membro) {
      const exames = ok(await sb.from('lifeos_exames').select('arquivos').eq('pessoa_id', membro.id));
      const caminhos = exames.flatMap((e) => (e.arquivos || []).map((a) => a.caminho));
      // tudo o que estiver na pasta da pessoa (exames, receitas, consultas, carteirinha, sobras de envio)
      const varrer = async (pasta, nivel) => {
        const { data } = await sb.storage.from('saude').list(pasta, { limit: 1000 });
        for (const x of data || []) {
          if (x.id) caminhos.push(`${pasta}/${x.name}`);          // arquivo
          else if (nivel < 4) await varrer(`${pasta}/${x.name}`, nivel + 1); // pasta
        }
      };
      await varrer(`${membro.familia_id}/${membro.id}`, 0);
      const unicos = [...new Set(caminhos)];
      for (let i = 0; i < unicos.length; i += 100) ok(await sb.storage.from('saude').remove(unicos.slice(i, i + 100)));
      // registros (os gatilhos tiram da agenda os lembretes futuros)
      for (const t of ['lifeos_medicamentos', 'lifeos_consultas', 'lifeos_vacinas', 'lifeos_prevencao', 'lifeos_convenios', 'lifeos_medidas']) {
        ok(await sb.from(t).delete().eq('pessoa_id', membro.id));
      }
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
  const hojeD = new Date();
  const medicos = [
    { id: id(), nome: 'Dra. Ana Exemplo', especialidade: 'Clínico geral', telefone: '(11) 3000-0000', whatsapp: '(11) 90000-0000', endereco: 'Av. Paulista, 1000, São Paulo', convenios: ['Unimed'], atende: ['m1', 'm2'] },
    { id: id(), nome: 'Dr. Bruno Exemplo', especialidade: 'Oftalmologia', telefone: '(11) 3111-1111', whatsapp: '', endereco: 'Rua Augusta, 500, São Paulo', convenios: [], atende: ['m1'] },
  ];
  const convenios = [{ id: id(), pessoa_id: 'm1', operadora: 'Unimed', plano: 'Nacional Exemplo', carteirinha_numero: '0 000 000000000000 0', telefone_central: '0800 000 0000', observacoes: 'Reembolso em até 30 dias.', carteirinha: [] }];
  const consultas = [
    { id: id(), pessoa_id: 'm1', medico_id: medicos[0].id, especialidade: 'Clínico geral', status: 'realizada', orientacoes: 'Repetir exames em 1 ano.', informacoes: 'Exames de exemplo.', pedidos_exame: 'Hemograma, glicose', retorno_data: null, anexos: [] },
    { id: id(), pessoa_id: 'm1', medico_id: medicos[1].id, especialidade: 'Oftalmologia', status: 'agendada', anexos: [] },
  ];
  const itensS = [
    { id: id(), pessoa_id: 'm1', titulo: '🩺 Consulta: Dra. Ana Exemplo', tipo: 'consulta', inicio: new Date(hojeD.getTime() - 40 * 86400000).toISOString(), dia_inteiro: false, recorrencia: 'nenhuma', status: 'feito', origem_tipo: 'consulta', origem_id: consultas[0].id },
    { id: id(), pessoa_id: 'm1', titulo: '🩺 Consulta: Dr. Bruno Exemplo', tipo: 'consulta', inicio: new Date(hojeD.getTime() + 9 * 86400000 + 3600000 * 5).toISOString(), dia_inteiro: false, recorrencia: 'nenhuma', status: 'pendente', origem_tipo: 'consulta', origem_id: consultas[1].id, lembrete_min: 60 },
  ];
  const prev = [
    { id: id(), pessoa_id: 'm1', cuidado: 'Exames de sangue', periodicidade_meses: 12, orientado_por: 'Dra. Ana Exemplo', ultimo_realizado: '2026-10-03', gatilho_tipo: 'exame_laboratorial' },
    { id: id(), pessoa_id: 'm1', cuidado: 'Oftalmologista', periodicidade_meses: 12, orientado_por: 'Dr. Bruno Exemplo', ultimo_realizado: '2025-12-10', gatilho_tipo: 'consulta_especialidade', gatilho_valor: 'Oftalmologia' },
    { id: id(), pessoa_id: 'm1', cuidado: 'Dentista', periodicidade_meses: 6, orientado_por: null, ultimo_realizado: '2026-03-01', gatilho_tipo: 'manual' },
    { id: id(), pessoa_id: 'm1', cuidado: 'Dermatologista', periodicidade_meses: null, orientado_por: null, ultimo_realizado: null, gatilho_tipo: 'consulta_especialidade', gatilho_valor: 'Dermatologia' },
  ];
  const medidas = [
    { id: id(), pessoa_id: 'm1', data: '2026-06-01', peso_kg: 81.2 }, { id: id(), pessoa_id: 'm1', data: '2026-08-15', peso_kg: 79.6 },
    { id: id(), pessoa_id: 'm1', data: '2026-10-20', peso_kg: 78.4 },
  ];
  fichas.m1.altura_cm = 178;
  const vacs = [
    { id: id(), pessoa_id: 'm1', vacina: 'Influenza', dose: 'Dose anual', data: '2026-04-20', local: 'UBS Exemplo', lote: 'ABC123', proxima_dose: '2027-04-20', comprovante: [] },
    { id: id(), pessoa_id: 'm1', vacina: 'Hepatite B', dose: '2ª dose', data: '2026-09-01', local: 'Clínica Exemplo', lote: null, proxima_dose: '2027-03-01', comprovante: [] },
  ];
  const meds = [{ id: id(), pessoa_id: 'm1', nome: 'Loratadina', dose: '10 mg', horarios: ['08:00'], inicio: '2026-01-10', fim: null, uso_continuo: true, prescrito_por: 'Dra. Ana Exemplo', motivo: 'Rinite', receita: [], receita_validade: null, status: 'em_uso', avisar_todos: false }];
  return {
    membros,
    demoIds: { med: meds[0].id, consulta: consultas[1].id, vacina: vacs[0].id },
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

    // ----- Fase B (demonstração) -----
    async enviarAnexos(m, pasta, arqs) { await espera(); return arqs.map((a, i) => ({ caminho: `demo/${pasta}/${i}`, nome: a.nome, tipo: a.tipo, tamanho: a.blob.size })); },
    async lerReceitaIA() {
      await new Promise((r) => setTimeout(r, 900));
      return { ok: true, dados: { medico: 'Dra. Exemplo', registro_profissional: 'CRM-SP 000000', data_receita: ymd(hojeD), validade: ymd(somaDias(hojeD, 30)), avisos: [],
        medicamentos: [
          { nome: 'Amoxicilina', concentracao: '500 mg', forma: 'cápsula', via: 'oral', dose_texto: '1 cápsula', posologia_texto: 'Tomar 1 cápsula de 8 em 8 horas por 7 dias', duracao_texto: 'por 7 dias', horarios_impressos: [], uso_continuo_impresso: false, legivel: true, observacao: null },
          { nome: 'Loratadina', concentracao: '10 mg', forma: 'comprimido', via: 'oral', dose_texto: '1 comprimido', posologia_texto: '1 comprimido às 8h', duracao_texto: null, horarios_impressos: ['08:00'], uso_continuo_impresso: true, legivel: true, observacao: null },
        ] } };
    },
    async medicos() { return medicos.map((x) => ({ ...x })); },
    async salvarMedico(row) { if (row.id) { Object.assign(medicos.find((x) => x.id === row.id), row); return row; } const n = { ...row, id: id() }; medicos.push(n); return n; },
    async excluirMedico(i) { medicos.splice(medicos.findIndex((x) => x.id === i), 1); },
    async convenios(p) { return convenios.filter((c) => c.pessoa_id === p).map((c) => ({ ...c })); },
    async salvarConvenio(row) { if (row.id) { Object.assign(convenios.find((x) => x.id === row.id), row); return row; } const n = { carteirinha: [], ...row, id: id() }; convenios.push(n); return n; },
    async excluirConvenio(c) { convenios.splice(convenios.findIndex((x) => x.id === c.id), 1); },
    async consultas(p) { return consultas.filter((c) => c.pessoa_id === p).map((c) => ({ ...c })); },
    async itensSaude(p) { return itensS.filter((i) => i.pessoa_id === p).map((i) => ({ ...i })); },
    async agendarConsulta(m, d) {
      const c = { id: id(), pessoa_id: m.id, medico_id: d.medico_id, especialidade: d.especialidade, status: 'agendada', anexos: [] };
      consultas.push(c);
      itensS.push({ id: id(), pessoa_id: m.id, titulo: d.titulo, tipo: 'consulta', inicio: d.inicio, dia_inteiro: false, recorrencia: 'nenhuma', status: 'pendente', origem_tipo: 'consulta', origem_id: c.id, lembrete_min: d.lembrete_min });
      return c;
    },
    async remarcarConsulta(cid, inicio) { const i = itensS.find((x) => x.origem_tipo === 'consulta' && x.origem_id === cid); if (i) i.inicio = inicio; },
    async salvarConsulta(row) {
      const c = consultas.find((x) => x.id === row.id); Object.assign(c, row);
      if (row.status === 'realizada') { const i = itensS.find((x) => x.origem_tipo === 'consulta' && x.origem_id === c.id); if (i) i.status = 'feito'; }
      if (row.status === 'cancelada') { const i = itensS.find((x) => x.origem_tipo === 'consulta' && x.origem_id === c.id); if (i) i.status = 'cancelado'; }
      return { ...c };
    },
    async excluirConsulta(c) { consultas.splice(consultas.findIndex((x) => x.id === c.id), 1); },
    async medidas(p) { return medidas.filter((x) => x.pessoa_id === p).sort((a, b) => a.data.localeCompare(b.data)).map((x) => ({ ...x })); },
    async salvarMedida(row) { const n = { ...row, id: id() }; medidas.push(n); return n; },
    async excluirMedida(i) { medidas.splice(medidas.findIndex((x) => x.id === i), 1); },
    async prevencao(p) {
      return prev.filter((x) => x.pessoa_id === p).map((x) => {
        let proximo = null;
        if (x.ultimo_realizado && x.periodicidade_meses) { const [y, m, d] = x.ultimo_realizado.split('-').map(Number); proximo = ymd(new Date(y, m - 1 + x.periodicidade_meses, d)); }
        return { ...x, proximo };
      });
    },
    async salvarPrevencao(row) { if (row.id) { Object.assign(prev.find((x) => x.id === row.id), row); return row; } const n = { gatilho_tipo: 'manual', ...row, id: id() }; prev.push(n); return n; },
    async excluirPrevencao(i) { prev.splice(prev.findIndex((x) => x.id === i), 1); },
    async vacinas(p) { return vacs.filter((x) => x.pessoa_id === p).map((x) => ({ ...x })); },
    async salvarVacina(row) { if (row.id) { Object.assign(vacs.find((x) => x.id === row.id), row); return row; } const n = { comprovante: [], ...row, id: id() }; vacs.push(n); return n; },
    async excluirVacina(v) { vacs.splice(vacs.findIndex((x) => x.id === v.id), 1); },
    async medicamentos(p) { return meds.filter((x) => x.pessoa_id === p).map((x) => ({ ...x })); },
    async salvarMedicamento(row) { if (row.id) { Object.assign(meds.find((x) => x.id === row.id), row); return row; } const n = { receita: [], status: 'em_uso', horarios: [], ...row, id: id() }; meds.push(n); return n; },
    async excluirMedicamento(m) { meds.splice(meds.findIndex((x) => x.id === m.id), 1); },
    async excluirProntuario(m) {
      delete fichas[m.id];
      for (const arr of [itens, exames, inds, meds, consultas, convenios, itensS, medidas]) for (let i = arr.length - 1; i >= 0; i--) if (arr[i].pessoa_id === m.id) arr.splice(i, 1);
    },
  };
}

// ---------- Projetos de vida (do casal) ----------
// Etapas com data viram tarefa na agenda pelos gatilhos do banco (fonte única: a etapa).
function projetosSupabase(sb) {
  return {
    async listar() {
      const [p, e, a] = await Promise.all([
        sb.from('lifeos_projetos').select('*').order('created_at'),
        sb.from('lifeos_projeto_etapas').select('*').order('ordem').order('created_at'),
        sb.from('lifeos_aportes').select('*').order('data').order('created_at'),
      ]);
      return { projetos: ok(p), etapas: ok(e), aportes: ok(a) };
    },
    async salvarProjeto(row) {
      const q = row.id ? sb.from('lifeos_projetos').update(row).eq('id', row.id) : sb.from('lifeos_projetos').insert(row);
      return ok(await q.select().single());
    },
    async excluirProjeto(id) { ok(await sb.from('lifeos_projetos').delete().eq('id', id)); },
    async salvarEtapa(row) {
      const q = row.id ? sb.from('lifeos_projeto_etapas').update(row).eq('id', row.id) : sb.from('lifeos_projeto_etapas').insert(row);
      return ok(await q.select().single());
    },
    async excluirEtapa(id) { ok(await sb.from('lifeos_projeto_etapas').delete().eq('id', id)); },
    async salvarAporte(row) { return ok(await sb.from('lifeos_aportes').insert(row).select().single()); },
    async excluirAporte(id) { ok(await sb.from('lifeos_aportes').delete().eq('id', id)); },
    async visao() {
      const [v, l] = await Promise.all([
        sb.from('lifeos_visao').select('*'),
        sb.from('lifeos_itens').select('id, inicio, status').eq('origem_modulo', 'projetos').eq('origem_tipo', 'visao').neq('status', 'cancelado').maybeSingle(),
      ]);
      return { horizontes: ok(v), lembrete: ok(l) };
    },
    async salvarVisao(horizonte, texto) {
      return ok(await sb.from('lifeos_visao').upsert({ horizonte, texto, revisado_em: ymd(new Date()) }, { onConflict: 'familia_id,horizonte' }).select().single());
    },
  };
}

function projetosDemo(itensAgenda, novoItem) {
  const hojeD = new Date();
  const d = (n) => ymd(somaDias(hojeD, n));
  let seq = 0;
  const id = () => `pj-${++seq}`;
  const projetos = [
    { id: 'p1', titulo: 'Viagem para o Japão', emoji: '🗾', status: 'em_andamento', prioridade: 'alta', prazo: d(300), valor_estimado: 30000, pontos_meta: 7500, descricao: 'Primavera, ver as cerejeiras.', criado_por: 'u1', created_at: '2026-06-01' },
    { id: 'p2', titulo: 'Reforma da cozinha', emoji: '🍳', status: 'em_andamento', prioridade: 'media', prazo: d(120), valor_estimado: 18000, pontos_meta: 1000, descricao: null, criado_por: 'u2', created_at: '2026-08-01' },
    { id: 'p6', titulo: 'Ar-condicionado', emoji: '❄️', status: 'em_andamento', prioridade: 'alta', prazo: null, valor_estimado: 3000, descricao: null, criado_por: 'u1', created_at: '2026-11-20' },
    { id: 'p3', titulo: 'Casa na praia', emoji: '🏖️', status: 'sonho', prioridade: 'baixa', prazo: null, valor_estimado: 450000, descricao: null, criado_por: 'u1', created_at: '2026-03-01' },
    { id: 'p4', titulo: 'Aprender a velejar', emoji: '⛵', status: 'sonho', prioridade: 'media', prazo: null, valor_estimado: null, descricao: null, criado_por: 'u2', created_at: '2026-04-01' },
    { id: 'p5', titulo: 'Quitar o carro', emoji: '🚗', status: 'concluido', prioridade: 'alta', prazo: '2026-09-30', valor_estimado: 12000, concluido_em: '2026-09-20', descricao: null, criado_por: 'u1', created_at: '2026-01-10' },
  ];
  const etapas = [
    { id: 'e1', projeto_id: 'p1', titulo: 'Tirar passaporte', ordem: 1, data: d(-20), hora: null, responsavel_id: null, concluida: true, concluida_em: d(-20) },
    { id: 'e2', projeto_id: 'p1', titulo: 'Pesquisar roteiro', ordem: 2, data: d(4), hora: null, responsavel_id: 'm2', concluida: false },
    { id: 'e3', projeto_id: 'p1', titulo: 'Comprar passagens', ordem: 3, data: d(40), hora: '20:00', responsavel_id: 'm1', concluida: false },
    { id: 'e4', projeto_id: 'p1', titulo: 'Reservar hotéis', ordem: 4, data: null, hora: null, responsavel_id: null, concluida: false },
    { id: 'e5', projeto_id: 'p2', titulo: 'Pedir 3 orçamentos', ordem: 1, data: d(10), hora: null, responsavel_id: 'm1', concluida: false },
    { id: 'e6', projeto_id: 'p2', titulo: 'Escolher piso', ordem: 2, data: null, hora: null, responsavel_id: 'm2', concluida: false },
    { id: 'e7', projeto_id: 'p5', titulo: 'Última parcela', ordem: 1, data: '2026-09-20', hora: null, responsavel_id: 'm1', concluida: true, concluida_em: '2026-09-20' },
  ];
  const aportes = [
    { id: 'a1', projeto_id: 'p1', valor: 2000, data: '2026-07-05', quem: 'u1' }, { id: 'a2', projeto_id: 'p1', valor: 1500, data: '2026-08-05', quem: 'u2' },
    { id: 'a3', projeto_id: 'p1', valor: 2500, data: '2026-09-05', quem: 'u1' }, { id: 'a4', projeto_id: 'p1', valor: 3000, data: '2026-10-05', quem: 'u2' },
    { id: 'a5', projeto_id: 'p1', valor: 2400, data: '2026-11-05', quem: 'u1' }, { id: 'a6', projeto_id: 'p2', valor: 4000, data: '2026-10-15', quem: 'u2' },
    { id: 'a7', projeto_id: 'p5', valor: 12000, data: '2026-09-20', quem: 'u1' },
  ];
  const visao = [{ id: 'v1', horizonte: 1, texto: 'Fazer a viagem para o Japão e terminar a cozinha.', revisado_em: '2026-01-02' }];
  const lembrete = novoItem({ titulo: '🔭 Revisar nossa visão de futuro', tipo: 'tarefa', inicio: montarInicio('2027-01-02', null), dia_inteiro: true,
    recorrencia: 'anual', origem_modulo: 'projetos', origem_tipo: 'visao', origem_id: 'f1', compartilhado: true, avisar_todos: true });
  itensAgenda.push(lembrete);
  // imita lifeos_priv.etapa_sincronizar
  const sincronizar = (e) => {
    const p = projetos.find((x) => x.id === e.projeto_id);
    let it = itensAgenda.find((i) => i.origem_modulo === 'projetos' && i.origem_tipo === 'etapa' && i.origem_id === e.id);
    const encerrar = () => { if (it && it.status === 'pendente' && new Date(it.inicio) > new Date()) it.status = 'cancelado'; };
    if (!p || !e.data || ['concluido', 'arquivado'].includes(p.status)) return encerrar();
    const campos = { titulo: `${p.emoji || '🎯'} ${e.titulo}`, descricao: `Projeto: ${p.titulo}`, inicio: montarInicio(e.data, e.hora || null), dia_inteiro: !e.hora,
      pessoa_id: e.responsavel_id, avisar_todos: !e.responsavel_id, prioridade: p.prioridade, projeto_id: p.id, status: e.concluida ? 'feito' : 'pendente' };
    if (it) Object.assign(it, campos);
    else itensAgenda.push(novoItem({ ...campos, tipo: 'tarefa', origem_modulo: 'projetos', origem_tipo: 'etapa', origem_id: e.id, compartilhado: true }));
  };
  etapas.forEach(sincronizar);
  const copia = (l) => l.map((x) => ({ ...x }));
  const espera = () => new Promise((r) => setTimeout(r, 80));
  return {
    _itemMudou(item) {
      const e = etapas.find((x) => x.id === item.origem_id);
      if (e && ['feito', 'pendente'].includes(item.status)) { e.concluida = item.status === 'feito'; e.concluida_em = e.concluida ? ymd(new Date()) : null; }
    },
    async listar() { await espera(); return { projetos: copia(projetos), etapas: copia(etapas), aportes: copia(aportes) }; },
    async salvarProjeto(row) {
      let p = row.id && projetos.find((x) => x.id === row.id);
      if (p) Object.assign(p, row); else { p = { status: 'sonho', prioridade: 'media', criado_por: 'u1', created_at: new Date().toISOString(), ...row, id: id() }; projetos.push(p); }
      p.concluido_em = p.status === 'concluido' ? (p.concluido_em || ymd(new Date())) : null;
      etapas.filter((e) => e.projeto_id === p.id).forEach(sincronizar);
      return { ...p };
    },
    async excluirProjeto(pid) {
      for (const e of etapas.filter((x) => x.projeto_id === pid)) await this.excluirEtapa(e.id);
      projetos.splice(projetos.findIndex((x) => x.id === pid), 1);
      for (let k = aportes.length - 1; k >= 0; k--) if (aportes[k].projeto_id === pid) aportes.splice(k, 1);
    },
    async salvarEtapa(row) {
      let e = row.id && etapas.find((x) => x.id === row.id);
      if (e) Object.assign(e, row); else { e = { concluida: false, ordem: 0, data: null, hora: null, responsavel_id: null, ...row, id: id() }; etapas.push(e); }
      e.concluida_em = e.concluida ? (e.concluida_em || ymd(new Date())) : null;
      sincronizar(e);
      return { ...e };
    },
    async excluirEtapa(eid) {
      const it = itensAgenda.find((i) => i.origem_tipo === 'etapa' && i.origem_id === eid);
      if (it && it.status === 'pendente' && new Date(it.inicio) > new Date()) it.status = 'cancelado';
      etapas.splice(etapas.findIndex((x) => x.id === eid), 1);
    },
    async salvarAporte(row) { const a = { data: ymd(new Date()), quem: 'u1', ...row, id: id() }; aportes.push(a); return { ...a }; },
    async excluirAporte(aid) { aportes.splice(aportes.findIndex((x) => x.id === aid), 1); },
    async visao() { await espera(); return { horizontes: copia(visao), lembrete: lembrete.status === 'cancelado' ? null : { id: lembrete.id, inicio: lembrete.inicio, status: lembrete.status } }; },
    async salvarVisao(horizonte, texto) {
      let v = visao.find((x) => x.horizonte === horizonte);
      if (v) Object.assign(v, { texto, revisado_em: ymd(new Date()) }); else { v = { id: id(), horizonte, texto, revisado_em: ymd(new Date()) }; visao.push(v); }
      return { ...v };
    },
  };
}

// ---------- Missões (pontos ☀️ fictícios para os projetos) ----------
/** erro do banco "3 missões ativas" vira um erro reconhecível pela tela */
function erroMissao(error) {
  if (error?.hint === 'limite_missoes') { const e = new Error('Este projeto já tem 3 missões ativas.'); e.limite = true; throw e; }
  if (error?.code === '23505') { const e = new Error('Já cumprida neste período.'); e.jaFeita = true; throw e; }
  throw error;
}
function missoesSupabase(sb) {
  return {
    async listar() {
      const [m, p, c] = await Promise.all([
        sb.from('lifeos_missoes').select('*').eq('ativa', true).order('created_at'),
        sb.from('lifeos_missao_pontos').select('id, missao_id, projeto_id, titulo, pontos, periodo, quem, created_at').order('created_at'),
        sb.from('lifeos_missao_conferencias').select('missao_id, periodo_inicio, periodo_fim, gasto, limite, dentro, created_at').order('periodo_inicio'),
      ]);
      return { missoes: ok(m), pontos: ok(p), conferencias: ok(c) };
    },
    async salvar(row) {
      const q = row.id ? sb.from('lifeos_missoes').update(row).eq('id', row.id) : sb.from('lifeos_missoes').insert(row);
      const { data, error } = await q.select().single();
      if (error) erroMissao(error);
      return data;
    },
    /** tira a missão da lista (os pontos já ganhos continuam no projeto) */
    async tirar(id) { ok(await sb.from('lifeos_missoes').update({ ativa: false }).eq('id', id)); },
    /** o banco preenche projeto, título, pontos e período a partir da própria missão */
    async cumprir(missaoId) {
      const { data, error } = await sb.from('lifeos_missao_pontos').insert({ missao_id: missaoId }).select().single();
      if (error) erroMissao(error);
      return data;
    },
    async desfazer(pontoId) { ok(await sb.from('lifeos_missao_pontos').delete().eq('id', pontoId)); },
    /** automáticas: o servidor confere os períodos que fecharam (lê o Ritmo) e pontua as que ficaram dentro */
    async conferir() {
      const { data, error } = await sb.functions.invoke('lifeos-missoes-conferir', { body: {} });
      if (error) throw error;
      return data;
    },
  };
}
function missoesDemo() {
  const hoje = ymd(new Date());
  let seq = 0;
  const id = () => `ms-${++seq}`;
  const missoes = [
    { id: 'ms-a', projeto_id: 'p2', titulo: 'Café em casa de segunda a sexta', pontos: 40, frequencia: 'semanal', responsavel_id: null, tipo: 'manual', inicio: '2026-11-02', ativa: true },
    { id: 'ms-b', projeto_id: 'p2', titulo: 'Levar marmita 4 dias na semana', pontos: 60, frequencia: 'semanal', responsavel_id: 'm1', tipo: 'manual', inicio: '2026-11-02', ativa: true },
    { id: 'ms-c', projeto_id: 'p1', titulo: 'Vender a bicicleta parada', pontos: 150, frequencia: 'unica', responsavel_id: 'm2', tipo: 'manual', inicio: '2026-11-10', ativa: true },
    { id: 'ms-d', projeto_id: 'p1', titulo: '1 semana de gastos em Mercado dentro do ritmo', pontos: 50, frequencia: 'semanal', responsavel_id: null, tipo: 'ritmo', categoria: 'Mercado', dias: 7, inicio: ymd(somaDias(new Date(), -9)), ativa: true },
  ];
  const conferencias = [];
  const pontos = [
    { id: 'pt-1', missao_id: null, projeto_id: 'p2', titulo: 'Pontos de outubro', pontos: 800, periodo: '2026-10-01', quem: 'u2', created_at: '2026-10-31T12:00:00Z' },
    { id: 'pt-2', missao_id: 'ms-a', projeto_id: 'p2', titulo: 'Café em casa de segunda a sexta', pontos: 40, periodo: '2026-11-16', quem: 'u2', created_at: '2026-11-20T12:00:00Z' },
    { id: 'pt-3', missao_id: 'ms-b', projeto_id: 'p2', titulo: 'Levar marmita 4 dias na semana', pontos: 60, periodo: '2026-11-23', quem: 'u1', created_at: '2026-11-27T12:00:00Z' },
    { id: 'pt-4', missao_id: 'ms-a', projeto_id: 'p2', titulo: 'Café em casa de segunda a sexta', pontos: 40, periodo: '2026-11-23', quem: 'u1', created_at: '2026-11-28T12:00:00Z' },
    { id: 'pt-5', missao_id: null, projeto_id: 'p1', titulo: 'Pontos de outubro', pontos: 1200, periodo: '2026-10-01', quem: 'u1', created_at: '2026-10-31T12:00:00Z' },
  ];
  const copia = (l) => l.map((x) => ({ ...x }));
  const espera = () => new Promise((r) => setTimeout(r, 80));
  // mesma regra de período do banco (semana começa na segunda)
  const periodo = (m) => {
    const d = new Date();
    if (m.frequencia === 'semanal') return ymd(somaDias(d, -((d.getDay() + 6) % 7)));
    if (m.frequencia === 'quinzenal') return ymd(new Date(d.getFullYear(), d.getMonth(), d.getDate() <= 15 ? 1 : 16));
    if (m.frequencia === 'mensal') return ymd(new Date(d.getFullYear(), d.getMonth(), 1));
    return m.inicio;
  };
  return {
    async listar() { await espera(); return { missoes: copia(missoes.filter((m) => m.ativa)), pontos: copia(pontos), conferencias: copia(conferencias) }; },
    async salvar(row) {
      let m = row.id && missoes.find((x) => x.id === row.id);
      const pid = row.projeto_id || m?.projeto_id;
      if ((!m || m.projeto_id !== pid) && missoes.filter((x) => x.ativa && x.projeto_id === pid).length >= 3) erroMissao({ hint: 'limite_missoes' });
      if (m) Object.assign(m, row); else { m = { tipo: 'manual', responsavel_id: null, inicio: hoje, ativa: true, ciclo: 'corrido', ...row, id: id() }; missoes.push(m); }
      if (m.tipo === 'ritmo') { if (m.ciclo === 'mes') m.dias = 30; m.frequencia = m.ciclo === 'mes' ? 'mensal' : { 7: 'semanal', 15: 'quinzenal' }[m.dias] || 'mensal'; }
      return { ...m };
    },
    async tirar(mid) { const m = missoes.find((x) => x.id === mid); if (m) m.ativa = false; },
    async cumprir(mid) {
      await espera();
      const m = missoes.find((x) => x.id === mid && x.ativa);
      if (!m) throw new Error('Missão não encontrada.');
      if (m.tipo !== 'manual') throw new Error('Esta missão é conferida sozinha pelo app.');
      const per = periodo(m);
      if (pontos.some((p) => p.missao_id === mid && p.periodo === per)) erroMissao({ code: '23505' });
      const p = { id: id(), missao_id: mid, projeto_id: m.projeto_id, titulo: m.titulo, pontos: m.pontos, periodo: per, quem: 'u1', created_at: new Date().toISOString() };
      pontos.push(p);
      return { ...p };
    },
    async desfazer(pid) { const i = pontos.findIndex((x) => x.id === pid); if (i >= 0) pontos.splice(i, 1); },
    // imita a função lifeos-missoes-conferir: períodos fechados, gasto "do Ritmo" de mentira (78% do limite → dentro)
    async conferir() {
      await new Promise((r) => setTimeout(r, 600));
      const novas = [];
      for (const m of missoes.filter((x) => x.ativa && x.tipo === 'ritmo')) {
        for (const { ini, fim } of periodosFechados(m, hoje)) {
          if (conferencias.some((c) => c.missao_id === m.id && c.periodo_inicio === ini)) continue;
          const meta = { Mercado: 1500, 'Alimentação': 900, Lazer: 600, Transporte: 400, 'Cuidados pessoais': 250 }[m.categoria] || 300;
          const limite = limiteDaMissao(m, meta), gasto = Math.round(limite * 0.78 * 100) / 100, dentro = gasto <= limite;
          const c = { missao_id: m.id, projeto_id: m.projeto_id, periodo_inicio: ini, periodo_fim: fim, gasto, limite, dentro, pontos: dentro ? m.pontos : 0, created_at: new Date().toISOString() };
          conferencias.push(c); novas.push(c);
          if (dentro) pontos.push({ id: id(), missao_id: m.id, projeto_id: m.projeto_id, titulo: m.titulo, pontos: m.pontos, periodo: ini, quem: null, created_at: new Date().toISOString() });
        }
      }
      return { conferidas: novas };
    },
  };
}

// ---------- Recados (chat da família, em tempo real) ----------
function chatSupabase(sb) {
  return {
    /** as mensagens mais recentes, da mais antiga para a mais nova */
    async listar(limite = 200) {
      const l = ok(await sb.from('lifeos_mensagens').select('id, autor, texto, created_at').order('created_at', { ascending: false }).limit(limite));
      return l.reverse();
    },
    async enviar(texto) { return ok(await sb.from('lifeos_mensagens').insert({ texto }).select('id, autor, texto, created_at').single()); },
    async excluir(id) { ok(await sb.from('lifeos_mensagens').delete().eq('id', id)); },
    /** até onde cada um leu: { user_id: lido_ate } */
    async lidos() { return Object.fromEntries(ok(await sb.from('lifeos_chat_lido').select('user_id, lido_ate')).map((x) => [x.user_id, x.lido_ate])); },
    async marcarLido(quando) { ok(await sb.from('lifeos_chat_lido').upsert({ lido_ate: quando }, { onConflict: 'user_id' })); },
    assinar(fn) {
      const canal = sb.channel('lifeos-recados')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'lifeos_mensagens' }, () => fn())
        .subscribe();
      return () => sb.removeChannel(canal);
    },
  };
}

function chatDemo() {
  const agora = Date.now(), min = 60000;
  const msgs = [
    { id: 'r1', autor: 'u2', texto: 'Bom dia! Você consegue buscar o pão na volta?', created_at: new Date(agora - 26 * 60 * min).toISOString() },
    { id: 'r2', autor: 'u1', texto: 'Consigo sim 👍', created_at: new Date(agora - 25 * 60 * min).toISOString() },
    { id: 'r3', autor: 'u2', texto: 'Levar o Thor no banho sexta 10h', created_at: new Date(agora - 40 * min).toISOString() },
    { id: 'r4', autor: 'u2', texto: 'Não esquece que hoje tem dentista às 15h!', created_at: new Date(agora - 12 * min).toISOString() },
  ];
  const lidos = { u1: new Date(agora - 60 * min).toISOString(), u2: new Date(agora - 5 * min).toISOString() };
  let seq = 0;
  return {
    async listar() { return msgs.map((m) => ({ ...m })); },
    async enviar(texto) { const m = { id: `rd-${++seq}`, autor: 'u1', texto, created_at: new Date().toISOString() }; msgs.push(m); return { ...m }; },
    async excluir(id) { const k = msgs.findIndex((m) => m.id === id); if (k >= 0) msgs.splice(k, 1); },
    async lidos() { return { ...lidos }; },
    async marcarLido(q) { lidos.u1 = q; },
    assinar() { return () => {}; },
  };
}

// ---------- Lista de compras (da família, em tempo real) ----------
function comprasSupabase(sb) {
  return {
    async listar() {
      const [l, m] = await Promise.all([
        sb.from('lifeos_compras').select('*').order('created_at'),
        sb.from('lifeos_compras_memoria').select('nome_norm, nome, secao, vezes, secao_manual').order('vezes', { ascending: false }).limit(1000),
      ]);
      return { itens: ok(l), memoria: ok(m) };
    },
    async adicionar(rows) { return ok(await sb.from('lifeos_compras').insert(rows).select()); },
    async atualizar(id, patch) { return ok(await sb.from('lifeos_compras').update(patch).eq('id', id).select().single()); },
    async excluir(id) { ok(await sb.from('lifeos_compras').delete().eq('id', id)); },
    async limparComprados() { ok(await sb.from('lifeos_compras').delete().eq('comprado', true)); },
    /** avisa quando a lista muda em qualquer celular da família (o RLS filtra) */
    assinar(fn) {
      const canal = sb.channel('lifeos-compras')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'lifeos_compras' }, () => fn())
        .subscribe();
      return () => sb.removeChannel(canal);
    },
  };
}

function comprasDemo() {
  let seq = 0;
  const id = () => `c-${++seq}`;
  const n = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
  const it = (nome, secao, quantidade = null, comprado = false) => ({ id: id(), nome, nome_norm: n(nome), secao, quantidade, comprado, comprado_em: comprado ? new Date().toISOString() : null, adicionado_por: 'u2', created_at: new Date().toISOString() });
  const itens = [it('Banana', 'hortifruti', '1 dz'), it('Tomate', 'hortifruti'), it('Pão francês', 'padaria', '6'), it('Leite', 'frios', '2 L'),
    it('Arroz', 'mercearia', '5 kg'), it('Detergente', 'limpeza'), it('Café', 'mercearia', null, true)];
  const memoria = [['Leite', 'frios', 14], ['Pão francês', 'padaria', 12], ['Banana', 'hortifruti', 10], ['Ovos', 'hortifruti', 9], ['Café', 'mercearia', 8],
    ['Iogurte', 'frios', 7], ['Tomate', 'hortifruti', 6], ['Papel higiênico', 'higiene', 5], ['Arroz', 'mercearia', 4], ['Queijo mussarela', 'frios', 4],
    ['Sabão em pó', 'limpeza', 3], ['Cerveja', 'bebidas', 3], ['Detergente', 'limpeza', 2], ['Frango', 'acougue', 2]]
    .map(([nome, secao, vezes]) => ({ nome, nome_norm: n(nome), secao, vezes, secao_manual: false }));
  const lembrar = (r) => { if (!memoria.some((m) => m.nome_norm === r.nome_norm)) memoria.push({ nome: r.nome, nome_norm: r.nome_norm, secao: r.secao, vezes: 0, secao_manual: false }); };
  return {
    async listar() { return { itens: itens.map((x) => ({ ...x })), memoria: memoria.map((x) => ({ ...x })) }; },
    async adicionar(rows) {
      return rows.map((r) => {
        if (itens.some((x) => !x.comprado && x.nome_norm === r.nome_norm)) { const e = new Error('duplicado'); e.code = '23505'; throw e; }
        const x = { ...it(r.nome, r.secao, r.quantidade), nome_norm: r.nome_norm }; itens.push(x); lembrar(x); return { ...x };
      });
    },
    async atualizar(cid, patch) {
      const x = itens.find((i) => i.id === cid);
      if ('comprado' in patch && patch.comprado !== x.comprado) { const m = memoria.find((y) => y.nome_norm === x.nome_norm); if (m) m.vezes += patch.comprado ? 1 : -1; }
      if (patch.secao && patch.secao !== x.secao) { const m = memoria.find((y) => y.nome_norm === x.nome_norm); if (m) Object.assign(m, { secao: patch.secao, secao_manual: true }); }
      Object.assign(x, patch); if ('comprado' in patch) x.comprado_em = patch.comprado ? new Date().toISOString() : null;
      return { ...x };
    },
    async excluir(cid) { itens.splice(itens.findIndex((i) => i.id === cid), 1); },
    async limparComprados() { for (let k = itens.length - 1; k >= 0; k--) if (itens[k].comprado) itens.splice(k, 1); },
    assinar() { return () => {}; },
  };
}

// ---------- Pets (da família) ----------
// Arquivos no bucket "saude": {familia}/pets/{pet}/{pasta}/{lote}/NN.ext. Lembretes na agenda pelos gatilhos do banco.
function petsSupabase(sb) {
  const T = { pets: 'lifeos_pets', cuidados: 'lifeos_pets_cuidados', consultas: 'lifeos_pets_consultas', peso: 'lifeos_pets_peso', contatos: 'lifeos_pets_contatos' };
  const salvar = async (t, row) => ok(await (row.id ? sb.from(t).update(row).eq('id', row.id) : sb.from(t).insert(row)).select().single());
  const remover = async (caminhos) => { const l = caminhos.filter(Boolean); if (l.length) ok(await sb.storage.from('saude').remove(l)); };
  const arquivos = (lista, campo) => lista.flatMap((x) => (x[campo] || []).map((a) => a.caminho));
  return {
    async listar() {
      const [p, c] = await Promise.all([sb.from(T.pets).select('*').order('created_at'), sb.from(T.contatos).select('*').order('nome')]);
      return { pets: ok(p), contatos: ok(c) };
    },
    async dados(petId) {
      const [c, v, p] = await Promise.all([
        sb.from(T.cuidados).select('*').eq('pet_id', petId).order('data_aplicada', { ascending: false }).order('created_at', { ascending: false }),
        sb.from(T.consultas).select('*').eq('pet_id', petId).order('data', { ascending: false }),
        sb.from(T.peso).select('*').eq('pet_id', petId).order('data'),
      ]);
      return { cuidados: ok(c), consultas: ok(v), pesos: ok(p) };
    },
    /** de qual pet é um item da agenda */
    async petDe(origemTipo, origemId) {
      const t = origemTipo === 'pet_cuidado' ? T.cuidados : T.consultas;
      return ok(await sb.from(t).select('pet_id').eq('id', origemId).maybeSingle())?.pet_id || null;
    },
    salvarPet: (r) => salvar(T.pets, r),
    async excluirPet(pet) {
      const [c, v] = await Promise.all([sb.from(T.cuidados).select('comprovante').eq('pet_id', pet.id), sb.from(T.consultas).select('anexos').eq('pet_id', pet.id)]);
      await remover([pet.foto, ...arquivos(ok(c), 'comprovante'), ...arquivos(ok(v), 'anexos')]);
      ok(await sb.from(T.pets).delete().eq('id', pet.id));
    },
    salvarCuidado: (r) => salvar(T.cuidados, r),
    async excluirCuidado(c) { await remover(arquivos([c], 'comprovante')); ok(await sb.from(T.cuidados).delete().eq('id', c.id)); },
    salvarConsulta: (r) => salvar(T.consultas, r),
    async excluirConsulta(c) { await remover(arquivos([c], 'anexos')); ok(await sb.from(T.consultas).delete().eq('id', c.id)); },
    salvarPeso: (r) => salvar(T.peso, r),
    async excluirPeso(id) { ok(await sb.from(T.peso).delete().eq('id', id)); },
    salvarContato: (r) => salvar(T.contatos, r),
    async excluirContato(id) { ok(await sb.from(T.contatos).delete().eq('id', id)); },
    async enviar(familiaId, petId, pasta, lista) {
      const lote = crypto.randomUUID(), out = [];
      for (let i = 0; i < lista.length; i++) {
        const a = lista[i];
        const ext = a.tipo === 'application/pdf' ? 'pdf' : (a.tipo.split('/')[1] || 'jpg').replace('jpeg', 'jpg');
        const caminho = `${familiaId}/pets/${petId}/${pasta}/${lote}/${String(i + 1).padStart(2, '0')}.${ext}`;
        ok(await sb.storage.from('saude').upload(caminho, a.blob, { contentType: a.tipo, upsert: false }));
        out.push({ caminho, nome: a.nome, tipo: a.tipo, tamanho: a.blob.size });
      }
      return out;
    },
    remover,
    async link(caminho) { return ok(await sb.storage.from('saude').createSignedUrl(caminho, 600)).signedUrl; },
  };
}

function petsDemo(itensAgenda, novoItem) {
  const hojeD = new Date(), d = (n) => ymd(somaDias(hojeD, n));
  let seq = 0; const id = () => `pt-${++seq}`;
  const pets = [{ id: 'pet1', nome: 'Thor', especie: 'Cachorro', raca: 'Golden retriever', nascimento: '2021-03-10', alergias: 'Frango', racao: 'Premier adulto, 300 g/dia', observacoes: null, foto: null },
    { id: 'pet2', nome: 'Mia', especie: 'Gata', raca: 'SRD', nascimento: '2023-08-01', alergias: null, racao: null, observacoes: null, foto: null }];
  const mes = (base, n) => { const x = new Date(`${base}T12:00:00`); x.setMonth(x.getMonth() + n); return ymd(x); };
  const prox = (x) => (x.validade_qtd ? (x.validade_unidade === 'meses' ? mes(x.data_aplicada, x.validade_qtd) : ymd(somaDias(new Date(`${x.data_aplicada}T12:00:00`), x.validade_qtd))) : null);
  const cuid = (pet, tipo, nome, data, q, u) => { const c = { id: id(), pet_id: pet, tipo, nome, data_aplicada: data, validade_qtd: q, validade_unidade: u, observacoes: null, comprovante: [], created_at: data }; c.proximo = prox(c); return c; };
  const cuidados = [cuid('pet1', 'vacina', 'V10', d(-360), 12, 'meses'), cuid('pet1', 'vacina', 'Antirrábica', d(-200), 12, 'meses'),
    cuid('pet1', 'vermifugo', 'Drontal', d(-95), 90, 'dias'), cuid('pet1', 'antipulgas', 'Bravecto', d(-60), 3, 'meses'), cuid('pet2', 'vacina', 'V4', d(-30), 12, 'meses')];
  const consultas = [{ id: id(), pet_id: 'pet1', data: d(-60), hora: null, veterinario: 'Dra. Ana (Clínica Patas)', motivo: 'Coceira na orelha', orientacoes: 'Limpar 2x por dia por 10 dias.', anexos: [], retorno_data: d(12) }];
  const pesos = [['pet1', -300, 30.2], ['pet1', -180, 31.5], ['pet1', -60, 32.4], ['pet1', -5, 31.8], ['pet2', -30, 3.9]].map(([p, n, v]) => ({ id: id(), pet_id: p, data: d(n), peso_kg: v }));
  const contatos = [{ id: id(), nome: 'Clínica Patas', tipo: 'veterinario', telefone: '(11) 3333-4444', whatsapp: true, endereco: 'Rua das Flores, 100, São Paulo' },
    { id: id(), nome: 'Hospital Vet 24h', tipo: 'clinica_24h', telefone: '(11) 5555-6666', whatsapp: false, endereco: 'Av. Paulista, 1000, São Paulo' }];
  // imita os gatilhos: um lembrete por produto (a aplicação mais recente), consulta futura e retorno
  const sync = () => {
    for (let k = itensAgenda.length - 1; k >= 0; k--) if (itensAgenda[k].origem_modulo === 'pets') itensAgenda.splice(k, 1);
    const ult = new Map();
    for (const c of [...cuidados].sort((a, b) => a.data_aplicada.localeCompare(b.data_aplicada))) ult.set(`${c.pet_id}|${c.tipo}|${c.nome.toLowerCase()}`, c);
    const base = { origem_modulo: 'pets', compartilhado: true, avisar_todos: true };
    for (const c of ult.values()) if (c.proximo) {
      const pet = pets.find((p) => p.id === c.pet_id);
      itensAgenda.push(novoItem({ ...base, titulo: `🐾 ${pet.nome}: ${c.nome} vence`, inicio: montarInicio(c.proximo, null), dia_inteiro: true, origem_tipo: 'pet_cuidado', origem_id: c.id }));
    }
    for (const c of consultas) {
      const pet = pets.find((p) => p.id === c.pet_id);
      if (c.retorno_data) itensAgenda.push(novoItem({ ...base, titulo: `🐾 Retorno no veterinário: ${pet.nome}`, inicio: montarInicio(c.retorno_data, null), dia_inteiro: true, origem_tipo: 'pet_retorno', origem_id: c.id }));
      if (c.data > ymd(new Date())) itensAgenda.push(novoItem({ ...base, titulo: `🐾 Veterinário: ${pet.nome}${c.motivo ? ` – ${c.motivo}` : ''}`, tipo: 'compromisso', inicio: montarInicio(c.data, c.hora), dia_inteiro: !c.hora, origem_tipo: 'pet_consulta', origem_id: c.id }));
    }
  };
  sync();
  const lista = { pets, cuidados, consultas, pesos, contatos };
  const salvar = (nome, row, extra) => {
    const l = lista[nome]; let x = row.id && l.find((y) => y.id === row.id);
    if (x) Object.assign(x, row); else { x = { ...row, id: id() }; l.push(x); }
    extra?.(x); sync(); return { ...x };
  };
  const tirar = (nome, xid) => { const l = lista[nome]; l.splice(l.findIndex((y) => y.id === xid), 1); sync(); };
  const copia = (l) => l.map((x) => ({ ...x }));
  return {
    async listar() { return { pets: copia(pets), contatos: copia(contatos) }; },
    async dados(p) {
      return { cuidados: copia(cuidados.filter((c) => c.pet_id === p)).sort((a, b) => b.data_aplicada.localeCompare(a.data_aplicada)),
        consultas: copia(consultas.filter((c) => c.pet_id === p)).sort((a, b) => b.data.localeCompare(a.data)),
        pesos: copia(pesos.filter((c) => c.pet_id === p)).sort((a, b) => a.data.localeCompare(b.data)) };
    },
    async petDe(tipo, oid) { return (tipo === 'pet_cuidado' ? cuidados : consultas).find((x) => x.id === oid)?.pet_id || null; },
    async salvarPet(r) { return salvar('pets', r); },
    async excluirPet(p) {
      for (const k of ['cuidados', 'consultas', 'pesos']) for (let i = lista[k].length - 1; i >= 0; i--) if (lista[k][i].pet_id === p.id) lista[k].splice(i, 1);
      tirar('pets', p.id);
    },
    async salvarCuidado(r) { return salvar('cuidados', { comprovante: [], created_at: new Date().toISOString(), ...r }, (x) => { x.proximo = prox(x); }); },
    async excluirCuidado(c) { tirar('cuidados', c.id); },
    async salvarConsulta(r) { return salvar('consultas', { anexos: [], ...r }); },
    async excluirConsulta(c) { tirar('consultas', c.id); },
    async salvarPeso(r) { return salvar('pesos', r); },
    async excluirPeso(pid) { tirar('pesos', pid); },
    async salvarContato(r) { return salvar('contatos', r); },
    async excluirContato(cid) { tirar('contatos', cid); },
    async enviar(f, p, pasta, l) { return l.map((a, i) => ({ caminho: `demo/${pasta}/${i}`, nome: a.nome, tipo: a.tipo, tamanho: a.blob.size })); },
    async remover() {},
    async link() { return null; },
  };
}

/** Números inventados, no mesmo formato que a Ritmo API devolve (só para o modo demonstração). */
function ritmoDemo(mes, params = {}) {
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
  // período (missões "dentro do ritmo"): ~60% do ritmo, proporcional aos dias
  const dias = params.inicio && params.fim ? Math.round((new Date(params.fim) - new Date(params.inicio)) / 864e5) + 1 : 0;
  const periodo = dias ? { inicio: params.inicio, fim: params.fim, categorias: Object.fromEntries(cats.map(([, nome, meta]) => [nome, Math.round(meta / 30 * dias * 0.6 * 100) / 100])) } : undefined;
  return {
    versao: 1, geradoEm: new Date().toISOString(), periodo,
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
