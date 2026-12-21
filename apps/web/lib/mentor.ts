import { API_URL, getAccessToken } from './session';
import { localHint } from './hints';

export type Topic = 'html' | 'css' | 'javascript' | 'python';
export interface MentorRequest { question?: string; agent: 'mentor' | 'coach' | 'explain'; topic?: Topic; lessonId?: string; stepIndex?: number; code?: string }
export interface MentorReply { text: string; source: string; degraded: boolean; safety: boolean; offline?: boolean }

let asked = 0;

/** Asks the mentor. If the network or the service fails, the learner still gets a hint from this device. */
export async function askMentor(req: MentorRequest): Promise<MentorReply> {
  asked++;
  try {
    const token = await getAccessToken();
    if (!token) throw new Error('signed out');
    const res = await fetch(`${API_URL}/mentor/ask`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify(req),
      signal: AbortSignal.timeout(25_000),
    });
    if (!res.ok) throw new Error(`status ${res.status}`);
    return (await res.json()) as MentorReply;
  } catch {
    return { text: localHint(req.topic, asked), source: 'device', degraded: true, safety: false, offline: true };
  }
}
