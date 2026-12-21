import { BadRequestException, Inject, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { APP_CONFIG, AppConfig } from '../config';
import type { Fetcher } from './outbox.service';

/** Languages that need a real server to run. Python, JavaScript, HTML and CSS run safely in the browser instead. Ids are Judge0 language ids. */
export const SERVER_LANGUAGES: Record<string, { id: number; label: string }> = {
  java: { id: 62, label: 'Java' },
  cpp: { id: 54, label: 'C++' },
  c: { id: 50, label: 'C' },
  csharp: { id: 51, label: 'C#' },
  go: { id: 60, label: 'Go' },
  rust: { id: 73, label: 'Rust' },
  php: { id: 68, label: 'PHP' },
  ruby: { id: 72, label: 'Ruby' },
  kotlin: { id: 78, label: 'Kotlin' },
  typescript: { id: 74, label: 'TypeScript' },
};
const MAX_SOURCE = 20_000;
const MAX_STDIN = 2_000;
const MAX_OUT = 8_000;

/** Runs a learner's program on a separate sandbox server (Judge0). This API never runs learner code itself. */
@Injectable()
export class RunnerService {
  fetcher: Fetcher = (...a) => fetch(...a);
  constructor(@Inject(APP_CONFIG) private readonly cfg: AppConfig) {}

  languages() { return { enabled: !!this.cfg.connect.judge0.url, languages: Object.entries(SERVER_LANGUAGES).map(([key, v]) => ({ key, label: v.label })) }; }

  async run(language: string, source: string, stdin = '') {
    const lang = SERVER_LANGUAGES[language];
    if (!lang) throw new BadRequestException('That language is not available');
    if (source.length > MAX_SOURCE) throw new BadRequestException('That program is too long');
    if (stdin.length > MAX_STDIN) throw new BadRequestException('That input is too long');
    const { url, key } = this.cfg.connect.judge0;
    if (!url) throw new ServiceUnavailableException('Running Java, C++ and other languages is not switched on yet. Python and JavaScript work in the lab right now.');
    const r = await this.fetcher(`${url}/submissions?base64_encoded=false&wait=true`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(key ? { 'X-Auth-Token': key } : {}) },
      // Hard limits on every run: short time, small memory, no network, small output.
      body: JSON.stringify({
        language_id: lang.id, source_code: source, stdin,
        cpu_time_limit: 3, wall_time_limit: 6, memory_limit: 128_000, max_file_size: 1024, enable_network: false,
      }),
      signal: AbortSignal.timeout(15_000),
    }).catch(() => { throw new ServiceUnavailableException('The code runner did not answer. Try again in a moment.'); });
    if (!r.ok) throw new ServiceUnavailableException('The code runner is busy. Try again in a moment.');
    const j = (await r.json()) as { stdout?: string | null; stderr?: string | null; compile_output?: string | null; status?: { id: number; description: string }; time?: string; message?: string | null };
    const clip = (t?: string | null) => (t ?? '').slice(0, MAX_OUT);
    return {
      status: j.status?.description ?? 'Unknown',
      ok: j.status?.id === 3,
      stdout: clip(j.stdout), stderr: clip(j.stderr || j.message), compileOutput: clip(j.compile_output), time: j.time ?? null,
    };
  }
}
