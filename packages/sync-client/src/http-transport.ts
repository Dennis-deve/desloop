import { AuthExpiredError, ChangeResult, NetworkError, OutboxChange, PullResponse, Transport } from './types';

type TokenSource = () => string | Promise<string>;

/** Talks to the desloop API. Maps failures onto the two errors the syncer understands. */
export class HttpTransport implements Transport {
  constructor(
    private readonly baseUrl: string,
    private readonly getAccessToken: TokenSource,
    private readonly fetchImpl: typeof fetch = (...args) => fetch(...args),
    private readonly timeoutMs = 20_000,
  ) {}

  async push(deviceId: string, changes: OutboxChange[]): Promise<ChangeResult[]> {
    const body = await this.request<{ results: ChangeResult[] }>('POST', '/sync/push', { deviceId, changes });
    return body.results;
  }

  pull(since: number, limit: number): Promise<PullResponse> {
    return this.request<PullResponse>('GET', `/sync/pull?since=${since}&limit=${limit}`);
  }

  private async request<T>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> {
    const token = await this.getAccessToken();
    if (!token) throw new AuthExpiredError();

    let res: Response;
    try {
      res = await this.fetchImpl(this.baseUrl + path, {
        method,
        headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch (err) {
      throw new NetworkError((err as Error).message);
    }

    if (res.status === 401) throw new AuthExpiredError();
    if (res.status >= 500 || res.status === 429 || res.status === 408) throw new NetworkError(`Server returned ${res.status}`);
    if (!res.ok) throw new Error(`Request failed with status ${res.status}`);
    return (await res.json()) as T;
  }
}
