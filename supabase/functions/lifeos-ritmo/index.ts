// Life OS ← Ritmo (somente leitura).
// Exige login do Supabase E que o usuário esteja na lista RITMO_USER_IDS.
// Busca os números na hora na "Ritmo API" (Apps Script). Nada é gravado no Supabase.
//
// Segredos (Supabase → Edge Functions → Secrets):
//   RITMO_API_URL    — URL /exec da implantação da Ritmo API
//   RITMO_API_TOKEN  — mesmo valor da propriedade LIFEOS_TOKEN na Ritmo API
//   RITMO_USER_IDS   — ids (uuid) dos usuários do Supabase que podem ver as finanças, separados por vírgula
import { createClient } from 'npm:@supabase/supabase-js@2.45.4';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const API_URL = Deno.env.get('RITMO_API_URL') ?? '';
const API_TOKEN = Deno.env.get('RITMO_API_TOKEN') ?? '';
const PERMITIDOS = (Deno.env.get('RITMO_USER_IDS') ?? '').split(',').map((s) => s.trim()).filter(Boolean);
const ORIGENS = ['https://lebopi87.github.io', 'http://localhost:5317'];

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

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors(req) });
  if (req.method !== 'POST') return json(req, { erro: 'método' }, 405);

  const jwt = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
  const { data: { user } } = await admin.auth.getUser(jwt);
  if (!user) return json(req, { erro: 'não autenticado' }, 401);
  if (!PERMITIDOS.includes(user.id)) return json(req, { erro: 'sem acesso às finanças' }, 403);
  if (!API_URL || !API_TOKEN) return json(req, { erro: 'Ritmo ainda não configurado (faltam segredos)' }, 503);

  const { data, mes, inicio, fim } = await req.json().catch(() => ({}));
  const dia = (x: unknown) => (typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x) ? x : null);
  const corpo = {
    token: API_TOKEN,
    data: dia(data),
    mes: typeof mes === 'string' && /^\d{4}-\d{2}$/.test(mes) ? mes : null,
    // período opcional: a Ritmo API devolve também o gasto de cada categoria entre as duas datas
    inicio: dia(inicio),
    fim: dia(fim),
  };

  try {
    // O Apps Script responde com um redirecionamento (302) para o resultado; o fetch segue sozinho.
    const r = await fetch(API_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(corpo),
      redirect: 'follow',
      signal: AbortSignal.timeout(25_000),
    });
    const texto = await r.text();
    let dados: Record<string, unknown>;
    try { dados = JSON.parse(texto); } catch {
      console.error('Ritmo API respondeu algo que não é JSON', r.status, texto.slice(0, 200));
      return json(req, { erro: 'O Ritmo não respondeu como esperado' }, 502);
    }
    if (dados.erro) {
      console.error('Ritmo API erro:', dados.erro);
      return json(req, { erro: `Ritmo: ${dados.erro}` }, 502);
    }
    return json(req, dados);
  } catch (e) {
    console.error('falha ao chamar a Ritmo API', e);
    return json(req, { erro: 'Não consegui falar com o Ritmo' }, 504);
  }
});
