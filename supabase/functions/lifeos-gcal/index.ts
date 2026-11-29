// Life OS → Google Agenda (mão única), POR PESSOA.
// Cada item vai para o Google de quem ele é:
//   - item pessoal → Google de quem criou;
//   - item da família (ex.: saúde) → Google da pessoa do item; com "avisar_todos" → Google de todos os membros conectados.
// Um evento por (item, usuário) em lifeos_gcal_eventos. A sincronia roda para TODOS os membros conectados da família
// de quem chama (assim a consulta que você marca para a Dani chega no Google dela na hora).
// Publicada com verify_jwt = false porque o Google chama o retorno do OAuth (GET) sem login do Supabase.
//
// Segredos: GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET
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
const COR: Record<string, string> = { compromisso: '9', tarefa: '2', aniversario: '4', consulta: '3' };

// deno-lint-ignore no-explicit-any
function evento(i: any, nomePessoa: string | null) {
  const ini = new Date(i.inicio);
  let start, end;
  if (i.dia_inteiro) {
    const d = dataLocal(ini);
    const [y, m, dd] = d.split('-').map(Number);
    start = { date: d };
    end = { date: new Date(Date.UTC(y, m - 1, dd + 1)).toISOString().slice(0, 10) };
  } else {
    const fim = i.fim ? new Date(i.fim) : new Date(ini.getTime() + (['compromisso', 'consulta'].includes(i.tipo) ? 60 : 30) * 60_000);
    start = { dateTime: ini.toISOString(), timeZone: FUSO };
    end = { dateTime: fim.toISOString(), timeZone: FUSO };
  }
  let recurrence: string[] = [];
  if (REGRA[i.recorrencia]) {
    let regra = `RRULE:FREQ=${REGRA[i.recorrencia]}`;
    if (i.recorrencia_fim) {
      // até o fim do dia (horário de Brasília) da data final
      regra += i.dia_inteiro
        ? `;UNTIL=${i.recorrencia_fim.replace(/-/g, '')}`
        : `;UNTIL=${new Date(`${i.recorrencia_fim}T23:59:59-03:00`).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')}`;
    }
    recurrence = [regra];
  }
  const feito = i.status === 'feito';
  const saude = i.origem_modulo === 'saude';
  return {
    summary: (feito ? '✓ ' : '') + i.titulo,
    description: [i.descricao, saude && nomePessoa ? `Saúde · ${nomePessoa}` : null, 'Criado no Life OS'].filter(Boolean).join('\n\n'),
    start, end, recurrence,
    reminders: { useDefault: false, overrides: !feito && i.lembrete_min != null ? [{ method: 'popup', minutes: i.lembrete_min }] : [] },
    colorId: saude ? '3' : COR[i.tipo],
    transparency: ['compromisso', 'consulta'].includes(i.tipo) ? 'opaque' : 'transparent',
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
      // calendário novo: os eventos deste usuário precisam ser enviados de novo
      await admin.from('lifeos_gcal_eventos').delete().eq('user_id', uid);
    }
    const { error } = await admin.from('lifeos_google').upsert({
      user_id: uid, refresh_token: t.refresh_token, calendar_id: calId, email, atualizado_em: new Date().toISOString(),
    });
    if (error) throw error;
    return voltarAoApp('ok');
  } catch (e) {
    console.error('retorno OAuth', e instanceof Error ? e.message : 'erro');
    return voltarAoApp('erro');
  }
}

// ---------- sincronia ----------
// deno-lint-ignore no-explicit-any
type Item = any;
const COLUNAS = 'id, user_id, familia_id, pessoa_id, compartilhado, avisar_todos, titulo, descricao, tipo, inicio, fim, dia_inteiro, recorrencia, recorrencia_fim, status, lembrete_min, origem_modulo, updated_at';

/** Sincroniza o Google de UM usuário. Retorna quantos itens processou e se sobrou trabalho. */
async function sincronizarUsuario(uid: string, meuMembroId: string | null, familiaId: string | null, nomes: Map<string, string>) {
  const g = await acessar(uid);
  if (!g) return { conectado: false, enviados: 0, falhas: 0, restantes: false };

  // 1) itens que DEVEM estar no Google deste usuário
  const { data: pessoais, error: e1 } = await admin.from('lifeos_itens').select(COLUNAS).eq('user_id', uid).eq('compartilhado', false).limit(5000);
  if (e1) throw e1;
  let familia: Item[] = [];
  if (familiaId) {
    const { data, error } = await admin.from('lifeos_itens').select(COLUNAS).eq('familia_id', familiaId).eq('compartilhado', true).limit(5000);
    if (error) throw error;
    familia = (data ?? []).filter((i: Item) => i.avisar_todos || (i.pessoa_id ? i.pessoa_id === meuMembroId : i.user_id === uid));
  }
  const alvo = new Map<string, Item>();
  for (const i of [...(pessoais ?? []), ...familia]) alvo.set(i.id, i);

  // 2) o que já existe no Google deste usuário
  const { data: evs, error: e2 } = await admin.from('lifeos_gcal_eventos').select('item_id, gcal_event_id, sincronizado_em').eq('user_id', uid).limit(10000);
  if (e2) throw e2;
  type Ev = { item_id: string; gcal_event_id: string | null; sincronizado_em: string | null };
  const existentes = new Map<string, Ev>(((evs ?? []) as Ev[]).map((e) => [e.item_id, e]));

  // 3) lista de trabalho: novos/alterados + eventos que não deveriam mais estar aqui
  type Tarefa = { item: Item | null; ev: Ev | undefined; itemId: string };
  const tarefas: Tarefa[] = [];
  for (const [id, item] of alvo) {
    const ev = existentes.get(id);
    const remover = item.status === 'cancelado' || !item.inicio;
    if (!ev) { if (!remover) tarefas.push({ item, ev, itemId: id }); continue; }
    if (!ev.sincronizado_em || new Date(item.updated_at) > new Date(ev.sincronizado_em)) tarefas.push({ item, ev, itemId: id });
  }
  for (const [id, ev] of existentes) if (!alvo.has(id)) tarefas.push({ item: null, ev, itemId: id });

  let enviados = 0, falhas = 0;
  for (const t of tarefas.slice(0, LOTE)) {
    const { item, ev } = t;
    let gid: string | null = ev?.gcal_event_id ?? null;
    try {
      const remover = !item || item.status === 'cancelado' || !item.inicio;
      if (remover) {
        if (gid) {
          try { await gcal(g.acesso, 'DELETE', `/calendars/${g.cal}/events/${encodeURIComponent(gid)}`); }
          catch (e) { if (!(e instanceof ErroGoogle && [404, 410].includes(e.status))) throw e; }
        }
        await admin.from('lifeos_gcal_eventos').delete().eq('item_id', t.itemId).eq('user_id', uid);
      } else {
        const corpo = evento(item, item.pessoa_id ? nomes.get(item.pessoa_id) ?? null : null);
        if (gid) {
          try { await gcal(g.acesso, 'PUT', `/calendars/${g.cal}/events/${encodeURIComponent(gid)}`, corpo); }
          catch (e) {
            if (!(e instanceof ErroGoogle && [404, 410].includes(e.status))) throw e;
            gid = (await gcal(g.acesso, 'POST', `/calendars/${g.cal}/events`, corpo)).id;
          }
        } else {
          gid = (await gcal(g.acesso, 'POST', `/calendars/${g.cal}/events`, corpo)).id;
        }
        // marca com o updated_at lido: se o item mudar durante o envio, ele volta a ficar pendente
        await admin.from('lifeos_gcal_eventos').upsert({ item_id: t.itemId, user_id: uid, gcal_event_id: gid, sincronizado_em: item.updated_at });
      }
      enviados++;
    } catch (e) {
      falhas++;
      console.error('sincronizar item', t.itemId, e instanceof ErroGoogle ? e.status : 'erro');
      if (gid && gid !== (ev?.gcal_event_id ?? null)) { // evento criado, mas não deu para marcar: guarda o id para não duplicar
        await admin.from('lifeos_gcal_eventos').upsert({ item_id: t.itemId, user_id: uid, gcal_event_id: gid, sincronizado_em: null });
      }
    }
  }
  return { conectado: true, enviados, falhas, restantes: tarefas.length > LOTE };
}

/** Sincroniza o Google de quem chama e de todos os membros conectados da mesma família. */
async function sincronizar(uid: string) {
  const { data: eu } = await admin.from('lifeos_membros').select('id, familia_id').eq('user_id', uid).maybeSingle();
  type Membro = { id: string | null; user_id: string; apelido?: string; nome?: string };
  const membros = (eu
    ? ((await admin.from('lifeos_membros').select('id, user_id, apelido, nome').eq('familia_id', eu.familia_id)).data ?? [])
    : []) as Membro[];
  const nomes = new Map<string, string>(membros.map((m) => [m.id as string, (m.apelido || m.nome || '') as string]));
  const usuarios: Membro[] = eu ? membros.filter((m) => m.user_id) : [{ id: null, user_id: uid }];
  let euConectado = false, enviados = 0, falhas = 0, restantes = false;
  for (const m of usuarios) {
    try {
      const r = await sincronizarUsuario(m.user_id, m.id, eu?.familia_id ?? null, nomes);
      if (m.user_id === uid) euConectado = r.conectado;
      enviados += r.enviados; falhas += r.falhas; restantes ||= r.restantes;
    } catch (e) {
      console.error('sincronizar usuário', e instanceof Error ? e.name : 'erro');
      falhas++;
    }
  }
  return { conectado: euConectado, enviados, falhas, restantes };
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
    console.error(e instanceof Error ? e.message : 'erro');
    return json(req, { erro: 'falha' }, 500);
  }
});
