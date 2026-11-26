// Life OS → Google Agenda (mão única).
// Publicada com verify_jwt = false porque o Google chama o retorno do OAuth (GET) sem login do Supabase.
// Todas as outras rotas (POST) conferem o token do usuário aqui dentro.
//
// Segredos (Supabase → Edge Functions → Secrets): GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET
import { createClient } from 'npm:@supabase/supabase-js@2.45.4';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const CLIENT_ID = Deno.env.get('GOOGLE_CLIENT_ID') ?? '';
const CLIENT_SECRET = Deno.env.get('GOOGLE_CLIENT_SECRET') ?? '';

const APP_URL = 'https://lebopi87.github.io/life-os/';
const REDIRECT_URI = `${SUPABASE_URL}/functions/v1/lifeos-gcal`;
const ORIGENS = ['https://lebopi87.github.io', 'http://localhost:5317'];
const FUSO = 'America/Sao_Paulo';
const ESCOPOS = 'openid email https://www.googleapis.com/auth/calendar.app.created';
const LOTE = 40;

const admin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });

// ---------- http ----------
function cors(req: Request) {
  const o = req.headers.get('origin') ?? '';
  return {
    'Access-Control-Allow-Origin': ORIGENS.includes(o) ? o : ORIGENS[0],
    'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    Vary: 'Origin',
  };
}
const json = (req: Request, body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors(req), 'content-type': 'application/json' } });
const voltarAoApp = (resultado: string) =>
  new Response(null, { status: 302, headers: { Location: `${APP_URL}?google=${encodeURIComponent(resultado)}` } });

// ---------- state assinado (liga o retorno do Google ao usuário certo) ----------
const b64url = (u: Uint8Array) => btoa(String.fromCharCode(...u)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
async function assinar(msg: string) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(`lifeos-state:${CLIENT_SECRET}`),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return b64url(new Uint8Array(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(msg))));
}
async function criarState(uid: string) {
  const msg = `${uid}.${Date.now() + 10 * 60_000}`;
  return `${msg}.${await assinar(msg)}`;
}
async function lerState(state: string): Promise<string | null> {
  const [uid, exp, sig] = state.split('.');
  if (!uid || !exp || !sig || Number(exp) < Date.now()) return null;
  const esperado = await assinar(`${uid}.${exp}`);
  if (esperado.length !== sig.length) return null;
  let dif = 0;
  for (let i = 0; i < sig.length; i++) dif |= esperado.charCodeAt(i) ^ sig.charCodeAt(i);
  return dif === 0 ? uid : null;
}

// ---------- Google ----------
class ErroGoogle extends Error { constructor(msg: string, public status: number) { super(msg); } }

async function token(params: Record<string, string>) {
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: CLIENT_ID, client_secret: CLIENT_SECRET, ...params }),
  });
  const d = await r.json();
  if (!r.ok) throw new ErroGoogle(d.error || 'token', r.status);
  return d;
}

async function gcal(acesso: string, method: string, caminho: string, corpo?: unknown) {
  const r = await fetch(`https://www.googleapis.com/calendar/v3${caminho}`, {
    method,
    headers: { authorization: `Bearer ${acesso}`, 'content-type': 'application/json' },
    body: corpo ? JSON.stringify(corpo) : undefined,
  });
  if (r.status === 204) return null;
  const t = await r.text();
  const d = t ? JSON.parse(t) : null;
  if (!r.ok) throw new ErroGoogle(d?.error?.message || r.statusText, r.status);
  return d;
}

const dataLocal = (d: Date) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: FUSO, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
const REGRA: Record<string, string> = { diaria: 'DAILY', semanal: 'WEEKLY', mensal: 'MONTHLY', anual: 'YEARLY' };
const COR: Record<string, string> = { compromisso: '9', tarefa: '2', aniversario: '4' };

// deno-lint-ignore no-explicit-any
function evento(i: any) {
  const ini = new Date(i.inicio);
  let start, end;
  if (i.dia_inteiro) {
    const d = dataLocal(ini);
    const [y, m, dd] = d.split('-').map(Number);
    start = { date: d };
    end = { date: new Date(Date.UTC(y, m - 1, dd + 1)).toISOString().slice(0, 10) };
  } else {
    const fim = i.fim ? new Date(i.fim) : new Date(ini.getTime() + (i.tipo === 'compromisso' ? 60 : 30) * 60_000);
    start = { dateTime: ini.toISOString(), timeZone: FUSO };
    end = { dateTime: fim.toISOString(), timeZone: FUSO };
  }
  const feito = i.status === 'feito';
  return {
    summary: (feito ? '✓ ' : '') + i.titulo,
    description: [i.descricao, 'Criado no Life OS'].filter(Boolean).join('\n\n'),
    start, end,
    recurrence: REGRA[i.recorrencia] ? [`RRULE:FREQ=${REGRA[i.recorrencia]}`] : [],
    reminders: { useDefault: false, overrides: !feito && i.lembrete_min != null ? [{ method: 'popup', minutes: i.lembrete_min }] : [] },
    colorId: COR[i.tipo],
    transparency: i.tipo === 'compromisso' ? 'opaque' : 'transparent',
    extendedProperties: { private: { lifeos_id: i.id } },
  };
}

// ---------- conexão ----------
async function conexao(uid: string) {
  const { data } = await admin.from('lifeos_google').select('*').eq('user_id', uid).maybeSingle();
  return data;
}
/** Token de acesso novo a partir do refresh_token. Se o Google recusar, marca como desconectado. */
async function acessar(uid: string) {
  const c = await conexao(uid);
  if (!c?.refresh_token || !c.calendar_id) return null;
  try {
    const t = await token({ grant_type: 'refresh_token', refresh_token: c.refresh_token });
    return { acesso: t.access_token as string, cal: encodeURIComponent(c.calendar_id) };
  } catch (e) {
    if (e instanceof ErroGoogle && e.message === 'invalid_grant') {
      await admin.from('lifeos_google').update({ refresh_token: null, atualizado_em: new Date().toISOString() }).eq('user_id', uid);
      return null;
    }
    throw e;
  }
}

async function retornoOAuth(url: URL) {
  if (url.searchParams.get('error')) return voltarAoApp('cancelado');
  const uid = await lerState(url.searchParams.get('state') ?? '');
  const code = url.searchParams.get('code');
  if (!uid || !code) return voltarAoApp('erro');
  try {
    const t = await token({ grant_type: 'authorization_code', code, redirect_uri: REDIRECT_URI });
    if (!String(t.scope ?? '').includes('calendar.app.created')) return voltarAoApp('sem-permissao');
    if (!t.refresh_token) return voltarAoApp('erro');
    let email: string | null = null;
    try { email = JSON.parse(atob(t.id_token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).email ?? null; } catch { /* sem e-mail */ }

    // reaproveita o calendário "Life OS" se ele ainda existir; senão cria um novo
    const antiga = await conexao(uid);
    let calId: string | null = antiga?.calendar_id ?? null;
    if (calId) {
      try { await gcal(t.access_token, 'GET', `/calendars/${encodeURIComponent(calId)}`); }
      catch { calId = null; }
    }
    if (!calId) {
      const cal = await gcal(t.access_token, 'POST', '/calendars', { summary: 'Life OS', timeZone: FUSO, description: 'Itens da agenda do Life OS' });
      calId = cal.id as string;
      // calendário novo: todos os itens precisam ser enviados de novo
      await admin.from('lifeos_itens').update({ gcal_event_id: null, gcal_pendente: true }).eq('user_id', uid);
    }
    const { error } = await admin.from('lifeos_google').upsert({
      user_id: uid, refresh_token: t.refresh_token, calendar_id: calId, email, atualizado_em: new Date().toISOString(),
    });
    if (error) throw error;
    return voltarAoApp('ok');
  } catch (e) {
    console.error('retorno OAuth', e);
    return voltarAoApp('erro');
  }
}

async function sincronizar(uid: string) {
  const g = await acessar(uid);
  if (!g) return { conectado: false };
  const { data: itens, error } = await admin.from('lifeos_itens').select('*')
    .eq('user_id', uid).eq('gcal_pendente', true).order('updated_at').limit(LOTE);
  if (error) throw error;
  let enviados = 0, falhas = 0;
  for (const i of itens ?? []) {
    let gid: string | null = i.gcal_event_id;
    try {
      if (i.status === 'cancelado' || !i.inicio) {
        if (gid) {
          try { await gcal(g.acesso, 'DELETE', `/calendars/${g.cal}/events/${encodeURIComponent(gid)}`); }
          catch (e) { if (!(e instanceof ErroGoogle && [404, 410].includes(e.status))) throw e; }
        }
        gid = null;
      } else if (gid) {
        try { await gcal(g.acesso, 'PUT', `/calendars/${g.cal}/events/${encodeURIComponent(gid)}`, evento(i)); }
        catch (e) {
          if (!(e instanceof ErroGoogle && [404, 410].includes(e.status))) throw e;
          gid = (await gcal(g.acesso, 'POST', `/calendars/${g.cal}/events`, evento(i))).id;
        }
      } else {
        gid = (await gcal(g.acesso, 'POST', `/calendars/${g.cal}/events`, evento(i))).id;
      }
      // só marca como sincronizado se o item não mudou enquanto isso
      await admin.from('lifeos_itens').update({ gcal_event_id: gid, gcal_pendente: false })
        .eq('id', i.id).eq('updated_at', i.updated_at);
      enviados++;
    } catch (e) {
      falhas++;
      console.error('sincronizar item', i.id, e);
      if (gid !== i.gcal_event_id) { // evento criado, mas não deu para marcar: guarda o id para não duplicar
        await admin.from('lifeos_itens').update({ gcal_event_id: gid }).eq('id', i.id);
      }
    }
  }
  return { conectado: true, enviados, falhas, restantes: (itens?.length ?? 0) === LOTE };
}

async function desconectar(uid: string) {
  const c = await conexao(uid);
  if (c?.refresh_token) {
    await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(c.refresh_token)}`, { method: 'POST' }).catch(() => {});
  }
  // guarda o calendar_id: se reconectar, reaproveita o mesmo calendário sem duplicar eventos
  await admin.from('lifeos_google').update({ refresh_token: null, atualizado_em: new Date().toISOString() }).eq('user_id', uid);
  return { conectado: false };
}

// ---------- roteamento ----------
Deno.serve(async (req) => {
  const url = new URL(req.url);
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors(req) });
  if (req.method === 'GET') return retornoOAuth(url);
  if (req.method !== 'POST') return json(req, { erro: 'método' }, 405);
  if (!CLIENT_ID || !CLIENT_SECRET) return json(req, { erro: 'Faltam os segredos GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET' }, 500);

  const jwt = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
  const { data: { user } } = await admin.auth.getUser(jwt);
  if (!user) return json(req, { erro: 'não autenticado' }, 401);

  try {
    const { acao } = await req.json().catch(() => ({}));
    if (acao === 'status') {
      const c = await conexao(user.id);
      return json(req, { conectado: !!c?.refresh_token, email: c?.email ?? null });
    }
    if (acao === 'link') {
      const p = new URLSearchParams({
        client_id: CLIENT_ID, redirect_uri: REDIRECT_URI, response_type: 'code', scope: ESCOPOS,
        access_type: 'offline', prompt: 'consent', state: await criarState(user.id),
      });
      if (user.email) p.set('login_hint', user.email);
      return json(req, { url: `https://accounts.google.com/o/oauth2/v2/auth?${p}` });
    }
    if (acao === 'sincronizar') return json(req, await sincronizar(user.id));
    if (acao === 'desconectar') return json(req, await desconectar(user.id));
    return json(req, { erro: 'ação desconhecida' }, 400);
  } catch (e) {
    console.error(e);
    return json(req, { erro: e instanceof Error ? e.message : 'falha' }, 500);
  }
});
