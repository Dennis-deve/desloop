import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import type { Fetcher } from './outbox.service';

export interface ExportFile { path: string; content: string }
const SAFE_PATH = /^(?!.*\.\.)(?!\/)[A-Za-z0-9._\-\/]{1,120}$/;
const SAFE_REPO = /^[A-Za-z0-9._-]{1,80}$/;

/**
 * "Save to GitHub": creates a repository on the learner's own account and adds their files.
 * Their token is used for this one request and is never stored or logged.
 */
@Injectable()
export class GithubService {
  fetcher: Fetcher = (...a) => fetch(...a);

  async export(band: string | null, token: string, repo: string, description: string, isPrivate: boolean, files: ExportFile[]) {
    if (band === '7-12') throw new ForbiddenException('GitHub is for ages 13 and up');
    if (!SAFE_REPO.test(repo) || repo === '.' || repo === '..') throw new BadRequestException('Use letters, numbers, dots, dashes or underscores for the repository name');
    if (files.length === 0 || files.length > 40) throw new BadRequestException('Add between 1 and 40 files');
    let total = 0;
    for (const f of files) {
      if (!SAFE_PATH.test(f.path)) throw new BadRequestException(`"${f.path}" is not a safe file name`);
      total += f.content.length;
    }
    if (total > 400_000) throw new BadRequestException('Those files are too large to send together');
    const headers = { authorization: `Bearer ${token}`, accept: 'application/vnd.github+json', 'x-github-api-version': '2022-11-28', 'content-type': 'application/json', 'user-agent': 'desloop-academy' };
    const make = await this.fetcher('https://api.github.com/user/repos', { method: 'POST', headers, body: JSON.stringify({ name: repo, description: description.slice(0, 200), private: isPrivate, auto_init: false }), signal: AbortSignal.timeout(15_000) });
    if (make.status === 401 || make.status === 403) throw new BadRequestException('GitHub did not accept that token. It needs permission to create repositories.');
    if (make.status === 422) throw new BadRequestException('You already have a repository with that name. Pick another name.');
    if (!make.ok) throw new BadRequestException('GitHub could not create the repository right now');
    const made = (await make.json()) as { full_name: string; html_url: string };
    for (const f of files) {
      const r = await this.fetcher(`https://api.github.com/repos/${made.full_name}/contents/${f.path.split('/').map(encodeURIComponent).join('/')}`, {
        method: 'PUT', headers, body: JSON.stringify({ message: `Add ${f.path} from desloop Academy`, content: Buffer.from(f.content, 'utf8').toString('base64') }), signal: AbortSignal.timeout(15_000),
      });
      if (!r.ok) throw new BadRequestException(`The repository was created, but "${f.path}" could not be added (${r.status}). Open it on GitHub to finish.`);
    }
    return { url: made.html_url, files: files.length };
  }
}
