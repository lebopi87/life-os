// Life OS — leitura de exames por IA (Claude). SÓ EXTRAI E ORGANIZA: não diagnostica, não grava nada.
// Entrada: { exame_id }. Os arquivos são lidos do bucket privado "saude".
// Saída: JSON para a tela de CONFERÊNCIA; quem salva é o usuário, depois de revisar.
// Logs: apenas ids, tempos e códigos de erro — nunca conteúdo de exame.
import { createClient } from 'npm:@supabase/supabase-js@2.45.4';
import Anthropic from 'npm:@anthropic-ai/sdk';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const ANTHROPIC_KEY = Deno.env.get('ANTHROPIC_API_KEY') ?? '';
const ORIGENS = ['https://lebopi87.github.io', 'http://localhost:5317'];
const MODELO = 'claude-opus-5-5';
const LIMITE_BYTES = 24 * 1024 * 1024; // folga abaixo do limite de 32 MB por pedido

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

const SISTEMA = `Você extrai dados de exames médicos (laudos laboratoriais, de imagem e outros) para um prontuário pessoal.
Sua tarefa é SOMENTE transcrever e organizar o que está impresso no documento.

Regras obrigatórias:
- Não interprete, não diagnostique, não classifique nada como bom, ruim, normal ou alterado, e não dê conselhos.
- Copie valores, unidades e faixas de referência exatamente como impressos. Nunca invente nem estime um valor.
- Se algo estiver ilegível, cortado ou ambíguo, deixe o campo nulo, marque "legivel": false e explique em "observacao".
- Decimais: o documento usa vírgula (padrão brasileiro); em "valor", "ref_min" e "ref_max" use número com ponto.
- Resultados não numéricos ("Não reagente", "Negativo", "< 0,5") vão em "valor_texto", com "valor" nulo.
- "texto_referencia": a referência como impressa (ex.: "Desejável: < 190 mg/dL"). Preencha "ref_min"/"ref_max" só
  quando a faixa impressa for numérica e inequívoca para este paciente; com várias faixas (por idade, sexo, fase), deixe nulos.
- "nome_padronizado": nome curto e comum em português do Brasil, sem material/método (ex.: "COLESTEROL TOTAL - SORO" →
  "Colesterol total"). Se a lista de nomes já usados pela família trouxer o mesmo indicador, use exatamente aquele nome.
- Exames de imagem e laudos descritivos: em "resumo_laudo", copie literalmente os trechos de achados e de
  conclusão/impressão do laudo, sem reescrever nem acrescentar nada. Nesses casos "indicadores" pode ficar vazio.
- Várias fotos ou páginas podem ser do mesmo exame: junte tudo num resultado só, sem repetir indicadores.
- "data_exame": data da coleta ou realização (AAAA-MM-DD). Se não houver, use a data de emissão; se nenhuma, nulo.`;

const nulo = (t: string) => ({ type: [t, 'null'] });
const ESQUEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['titulo_sugerido', 'tipo', 'data_exame', 'laboratorio', 'medico_solicitante', 'resumo_laudo', 'indicadores', 'avisos'],
  properties: {
    titulo_sugerido: { type: 'string' },
    tipo: { type: 'string', enum: ['laboratorial', 'imagem', 'laudo', 'outro'] },
    data_exame: nulo('string'),
    laboratorio: nulo('string'),
    medico_solicitante: nulo('string'),
    resumo_laudo: nulo('string'),
    indicadores: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['nome_original', 'nome_padronizado', 'valor', 'valor_texto', 'unidade', 'ref_min', 'ref_max', 'texto_referencia', 'legivel', 'observacao'],
        properties: {
          nome_original: { type: 'string' },
          nome_padronizado: { type: 'string' },
          valor: nulo('number'),
          valor_texto: nulo('string'),
          unidade: nulo('string'),
          ref_min: nulo('number'),
          ref_max: nulo('number'),
          texto_referencia: nulo('string'),
          legivel: { type: 'boolean' },
          observacao: nulo('string'),
        },
      },
    },
    avisos: { type: 'array', items: { type: 'string' } },
  },
};

function base64(buf: ArrayBuffer) {
  const bytes = new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors(req) });
  if (req.method !== 'POST') return json(req, { erro: 'método' }, 405);
  const t0 = Date.now();

  const jwt = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
  const { data: { user } } = await admin.auth.getUser(jwt);
  if (!user) return json(req, { erro: 'não autenticado' }, 401);
  if (!ANTHROPIC_KEY) return json(req, { erro: 'Falta o segredo ANTHROPIC_API_KEY no Supabase.' }, 503);

  const { exame_id } = await req.json().catch(() => ({}));
  if (!exame_id) return json(req, { erro: 'Informe o exame.' }, 400);

  // o exame precisa ser da família de quem chama
  const { data: eu } = await admin.from('lifeos_membros').select('familia_id').eq('user_id', user.id).maybeSingle();
  const { data: exame } = await admin.from('lifeos_exames').select('id, familia_id, arquivos').eq('id', exame_id).maybeSingle();
  if (!eu || !exame || exame.familia_id !== eu.familia_id) return json(req, { erro: 'Exame não encontrado.' }, 404);

  // arquivos do exame → blocos de documento (PDF) e imagem
  const blocos: Anthropic.ContentBlockParam[] = [];
  const avisos: string[] = [];
  let total = 0;
  for (const a of (exame.arquivos ?? []) as { caminho: string; tipo: string; nome?: string }[]) {
    if (!a.caminho?.startsWith(`${eu.familia_id}/`)) continue;
    const { data: arq, error } = await admin.storage.from('saude').download(a.caminho);
    if (error || !arq) { avisos.push(`Não consegui abrir o arquivo ${a.nome ?? ''}.`.trim()); continue; }
    const buf = await arq.arrayBuffer();
    total += buf.byteLength;
    if (total > LIMITE_BYTES) { avisos.push('Arquivos grandes demais para uma leitura só; alguns ficaram de fora.'); break; }
    const tipo = a.tipo || arq.type;
    if (tipo === 'application/pdf') {
      blocos.push({ type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: base64(buf) } });
    } else if (['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(tipo)) {
      blocos.push({ type: 'image', source: { type: 'base64', media_type: tipo as 'image/jpeg', data: base64(buf) } });
    } else {
      avisos.push(`Formato não suportado pela leitura automática: ${a.nome ?? tipo}.`);
    }
  }
  if (!blocos.length) return json(req, { erro: 'Este exame não tem arquivos legíveis (PDF ou foto).', avisos }, 422);

  // nomes padronizados que a família já usa, para a IA reaproveitar
  const { data: nomes } = await admin.from('lifeos_indicadores_nomes').select('nome_padronizado').eq('familia_id', eu.familia_id).limit(500);
  const { data: usados } = await admin.from('lifeos_indicadores').select('nome_padronizado').eq('familia_id', eu.familia_id).limit(2000);
  const conhecidos = [...new Set([...(nomes ?? []), ...(usados ?? [])].map((x) => x.nome_padronizado))].sort();

  const client = new Anthropic({ apiKey: ANTHROPIC_KEY });
  try {
    // deno-lint-ignore no-explicit-any
    const resp: any = await client.beta.messages.create({
      model: MODELO,
      max_tokens: 16000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default', // se o modelo recusar por engano, a API tenta outro modelo na mesma chamada
      output_config: { effort: 'medium', format: { type: 'json_schema', schema: ESQUEMA } },
      system: SISTEMA,
      messages: [{
        role: 'user',
        content: [
          ...blocos,
          {
            type: 'text',
            text: `Extraia os dados deste exame seguindo as regras.\nNomes padronizados que a família já usa: ${
              conhecidos.length ? conhecidos.join('; ') : '(nenhum ainda)'}`,
          },
        ],
      }],
    // deno-lint-ignore no-explicit-any
    } as any);

    if (resp.stop_reason === 'refusal') {
      console.error('ia: recusa', exame_id, resp.stop_details?.category ?? null);
      return json(req, { erro: 'A IA não conseguiu ler este exame. Preencha os dados à mão.' }, 422);
    }
    if (resp.stop_reason === 'max_tokens') {
      console.error('ia: resposta cortada', exame_id);
      return json(req, { erro: 'O exame é longo demais para uma leitura só. Divida em partes.' }, 422);
    }
    const texto = (resp.content ?? []).filter((b: { type: string }) => b.type === 'text').map((b: { text: string }) => b.text).join('');
    let dados;
    try { dados = JSON.parse(texto); } catch {
      console.error('ia: JSON inválido', exame_id);
      return json(req, { erro: 'A leitura veio incompleta. Tente de novo.' }, 502);
    }
    dados.avisos = [...avisos, ...(dados.avisos ?? [])];
    console.log('ia: ok', exame_id, `${Date.now() - t0}ms`, `in=${resp.usage?.input_tokens} out=${resp.usage?.output_tokens}`);
    return json(req, { ok: true, modelo: resp.model, dados });
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) {
      console.error('ia: chave inválida');
      return json(req, { erro: 'A chave da Anthropic no Supabase não foi aceita.' }, 503);
    }
    if (e instanceof Anthropic.RateLimitError) {
      console.error('ia: limite de uso');
      return json(req, { erro: 'Muitas leituras seguidas. Espere um minuto e tente de novo.' }, 429);
    }
    if (e instanceof Anthropic.APIError) {
      console.error('ia: erro da API', e.status, exame_id);
      return json(req, { erro: 'A IA não respondeu agora. Tente de novo em instantes.' }, 502);
    }
    console.error('ia: falha', exame_id, e instanceof Error ? e.name : 'erro');
    return json(req, { erro: 'Falha na leitura. Tente de novo.' }, 500);
  }
});
