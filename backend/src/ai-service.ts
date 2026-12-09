import { delay } from './services';

const OPENROUTER_API_URL = 'https://openrouter.ai/api/v1/chat/completions';

// Free, open-weights models on OpenRouter, ordered by preference.
// Provider diversity matters: two models on the same provider share one rate-limit pool
// (both Google Gemmas live on Google AI Studio's shared pool — when it 429s, both die).
// Chain alternates providers so consecutive failures always hit different pools.
// Audited against OpenRouter /api/v1/models 2026-12-07: baidu/ernie-5.5-flash-preview:free
// was REMOVED from the catalog (404), recursive/flint-latest became flint-v1.1 (mandatory
// reasoning → rejects effort:'none'), so both were dropped. Only models that exist AND
// tolerate effort:'none' stay in the chain. Alternates Google → NVIDIA → Particle → router
// so consecutive 429s never land on the same provider pool.
const FREE_MODELS = [
  'google/gemma-4-26b-a4b-it:free',
  'nvidia/nemotron-3-ultra-550b-a55b:free',
  'google/gemma-4-31b-it:free',
  'nvidia/nemotron-3.5-lightning:free',
  'particle-ai/particle-1:free',
  'nvidia/nemotron-3.5-super-vl:free',
  'openrouter/free',
];

// Vision-capable subset (used when a screenshot is attached)
const VISION_MODELS = [
  'google/gemma-4-26b-a4b-it:free',
  'nvidia/nemotron-3.5-super-vl:free',
  'google/gemma-4-31b-it:free',
];

interface OpenRouterMessage {
  role: 'system' | 'user' | 'assistant';
  content: string | Array<{ type: string; text?: string; image_url?: { url: string } }>;
}

const openrouterChat = async (messages: OpenRouterMessage[], model: string, timeoutMs = 55_000): Promise<string> => {
  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey) throw new Error('OPENROUTER_API_KEY is missing in environment variables');

  const headers = {
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${apiKey}`,
    'HTTP-Referer': 'https://www.theproductshift.com',
    'X-Title': 'User Mirror by Product Shift',
  };
  const buildBody = (withReasoning: boolean) => JSON.stringify({
    model,
    messages,
    temperature: 0.7,
    max_tokens: 8192, // pitch/selection JSON can exceed 4096 tokens; truncation = unparseable JSON
    // CRITICAL: reasoning-flavored models (confirmed: nemotron-3.5-lightning) can burn the
    // ENTIRE max_tokens budget on thinking and return content=null with finish_reason=length.
    // 'low' was ignored by the provider; 'none' explicitly disables reasoning (OpenRouter docs).
    // Omitting this field entirely leaves provider default = often ON.
    ...(withReasoning ? { reasoning: { effort: 'none' } } : {}),
  });

  // CTO FIX (E17, 2026-12-09): these fetches had NO timeout — DEADLINE_MS was only checked
  // BETWEEN attempts, so one hung provider request stalled the entire chain and the UI
  // spinner for minutes (until Vercel's 300s cap returned an HTML 504 the frontend couldn't
  // parse). Abort a single attempt instead; the chain then moves to the next free provider.
  const post = async (body: string) => {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), timeoutMs);
    try {
      return await fetch(OPENROUTER_API_URL, { method: 'POST', headers, body, signal: ctl.signal });
    } finally {
      clearTimeout(timer);
    }
  };

  let res = await post(buildBody(true));

  let bodyText = await res.text();

  // Models with mandatory reasoning reject effort:'none' with a 400 — retry once without
  // the param rather than burning a chain slot on a parameter mismatch.
  if (res.status === 400 && /reasoning/i.test(bodyText)) {
    console.warn(`[AI Service] '${model}' rejected the reasoning param — retrying without it.`);
    res = await post(buildBody(false));
    bodyText = await res.text();
  }

  if (!res.ok) {
    // Truncate: OpenRouter 429 bodies are multi-KB JSON — keep logs readable
    throw new Error(`OpenRouter API Error ${res.status}: ${bodyText.substring(0, 600)}`);
  }

  // Parse defensively: a 200 with an HTML/gateway body would otherwise throw opaquely
  let data: any;
  try {
    data = JSON.parse(bodyText);
  } catch {
    console.warn(`[AI Service] Non-JSON response from '${model}': ${bodyText.substring(0, 500)}`);
    throw new Error(`OpenRouter returned non-JSON body: ${bodyText.substring(0, 300)}`);
  }
  const choice = data?.choices?.[0];
  const content = choice?.message?.content;
  if (!content) {
    // Empty completion: log the RAW shape so we can see why (finish_reason, errors, truncation)
    const raw = JSON.stringify(data).substring(0, 500);
    console.warn(`[AI Service] EMPTY completion from '${model}' — finish_reason=${choice?.finish_reason ?? 'n/a'}, choices=${data?.choices?.length ?? 0}, error=${JSON.stringify(data?.error || null).substring(0, 200)}`);
    console.warn(`[AI Service] Raw body (truncated): ${raw}`);
    throw new Error(`OpenRouter returned no content (finish=${choice?.finish_reason || 'unknown'}, choices=${data?.choices?.length ?? 0})`);
  }
  return content;
};

export const generateContentWithFallback = async (prompt: string, screenshot?: string): Promise<string> => {
  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey) throw new Error('OPENROUTER_API_KEY is missing in environment variables');

  const maskedKey = `${apiKey.substring(0, 4)}...${apiKey.substring(apiKey.length - 4)}`;
  console.log(`[AI Service] Starting generation via OpenRouter. Key: ${maskedKey}`);

  const messages: OpenRouterMessage[] = screenshot
    ? [{
        role: 'user',
        content: [
          { type: 'text', text: prompt },
          { type: 'image_url', image_url: { url: `data:image/jpeg;base64,${screenshot}` } },
        ],
      }]
    : [{ role: 'user', content: prompt }];

  const textOnlyMessages: OpenRouterMessage[] = [{ role: 'user', content: prompt }];

  // Retryable errors: 429 (rate limit — clears "shortly"), 503/500 (busy), empty completion.
  // BUT: a deadline caps the whole chain. The pitch endpoint makes 3 AI calls inside a 300s
  // Vercel limit — without this, retries alone burn the clock and we 504 before finishing.
  const DEADLINE_MS = 60_000; // max 60s per AI call → worst case ~180s for 3 calls
  const startedAt = Date.now();
  const timeLeft = () => DEADLINE_MS - (Date.now() - startedAt);
  const isRetryable = (msg: string) =>
    msg.includes('429') || msg.includes('503') || msg.includes('500') || msg.includes('no content');

  let lastError: any = null;
  const errorLog: string[] = [];
  const modelsToTry = screenshot ? VISION_MODELS : FREE_MODELS;

  // Passes across the chain: a 429 usually clears within seconds; empty completions
  // move straight to the next provider rather than hammering the same one.
  for (let pass = 0; pass < 2; pass++) {
    if (pass === 1) {
      if (timeLeft() < 15_000) break;
      console.log('[AI Service] Pass 1 exhausted all models — waiting 4s then retrying chain.');
      await delay(4000);
    }
    for (const model of modelsToTry) {
      if (timeLeft() < 5_000) break;
      for (let attempt = 0; attempt < 3; attempt++) {
        if (timeLeft() < 5_000) break;
        try {
          // Per-attempt timeout scales with the remaining chain deadline (E17).
          const attemptTimeout = Math.max(5_000, Math.min(50_000, timeLeft() - 3_000));
          const result = await openrouterChat(messages, model, attemptTimeout);
          console.log(`✅ OpenRouter model '${model}' succeeded on pass ${pass + 1} (${((Date.now() - startedAt) / 1000).toFixed(1)}s).`);
          return result;
        } catch (error: any) {
          lastError = error;
          // Truncate: OpenRouter 429 bodies are huge JSON blobs — keep logs/chat readable
          const shortMsg = String(error.message).substring(0, 220);
          errorLog.push(`${model}: ${shortMsg}`);
          console.log(`Model '${model}' failed (attempt ${attempt + 1}): ${shortMsg}`);
          const retryable = isRetryable(shortMsg);
          // Empty completion: don't retry the same model — next provider. 429/5xx: one quick retry.
          const shouldRetry = retryable && attempt < 1 && shortMsg.includes('no content') === false;
          if (shouldRetry) {
            const waitTime = 1500 * (attempt + 1);
            console.log(`[AI Service] Retryable error. Waiting ${waitTime}ms before retry.`);
            await delay(waitTime);
            continue;
          }
          break; // move to the next model
        }
      }
    }
  }

  if (timeLeft() < 5_000 && lastError) {
    console.warn(`[AI Service] Deadline hit (${DEADLINE_MS}ms) — aborting. Last error: ${String(lastError.message).substring(0, 200)}`);
  }

  // Vision fell back: retry text-only across the full chain before giving up
  if (screenshot && timeLeft() > 5_000) {
    for (const model of FREE_MODELS) {
      try {
        console.log(`[AI Service] Vision failed; trying text-only via '${model}'.`);
        return await openrouterChat(textOnlyMessages, model, Math.max(5_000, Math.min(50_000, timeLeft() - 3_000)));
      } catch (e: any) {
        lastError = e;
        errorLog.push(`vision-fallback/${model}: ${String(e.message).substring(0, 220)}`);
      }
    }
  }

  throw new Error(`All AI models failed. Errors: ${errorLog.join(' | ')}`);
};

export const generateEnhancedContent = async (expertReport: string, userSessions: any[], title: string): Promise<{ blogContent: string, excerpt: string }> => {
  const excerptPrompt = `
    You are an SEO expert. Based on the following UX audit summary, write a concise, compelling, and keyword-rich meta description of no more than 160 characters.
    Audit Title: "${title}"
    Summary: ${expertReport.substring(0, 500)}
  `;
  const excerpt = await generateContentWithFallback(excerptPrompt);

  const blogContentPrompt = `
    You are a content writer specializing in UX and technology. Your task is to transform a raw AI-generated UX audit into a well-structured and engaging blog post.

    **Instructions:**
    1.  Write a brief, compelling introduction (2-3 sentences) that hooks the reader by stating the website being audited and the key takeaway from the audit.
    2.  Present the "Expert Analysis" section clearly.
    3.  Integrate the "User Feedback" smoothly, perhaps under a heading like "What Real Users Thought".
    4.  Conclude with a short summary of the findings and a call to action for readers to get their own audit.
    5.  The tone should be professional, insightful, and easy to read.

    **Raw Data:**
    ${JSON.stringify({ expertReport, userSessions }, null, 2)}
  `;
  const blogContent = await generateContentWithFallback(blogContentPrompt);
  return { blogContent, excerpt: excerpt.replace(/"/g, '') };
};

export const getAiServiceStatus = async () => {
  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey) {
    return {
      status: 'error',
      message: 'OPENROUTER_API_KEY is missing.',
      source: 'not_configured',
      models: [],
      cacheTimestamp: null,
    };
  }

  try {
    const res = await fetch('https://openrouter.ai/api/v1/models', {
      headers: { 'Authorization': `Bearer ${apiKey}` },
    });
    if (!res.ok) throw new Error(`OpenRouter models endpoint: ${res.status}`);
    const data: any = await res.json();
    const models = (data?.data || []).map((m: any) => m.id);
    return {
      status: 'ok',
      message: 'OpenRouter AI service reachable.',
      source: 'live',
      models,
      cacheTimestamp: new Date().toISOString(),
    };
  } catch (e: any) {
    return {
      status: 'degraded',
      message: `Failed to reach OpenRouter: ${e.message}`,
      source: 'fallback',
      models: FREE_MODELS,
      cacheTimestamp: new Date().toISOString(),
    };
  }
};