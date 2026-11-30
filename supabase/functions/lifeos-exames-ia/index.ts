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
- Bioimpedância (InBody, Tanita, balança de bioimpedância etc.): use tipo "bioimpedancia" e lance CADA medida impressa
  como indicador, com nomes curtos e estáveis, por exemplo: "Peso", "Gordura corporal (%)", "Massa de gordura",
  "Massa muscular esquelética", "Massa magra", "Água corporal total", "Gordura visceral", "Taxa metabólica basal", "IMC".
  Copie as faixas só se estiverem impressas. Não comente nem avalie a composição corporal.
- Várias fotos ou páginas podem ser do mesmo exame: junte tudo num resultado só, sem repetir indicadores.
- "data_exame": data da coleta ou realização (AAAA-MM-DD). Se não houver, use a data de emissão; se nenhuma, nulo.`;

const nulo = (t: string) => ({ type: [t, 'null'] });
const ESQUEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['titulo_sugerido', 'tipo', 'data_exame', 'laboratorio', 'medico_solicitante', 'resumo_laudo', 'indicadores', 'avisos'],
  properties: {
    titulo_sugerido: { type: 'string' },
    tipo: { type: 'string', enum: ['laboratorial', 'imagem', 'laudo', 'bioimpedancia', 'outro'] },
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

// ---------- modo RECEITA ----------
const SISTEMA_RECEITA = `Você transcreve receitas médicas (prescrições) para um prontuário pessoal.
Sua tarefa é SOMENTE copiar o que está escrito na receita, organizado por medicamento.

Regras obrigatórias:
- Nunca sugira, calcule, ajuste ou complete dose, frequência, horário ou duração. Nunca interprete a prescrição.
- "dose_texto" e "posologia_texto": copie LITERALMENTE como escrito (ex.: "Tomar 1 comprimido de 12 em 12 horas por 7 dias").
- "horarios_impressos": só horários de relógio escritos explicitamente na receita (ex.: "8h e 20h" → ["08:00","20:00"]).
  Se a receita só diz "de 12 em 12 horas" ou "2x ao dia", deixe a lista VAZIA — quem escolhe os horários é o paciente.
- "duracao_texto": só se estiver escrita (ex.: "por 7 dias", "uso contínuo"). "uso_continuo_impresso": true só se a receita disser uso contínuo.
- Se algo estiver ilegível ou ambíguo (letra de médico), deixe nulo, marque "legivel": false e explique em "observacao".
- Não classifique, não comente indicações, interações ou riscos.
- "data_receita" e "validade" no formato AAAA-MM-DD, só se escritas; senão nulo.`;

const ESQUEMA_RECEITA = {
  type: 'object',
  additionalProperties: false,
  required: ['medico', 'registro_profissional', 'data_receita', 'validade', 'medicamentos', 'avisos'],
  properties: {
    medico: nulo('string'),
    registro_profissional: nulo('string'),
    data_receita: nulo('string'),
    validade: nulo('string'),
    medicamentos: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['nome', 'concentracao', 'forma', 'via', 'dose_texto', 'posologia_texto', 'duracao_texto', 'horarios_impressos', 'uso_continuo_impresso', 'legivel', 'observacao'],
        properties: {
          nome: { type: 'string' },
          concentracao: nulo('string'),
          forma: nulo('string'),
          via: nulo('string'),
          dose_texto: nulo('string'),
          posologia_texto: nulo('string'),
          duracao_texto: nulo('string'),
          horarios_impressos: { type: 'array', items: { type: 'string' } },
          uso_continuo_impresso: { type: 'boolean' },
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

  const corpoReq = await req.json().catch(() => ({}));
  const modo = corpoReq.modo === 'receita' ? 'receita' : 'exame';
  const { data: eu } = await admin.from('lifeos_membros').select('familia_id').eq('user_id', user.id).maybeSingle();
  if (!eu) return json(req, { erro: 'Família não encontrada.' }, 403);

  // arquivos a ler: do exame (modo exame) ou enviados pelo app (modo receita), sempre da pasta da família
  let arquivos: { caminho: string; tipo: string; nome?: string }[] = [];
  const exame_id = corpoReq.exame_id;
  if (modo === 'exame') {
    if (!exame_id) return json(req, { erro: 'Informe o exame.' }, 400);
    const { data: exame } = await admin.from('lifeos_exames').select('id, familia_id, arquivos').eq('id', exame_id).maybeSingle();
    if (!exame || exame.familia_id !== eu.familia_id) return json(req, { erro: 'Exame não encontrado.' }, 404);
    arquivos = exame.arquivos ?? [];
  } else {
    arquivos = (Array.isArray(corpoReq.arquivos) ? corpoReq.arquivos : []).slice(0, 10);
    if (!arquivos.length) return json(req, { erro: 'Envie a foto ou o PDF da receita.' }, 400);
  }
  const ref = modo === 'exame' ? exame_id : 'receita';

  // arquivos → blocos de documento (PDF) e imagem
  const blocos: Anthropic.ContentBlockParam[] = [];
  const avisos: string[] = [];
  let total = 0;
  for (const a of arquivos) {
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
  const doc = modo === 'exame' ? 'exame' : 'receita';
  if (!blocos.length) return json(req, { erro: `${doc === 'exame' ? 'Este exame não tem' : 'Esta receita não tem'} arquivos legíveis (PDF ou foto).`, avisos }, 422);

  let pedido: string;
  if (modo === 'exame') {
    // nomes padronizados que a família já usa, para a IA reaproveitar
    const { data: nomes } = await admin.from('lifeos_indicadores_nomes').select('nome_padronizado').eq('familia_id', eu.familia_id).limit(500);
    const { data: usados } = await admin.from('lifeos_indicadores').select('nome_padronizado').eq('familia_id', eu.familia_id).limit(2000);
    const conhecidos = [...new Set([...(nomes ?? []), ...(usados ?? [])].map((x) => x.nome_padronizado))].sort();
    pedido = `Extraia os dados deste exame seguindo as regras.\nNomes padronizados que a família já usa: ${conhecidos.length ? conhecidos.join('; ') : '(nenhum ainda)'}`;
  } else {
    pedido = 'Transcreva esta receita seguindo as regras. Copie a posologia exatamente como escrita.';
  }

  const client = new Anthropic({ apiKey: ANTHROPIC_KEY });
  try {
    // deno-lint-ignore no-explicit-any
    const resp: any = await client.beta.messages.create({
      model: MODELO,
      max_tokens: 16000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default', // se o modelo recusar por engano, a API tenta outro modelo na mesma chamada
      output_config: { effort: 'medium', format: { type: 'json_schema', schema: modo === 'exame' ? ESQUEMA : ESQUEMA_RECEITA } },
      system: modo === 'exame' ? SISTEMA : SISTEMA_RECEITA,
      messages: [{ role: 'user', content: [...blocos, { type: 'text', text: pedido }] }],
    // deno-lint-ignore no-explicit-any
    } as any);

    if (resp.stop_reason === 'refusal') {
      console.error('ia: recusa', modo, ref, resp.stop_details?.category ?? null);
      return json(req, { erro: `A IA não conseguiu ler ${modo === 'exame' ? 'este exame' : 'esta receita'}. Preencha os dados à mão.` }, 422);
    }
    if (resp.stop_reason === 'max_tokens') {
      console.error('ia: resposta cortada', modo, ref);
      return json(req, { erro: 'O documento é longo demais para uma leitura só. Divida em partes.' }, 422);
    }
    const texto = (resp.content ?? []).filter((b: { type: string }) => b.type === 'text').map((b: { text: string }) => b.text).join('');
    let dados;
    try { dados = JSON.parse(texto); } catch {
      console.error('ia: JSON inválido', modo, ref);
      return json(req, { erro: 'A leitura veio incompleta. Tente de novo.' }, 502);
    }
    dados.avisos = [...avisos, ...(dados.avisos ?? [])];
    console.log('ia: ok', modo, ref, `${Date.now() - t0}ms`, `in=${resp.usage?.input_tokens} out=${resp.usage?.output_tokens}`);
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
      console.error('ia: erro da API', e.status, ref);
      return json(req, { erro: 'A IA não respondeu agora. Tente de novo em instantes.' }, 502);
    }
    console.error('ia: falha', ref, e instanceof Error ? e.name : 'erro');
    return json(req, { erro: 'Falha na leitura. Tente de novo.' }, 500);
  }
});
