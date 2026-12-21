// Apex AI Worker · Cloudflare Workers AI, no external API key.
// Uses the Workers AI binding `env.AI` (see wrangler.toml: [ai] binding = "AI").

export interface Env {
  AI: {
    run: (model: string, input: Record<string, unknown>) => Promise<unknown>;
  };
  SUPABASE_URL: string;
  SUPABASE_ANON_KEY: string;
  ALLOWED_ORIGINS?: string;
}

interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

const MODEL = '@cf/meta/llama-3.1-8b-instruct-fast';

const BASE_SYSTEM =
  'You are Apex AI, a concise and friendly assistant inside a messaging app. ' +
  'Reply in the language of the user. Keep answers short and useful. Do not invent facts.';

const SMART_REPLY_SYSTEM =
  'You write short, natural chat replies. Reply with ONLY a JSON array of 3 strings. ' +
  'Each string is a message the user could send next. Each must be under 70 characters. ' +
  'No numbering, no markdown, no extra text.';

function corsHeaders(request: Request, env: Env): Record<string, string> {
  const origin = request.headers.get('Origin') ?? '';
  const allowed = (env.ALLOWED_ORIGINS ?? '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
  const ok =
    allowed.includes(origin) ||
    /^https:\/\/[a-z0-9-]+\.(pages\.dev|freebuff\.site|agent37\.app)$/i.test(origin) ||
    /^http:\/\/localhost:\d+$/i.test(origin) ||
    /^http:\/\/127\.0\.0\.1:\d+$/i.test(origin);
  return {
    'Access-Control-Allow-Origin': ok ? origin : allowed[0] ?? 'null',
    'Access-Control-Allow-Headers': 'authorization, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  };
}

function json(body: unknown, status: number, headers: Record<string, string>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...headers },
  });
}

function sanitizeMessages(input: unknown): ChatMessage[] | null {
  if (!Array.isArray(input)) return null;
  const clean: ChatMessage[] = [];
  let total = 0;
  for (const raw of input.slice(-30)) {
    if (!raw || typeof raw !== 'object') continue;
    const role = (raw as ChatMessage).role;
    const content = (raw as ChatMessage).content;
    if (role !== 'user' && role !== 'assistant' && role !== 'system') continue;
    if (typeof content !== 'string') continue;
    const text = content.trim().slice(0, 6000);
    if (!text) continue;
    total += text.length;
    if (total > 24000) break;
    clean.push({ role, content: text });
  }
  return clean.length > 0 ? clean : null;
}

function extractText(result: unknown): string {
  if (typeof result === 'string') return result;
  if (result && typeof result === 'object') {
    const record = result as Record<string, unknown>;
    if (typeof record.response === 'string') return record.response;
    if (typeof record.result === 'string') return record.result;
  }
  return '';
}

function parseReplies(text: string): string[] {
  const cleaned = text.replace(/```(?:json)?/gi, '').trim();
  const start = cleaned.indexOf('[');
  const end = cleaned.lastIndexOf(']');
  if (start >= 0 && end > start) {
    try {
      const parsed: unknown = JSON.parse(cleaned.slice(start, end + 1));
      if (Array.isArray(parsed)) {
        const list = parsed
          .filter((item): item is string => typeof item === 'string')
          .map((item) => item.replace(/^[-*\d.\s"']+/, '').replace(/["']$/, '').trim())
          .filter((item) => item.length > 0 && item.length <= 140)
          .slice(0, 3);
        if (list.length > 0) return list;
      }
    } catch {
      // fall through to line parsing
    }
  }
  return cleaned
    .split('\n')
    .map((line) => line.replace(/^[-*\d.)\s"']+/, '').replace(/["']$/, '').trim())
    .filter((line) => line.length > 0 && line.length <= 140)
    .slice(0, 3);
}

async function verifyUser(request: Request, env: Env): Promise<boolean> {
  const auth = request.headers.get('Authorization') ?? '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  if (!token) return false;
  try {
    const res = await fetch(`${env.SUPABASE_URL}/auth/v1/user`, {
      headers: { apikey: env.SUPABASE_ANON_KEY, Authorization: `Bearer ${token}` },
    });
    if (!res.ok) return false;
    const user = (await res.json()) as { id?: string; role?: string };
    return typeof user.id === 'string' && user.id.length > 0;
  } catch {
    return false;
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const cors = corsHeaders(request, env);

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: cors });
    }
    if (request.method !== 'POST') {
      return json({ error: 'Use POST.' }, 405, cors);
    }
    if (!env.AI || typeof env.AI.run !== 'function') {
      return json({ error: 'The AI binding is not set. Add [ai] binding = "AI".' }, 503, cors);
    }
    const url = new URL(request.url);
    if (url.pathname !== '/' && url.pathname !== '/ai') {
      return json({ error: 'Not found.' }, 404, cors);
    }
    if (!(await verifyUser(request, env))) {
      return json({ error: 'Sign in first.' }, 401, cors);
    }

    let body: { mode?: string; messages?: unknown };
    try {
      body = (await request.json()) as { mode?: string; messages?: unknown };
    } catch {
      return json({ error: 'Bad JSON.' }, 400, cors);
    }

    const messages = sanitizeMessages(body.messages);
    if (!messages) {
      return json({ error: 'Messages are required.' }, 400, cors);
    }
    // Never let the client override the system prompt.
    const userAndAssistant = messages.filter((m) => m.role !== 'system');

    try {
      if (body.mode === 'smart_replies') {
        const result = await env.AI.run(MODEL, {
          messages: [{ role: 'system', content: SMART_REPLY_SYSTEM }, ...userAndAssistant],
          max_tokens: 220,
          temperature: 0.7,
        });
        const replies = parseReplies(extractText(result));
        if (replies.length === 0) {
          return json({ error: 'No replies were generated.' }, 502, cors);
        }
        return json({ replies }, 200, cors);
      }

      const result = await env.AI.run(MODEL, {
        messages: [{ role: 'system', content: BASE_SYSTEM }, ...userAndAssistant],
        max_tokens: 800,
        temperature: 0.6,
      });
      const text = extractText(result).trim();
      if (!text) {
        return json({ error: 'The assistant gave an empty answer.' }, 502, cors);
      }
      return json({ text }, 200, cors);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'AI request failed.';
      return json({ error: message }, 502, cors);
    }
  },
};
