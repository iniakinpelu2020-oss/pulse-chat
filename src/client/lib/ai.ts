import { AI_URL, supabase } from './supabase';

export interface AiTurn {
  role: 'user' | 'assistant';
  content: string;
}

export interface AiResult {
  text?: string;
  replies?: string[];
}

async function callAi(mode: 'chat' | 'smart_replies', messages: AiTurn[]): Promise<AiResult> {
  if (!AI_URL) throw new Error('The AI assistant is not connected yet.');
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error('Please sign in again.');

  let response: Response;
  try {
    response = await fetch(`${AI_URL}/`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ mode, messages }),
    });
  } catch {
    throw new Error('Could not reach the AI assistant. Check your connection.');
  }

  let payload: { text?: string; replies?: string[]; error?: string } = {};
  try {
    payload = (await response.json()) as typeof payload;
  } catch {
    // Ignore non-JSON bodies.
  }
  if (!response.ok) {
    throw new Error(payload.error || 'The AI assistant is busy. Try again in a moment.');
  }
  return payload;
}

export async function askAi(messages: AiTurn[]): Promise<string> {
  const result = await callAi('chat', messages);
  const text = (result.text ?? '').trim();
  if (!text) throw new Error('The assistant gave an empty answer. Try again.');
  return text;
}

export async function getSmartReplies(messages: AiTurn[]): Promise<string[]> {
  const result = await callAi('smart_replies', messages);
  return (result.replies ?? []).slice(0, 3);
}

export function describeForAi(kind: string, body: string): string {
  const caption = body.trim();
  if (kind === 'image') return caption ? `[photo] ${caption}` : '[photo]';
  if (kind === 'video') return caption ? `[video] ${caption}` : '[video]';
  return caption || '[empty message]';
}

export function buildTranscript(
  messages: { senderId: string; kind: string; body: string }[],
  myId: string,
  otherName: string,
): string {
  return messages
    .slice(-20)
    .map((m) => `${m.senderId === myId ? 'Me' : otherName}: ${describeForAi(m.kind, m.body)}`)
    .join('\n');
}

export const TRANSLATE_LANGUAGES = ['English', 'French', 'Spanish', 'Portuguese', 'Arabic', 'Hindi', 'Yoruba', 'Hausa', 'German'];
