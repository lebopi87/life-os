// Life OS — Missões "dentro do ritmo": confere os períodos que já fecharam.
// Para cada missão automática, pega o gasto da categoria no período (Ritmo API, só leitura) e a meta do mês:
//   limite = meta mensal × dias do período ÷ 30 (ciclo "mes": o mês do calendário inteiro, limite = meta do mês). Dentro → grava os pontos. Acima → registra e o próximo período recomeça.
// Exige login do Supabase E que o usuário esteja em RITMO_USER_IDS (quem pode ver as finanças).
// Grava só em lifeos_missao_conferencias e lifeos_missao_pontos (com a service role; o banco confere o resto).
//
// Segredos (os mesmos da função lifeos-ritmo): RITMO_API_URL, RITMO_API_TOKEN, RITMO_USER_IDS
import { createClient } from 'npm:@supabase/supabase-js@2.45.4';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const API_URL = Deno.env.get('RITMO_API_URL') ?? '';
const API_TOKEN = Deno.env.get('RITMO_API_TOKEN') ?? '';
const PERMITIDOS = (Deno.env.get('RITMO_USER_IDS') ?? '').split(',').map((s) => s.trim()).filter(Boolean);
const ORIGENS = ['https://lebopi87.github.io', 'http://localhost:5317'];
const MAX_PERIODOS = 3; // por missão, os mais recentes ainda não conferidos (o app costuma ser aberto bem antes disso)

const admin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });

function cors(req: Request) {
  const o = req.headers.get('origin') ?? '';
  return {
    'Access-Control-Allow-Origin': ORIGENS.includes(o) ? o : ORIGENS[0],
    'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  };
}
const json = (req: Request, body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status, headers: { ...cors(req), 'content-type': 'application/json', 'cache-control': 'no-store' },
  });

const hojeSP = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
const somaDias = (s: string, n: number) => { const d = new Date(`${s}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const centavos = (n: number) => Math.round(n * 100) / 100;

type Missao = { id: string; familia_id: string; projeto_id: string; titulo: string; pontos: number; categoria: string; dias: number; inicio: string; ciclo: string };
/** último dia do mês de uma data AAAA-MM-DD */
const fimDoMes = (s: string) => { const [a, m] = s.split('-').map(Number); return new Date(Date.UTC(a, m, 0)).toISOString().slice(0, 10); };

/** períodos fechados (fim antes de hoje), do mais antigo ao mais novo */
function fechados(m: Missao, hoje: string) {
  const out: { ini: string; fim: string }[] = [];
  if (m.ciclo === 'mes') { // meses do calendário, a partir do mês em que a missão começou
    for (let ini = m.inicio.slice(0, 8) + '01', i = 0; i < 1000; i++) {
      const fim = fimDoMes(ini);
      if (fim >= hoje) break;
      out.push({ ini, fim });
      ini = somaDias(fim, 1);
    }
    return out;
  }
  let ini = m.inicio;
  for (let i = 0; i < 1000; i++) {
    const fim = somaDias(ini, m.dias - 1);
    if (fim >= hoje) break;
    out.push({ ini, fim });
    ini = somaDias(ini, m.dias);
  }
  return out;
}

async function ritmo(inicio: string, fim: string) {
  const r = await fetch(API_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ token: API_TOKEN, data: fim, mes: null, inicio, fim }),
    redirect: 'follow',
    signal: AbortSignal.timeout(25_000),
  });
  const dados = JSON.parse(await r.text());
  if (dados.erro) throw new Error(String(dados.erro));
  return dados as { mes?: { existe?: boolean; categorias?: { nome: string; meta: number }[] }; periodo?: { categorias: Record<string, number> } };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors(req) });
  if (req.method !== 'POST') return json(req, { erro: 'método' }, 405);

  const jwt = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
  const { data: { user } } = await admin.auth.getUser(jwt);
  if (!user) return json(req, { erro: 'não autenticado' }, 401);
  if (!PERMITIDOS.includes(user.id)) return json(req, { conferidas: [], semAcesso: true });
  if (!API_URL || !API_TOKEN) return json(req, { erro: 'Ritmo ainda não configurado (faltam segredos)' }, 503);

  const { data: mem } = await admin.from('lifeos_membros').select('familia_id').eq('user_id', user.id).limit(1).maybeSingle();
  if (!mem) return json(req, { erro: 'sem família' }, 403);

  const { data: ms, error } = await admin.from('lifeos_missoes')
    .select('id, familia_id, projeto_id, titulo, pontos, categoria, dias, inicio, ciclo')
    .eq('familia_id', mem.familia_id).eq('tipo', 'ritmo').eq('ativa', true);
  if (error) { console.error('missões', error.message); return json(req, { erro: 'falha ao ler as missões' }, 500); }
  if (!ms?.length) return json(req, { conferidas: [] });

  const { data: feitas } = await admin.from('lifeos_missao_conferencias').select('missao_id, periodo_inicio').in('missao_id', ms.map((m) => m.id));
  const ja = new Set((feitas ?? []).map((f) => `${f.missao_id}|${f.periodo_inicio}`));
  const hoje = hojeSP();
  const pend: { m: Missao; ini: string; fim: string }[] = [];
  for (const m of ms as Missao[]) {
    fechados(m, hoje).filter((p) => !ja.has(`${m.id}|${p.ini}`)).slice(-MAX_PERIODOS).forEach((p) => pend.push({ m, ...p }));
  }
  if (!pend.length) return json(req, { conferidas: [] });

  // uma busca no Ritmo por intervalo diferente (em paralelo)
  const chaves = [...new Set(pend.map((p) => `${p.ini}|${p.fim}`))];
  const respostas = new Map<string, Awaited<ReturnType<typeof ritmo>> | null>();
  await Promise.all(chaves.map(async (k) => {
    const [ini, fim] = k.split('|');
    try { respostas.set(k, await ritmo(ini, fim)); } catch (e) { console.error('Ritmo', k, String(e)); respostas.set(k, null); }
  }));

  const conferidas = [];
  for (const { m, ini, fim } of pend) {
    const r = respostas.get(`${ini}|${fim}`);
    if (!r?.periodo || !r.mes?.existe) continue; // sem resposta (ou mês sem aba no Ritmo): tenta de novo depois
    const meta = r.mes.categorias?.find((c) => c.nome === m.categoria)?.meta;
    if (!meta || meta <= 0) continue; // categoria sem meta neste mês
    const limite = centavos(m.ciclo === 'mes' ? meta : (meta * m.dias) / 30);
    const gasto = centavos(Number(r.periodo.categorias?.[m.categoria] ?? 0));
    const dentro = gasto <= limite;
    // a conferência é única por período: se outro aparelho chegou antes, não pontua de novo
    const { data: novo, error: e1 } = await admin.from('lifeos_missao_conferencias')
      .upsert({ familia_id: m.familia_id, missao_id: m.id, periodo_inicio: ini, periodo_fim: fim, gasto, limite, dentro },
        { onConflict: 'missao_id,periodo_inicio', ignoreDuplicates: true })
      .select('id');
    if (e1) { console.error('conferência', e1.message); continue; }
    if (!novo?.length) continue;
    if (dentro) {
      const { error: e2 } = await admin.from('lifeos_missao_pontos')
        .insert({ familia_id: m.familia_id, missao_id: m.id, projeto_id: m.projeto_id, titulo: m.titulo, pontos: m.pontos, periodo: ini });
      if (e2) console.error('pontos', e2.message);
    }
    conferidas.push({ missao_id: m.id, projeto_id: m.projeto_id, periodo_inicio: ini, periodo_fim: fim, gasto, limite, dentro, pontos: dentro ? m.pontos : 0 });
  }
  return json(req, { conferidas });
});
