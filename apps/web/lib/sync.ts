import { HttpTransport, IndexedDbStore, SyncClient } from '@desloop/sync-client';
import { API_URL, getAccessToken } from './session';
import { createSyncLock } from './sync-lock';

let clientPromise: Promise<SyncClient> | null = null;

/** One client per browser tab, backed by IndexedDB so work survives closing the app. */
export function getSyncClient(): Promise<SyncClient> {
  clientPromise ??= SyncClient.create({
    store: new IndexedDbStore('desloop'),
    transport: new HttpTransport(API_URL, getAccessToken),
    withSyncLock: createSyncLock(typeof navigator !== 'undefined' ? navigator.locks : undefined),
  });
  return clientPromise;
}
