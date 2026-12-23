import { GoogleGenAI } from '@google/genai';
import Groq from 'groq-sdk';
import { z } from 'zod';

export type AiProviderName = 'gemini' | 'groq';

export interface StructuredAiRequest<T extends z.ZodTypeAny> {
  preferredProvider?: AiProviderName;
  systemPrompt: string;
  userPrompt: string;
  schema: T;
  temperature?: number;
}

export interface StructuredAiResult<T> {
  data: T;
  providerUsed: AiProviderName;
  modelUsed: string;
}

/**
 * Ranked cascade of free/live Gemini & Groq models.
 * When a model returns 429/503/busy, JEV cools it down for 75s and rotates
 * immediately to the next healthy model so the user is never blocked.
 */
const GEMINI_MODEL_CASCADE = [
  'gemini-3.5-flash-lite',
  'gemini-3.5-flash',
  'gemini-3.1-flash-lite',
  'gemini-3.6-flash',
  'gemini-3.7-flash',
  'gemini-3.8-flash',
];

const GROQ_MODEL_CASCADE = [
  'openai/gpt-oss-120b',
  'openai/gpt-oss-20b',
  'qwen/qwen3.8-27b',
  'openai/gpt-oss-safeguard-20b',
];

const COOLDOWN_MS = 75 * 1000;
const globalForCooldown = globalThis as typeof globalThis & {
  __jevModelCooldowns?: Map<string, number>;
};
const modelCooldowns =
  globalForCooldown.__jevModelCooldowns ?? new Map<string, number>();
globalForCooldown.__jevModelCooldowns = modelCooldowns;

function isModelOnCooldown(modelKey: string): boolean {
  const until = modelCooldowns.get(modelKey);
  if (!until) return false;
  if (Date.now() >= until) {
    modelCooldowns.delete(modelKey);
    return false;
  }
  return true;
}

function markModelBusy(modelKey: string, errMsg: string) {
  const busy =
    /\b(429|503|502|500|UNAVAILABLE|RESOURCE_EXHAUSTED|rate[_\s]?limit|overloaded|high demand)\b/i.test(
      errMsg,
    );
  if (busy) {
    modelCooldowns.set(modelKey, Date.now() + COOLDOWN_MS);
  }
}

function getAvailableProviders(preferred: AiProviderName): AiProviderName[] {
  const order: AiProviderName[] =
    preferred === 'groq' ? ['groq', 'gemini'] : ['gemini', 'groq'];

  return order.filter((name) => {
    if (name === 'gemini') return Boolean(process.env.GEMINI_API_KEY?.trim());
    return Boolean(process.env.GROQ_API_KEY?.trim());
  });
}

function parseAiJson(raw: string): unknown {
  const trimmed = raw
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/, '');
  return JSON.parse(trimmed);
}

function coerceNullStrings(val: unknown): unknown {
  if (val === null || val === undefined) return '';
  if (Array.isArray(val)) return val.map(coerceNullStrings);
  if (typeof val === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      if (
        v === null &&
        (k === 'bullets' ||
          k === 'links' ||
          k === 'items' ||
          k === 'strengths' ||
          k === 'improvements' ||
          k === 'gaps' ||
          k === 'redFlagsFixed')
      ) {
        out[k] = [];
      } else if (v === null && (k === 'isCurrent' || k === 'isJobRelated' || k === 'isJobPage')) {
        out[k] = false;
      } else if (v === null && (k === 'score' || k === 'confidence')) {
        out[k] = 0;
      } else {
        out[k] = coerceNullStrings(v);
      }
    }
    return out;
  }
  return val;
}

function safeParseWithSchema<T extends z.ZodTypeAny>(
  schema: T,
  rawText: string,
): z.infer<T> {
  const parsedJson = parseAiJson(rawText);
  const first = schema.safeParse(parsedJson);
  if (first.success) return first.data;
  return schema.parse(coerceNullStrings(parsedJson));
}

async function callGeminiModel<T extends z.ZodTypeAny>(
  req: StructuredAiRequest<T>,
  model: string,
): Promise<StructuredAiResult<z.infer<T>>> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }

  const ai = new GoogleGenAI({ apiKey });
  const jsonSchema = z.toJSONSchema(req.schema);

  const response = await ai.models.generateContent({
    model,
    contents: req.userPrompt,
    config: {
      systemInstruction: req.systemPrompt,
      responseMimeType: 'application/json',
      responseJsonSchema: jsonSchema,
      temperature: req.temperature ?? 0.25,
    },
  });

  const text = response.text?.trim();
  if (!text) {
    throw new Error(`Gemini (${model}) returned an empty response.`);
  }

  const parsed = safeParseWithSchema(req.schema, text);
  return {
    data: parsed,
    providerUsed: 'gemini',
    modelUsed: model,
  };
}

async function callGroqModel<T extends z.ZodTypeAny>(
  req: StructuredAiRequest<T>,
  model: string,
): Promise<StructuredAiResult<z.infer<T>>> {
  const apiKey = process.env.GROQ_API_KEY?.trim();
  if (!apiKey) {
    throw new Error('GROQ_API_KEY is not configured on the server.');
  }

  const groq = new Groq({ apiKey });
  const jsonSchema = JSON.stringify(z.toJSONSchema(req.schema));

  // Keep under strict free-tier TPM bounds on gpt-oss-120b (8000 TPM limit)
  const charBudget = model.includes('120b') ? 16000 : 28000;
  const trimmedUser =
    req.userPrompt.length > charBudget
      ? `${req.userPrompt.slice(0, charBudget)}\n[truncated to fit model limit]`
      : req.userPrompt;

  const completion = await groq.chat.completions.create({
    model,
    temperature: req.temperature ?? 0.25,
    response_format: { type: 'json_object' },
    messages: [
      {
        role: 'system',
        content: `${req.systemPrompt}\n\nRespond ONLY with a valid JSON object matching this JSON Schema:\n${jsonSchema}`,
      },
      {
        role: 'user',
        content: trimmedUser,
      },
    ],
  });

  const text = completion.choices[0]?.message?.content?.trim();
  if (!text) {
    throw new Error(`Groq (${model}) returned an empty response.`);
  }

  const parsed = safeParseWithSchema(req.schema, text);
  return {
    data: parsed,
    providerUsed: 'groq',
    modelUsed: model,
  };
}

interface CandidateAttempt {
  provider: AiProviderName;
  model: string;
}

function buildModelAttemptOrder(preferred: AiProviderName): CandidateAttempt[] {
  const providers = getAvailableProviders(preferred);
  if (providers.length === 0) return [];

  const geminiList = providers.includes('gemini')
    ? GEMINI_MODEL_CASCADE.map((model) => ({ provider: 'gemini' as const, model }))
    : [];
  const groqList = providers.includes('groq')
    ? GROQ_MODEL_CASCADE.map((model) => ({ provider: 'groq' as const, model }))
    : [];

  // Interleave primary + backup across BOTH providers before exhausted fallback
  const ordered: CandidateAttempt[] = [];
  if (providers[0] === 'gemini') {
    if (geminiList[0]) ordered.push(geminiList[0]);
    if (geminiList[1]) ordered.push(geminiList[1]);
    ordered.push(...groqList.slice(0, 2));
    ordered.push(...geminiList.slice(2));
    ordered.push(...groqList.slice(2));
  } else {
    if (groqList[0]) ordered.push(groqList[0]);
    if (groqList[1]) ordered.push(groqList[1]);
    ordered.push(...geminiList.slice(0, 2));
    ordered.push(...groqList.slice(2));
    ordered.push(...geminiList.slice(2));
  }

  // Prefer non-cooled-down models first, keeping cooled-down ones only as last resort
  const fresh = ordered.filter(
    (c) => !isModelOnCooldown(`${c.provider}:${c.model}`),
  );
  const cooling = ordered.filter((c) =>
    isModelOnCooldown(`${c.provider}:${c.model}`),
  );
  return [...fresh, ...cooling];
}

/**
 * Runs structured JSON generation with JEV smart model failover:
 * skips temporarily busy/rate-limited models (429/503) and rotates across multiple
 * Gemini & Groq models automatically.
 */
export async function generateStructuredJson<T extends z.ZodTypeAny>(
  req: StructuredAiRequest<T>,
): Promise<StructuredAiResult<z.infer<T>>> {
  const preferred = req.preferredProvider ?? 'gemini';
  const attempts = buildModelAttemptOrder(preferred);

  if (attempts.length === 0) {
    throw new Error(
      'No AI API keys configured. Add GEMINI_API_KEY or GROQ_API_KEY to .env.local.',
    );
  }

  const errors: string[] = [];
  for (const cand of attempts) {
    try {
      if (cand.provider === 'gemini') {
        return await callGeminiModel(req, cand.model);
      }
      return await callGroqModel(req, cand.model);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unknown error';
      markModelBusy(`${cand.provider}:${cand.model}`, msg);
      errors.push(`${cand.provider}/${cand.model}: ${msg.slice(0, 140)}`);
    }
  }

  throw new Error(`All AI models busy (${errors.slice(0, 3).join(' | ')})`);
}

/**
 * Extracts structured JSON directly from an uploaded PDF using Gemini with fallback models.
 */
export async function generateStructuredJsonFromPdf<T extends z.ZodTypeAny>(req: {
  pdfBase64: string;
  systemPrompt: string;
  userPrompt: string;
  schema: T;
}): Promise<StructuredAiResult<z.infer<T>>> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is required to parse uploaded PDF resumes.',
    );
  }

  const ai = new GoogleGenAI({ apiKey });
  const jsonSchema = z.toJSONSchema(req.schema);
  const errors: string[] = [];

  for (const model of GEMINI_MODEL_CASCADE.slice(0, 4)) {
    try {
      const response = await ai.models.generateContent({
        model,
        contents: [
          {
            role: 'user',
            parts: [
              {
                inlineData: {
                  mimeType: 'application/pdf',
                  data: req.pdfBase64,
                },
              },
              { text: req.userPrompt },
            ],
          },
        ],
        config: {
          systemInstruction: req.systemPrompt,
          responseMimeType: 'application/json',
          responseJsonSchema: jsonSchema,
          temperature: 0.1,
        },
      });

      const text = response.text?.trim();
      if (!text) {
        throw new Error(`Gemini (${model}) returned an empty PDF parse response.`);
      }

      const parsed = safeParseWithSchema(req.schema, text);
      return {
        data: parsed,
        providerUsed: 'gemini',
        modelUsed: model,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'PDF parse failed';
      markModelBusy(`gemini:${model}`, msg);
      errors.push(`${model}: ${msg.slice(0, 120)}`);
    }
  }

  throw new Error(`PDF parse failed across Gemini models (${errors.join(' | ')})`);
}
