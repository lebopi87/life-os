// Life OS — convida um membro da família pelo Supabase Auth (a pessoa cria a própria senha).
// Exige login de alguém da MESMA família do membro convidado. Liga a conta nova ao membro.
import { createClient } from 'npm:@supabase/supabase-js@2.45.4';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const APP_URL = 'https://lebopi87.github.io/life-os/';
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
  new Response(JSON.stringify(body), { status, headers: { ...cors(req), 'content-type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors(req) });
  if (req.method !== 'POST') return json(req, { erro: 'método' }, 405);

  const jwt = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
  const { data: { user } } = await admin.auth.getUser(jwt);
  if (!user) return json(req, { erro: 'não autenticado' }, 401);

  const { membro_id, email } = await req.json().catch(() => ({}));
  const mail = String(email ?? '').trim().toLowerCase();
  if (!membro_id || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(mail)) return json(req, { erro: 'Informe o membro e um e-mail válido.' }, 400);

  // quem convida precisa ser da mesma família do membro, e o membro ainda não pode ter login
  const { data: eu } = await admin.from('lifeos_membros').select('familia_id').eq('user_id', user.id).maybeSingle();
  const { data: alvo } = await admin.from('lifeos_membros').select('id, familia_id, user_id, nome').eq('id', membro_id).maybeSingle();
  if (!eu || !alvo || alvo.familia_id !== eu.familia_id) return json(req, { erro: 'Membro não encontrado na sua família.' }, 403);
  if (alvo.user_id) return json(req, { erro: `${alvo.nome} já tem login.` }, 409);

  const { data, error } = await admin.auth.admin.inviteUserByEmail(mail, { redirectTo: APP_URL, data: { nome: alvo.nome } });
  if (error) {
    console.error('convite falhou:', error.status, error.code); // sem e-mail nos logs
    const jaExiste = /already|registered|exists/i.test(error.message);
    return json(req, { erro: jaExiste ? 'Esse e-mail já tem conta no Life OS.' : 'Não consegui enviar o convite.' }, jaExiste ? 409 : 502);
  }
  const { error: e2 } = await admin.from('lifeos_membros').update({ user_id: data.user.id, email: mail }).eq('id', alvo.id).is('user_id', null);
  if (e2) {
    console.error('ligar membro falhou:', e2.code);
    return json(req, { erro: 'Convite enviado, mas não consegui ligar a conta ao membro.' }, 500);
  }
  return json(req, { ok: true, nome: alvo.nome });
});
