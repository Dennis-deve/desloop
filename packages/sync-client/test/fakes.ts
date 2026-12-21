import {
  AuthExpiredError,
  ChangeResult,
  NetworkError,
  OutboxChange,
  PullResponse,
  ServerChange,
  Transport,
} from '../src/types';

/** A scriptable stand-in for the server. */
export class FakeTransport implements Transport {
  online = true;
  authOk = true;
  pushCalls: OutboxChange[][] = [];
  pullCalls: number[] = [];
  /** Pages returned by pull, in order. When empty, pull returns "nothing new". */
  pullPages: PullResponse[] = [];
  /** Override how pushes are answered. Default: every change is applied under its own id. */
  onPush: (changes: OutboxChange[]) => ChangeResult[] = (changes) =>
    changes.map((c, i) => ({
      changeId: c.changeId,
      status: 'applied',
      id: c.id,
      version: (c.baseVersion ?? 0) + 1,
      serverVersion: 100 + i,
    }));

  private gate() {
    if (!this.authOk) throw new AuthExpiredError();
    if (!this.online) throw new NetworkError('offline');
  }

  async push(_deviceId: string, changes: OutboxChange[]): Promise<ChangeResult[]> {
    this.gate();
    this.pushCalls.push(changes);
    return this.onPush(changes);
  }

  async pull(since: number): Promise<PullResponse> {
    this.gate();
    this.pullCalls.push(since);
    return this.pullPages.shift() ?? { changes: [], nextSince: since, hasMore: false };
  }
}

export const serverChange = (over: Partial<ServerChange> & Pick<ServerChange, 'entity' | 'id'>): ServerChange => ({
  deleted: false,
  serverVersion: 1,
  data: {},
  ...over,
});

let counter = 0;
/** Predictable ids so assertions are readable. */
export const sequentialUuid = () => `00000000-0000-4000-8000-${String(++counter).padStart(12, '0')}`;
