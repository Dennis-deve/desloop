import { LocalRecord } from './types';

/** Merge the same progress record without allowing a later local save to be lost. */
export function mergePulledProgress(local: LocalRecord | undefined, remote: LocalRecord): LocalRecord {
  if (!local || local.deleted) return remote;
  const older = local.serverVersion !== null && remote.serverVersion !== null && local.serverVersion > remote.serverVersion;
  return {
    ...remote,
    version: older ? local.version : remote.version,
    serverVersion: older ? local.serverVersion : remote.serverVersion,
    data: {
      ...remote.data,
      furthestStep: Math.max(local.data.furthestStep ?? 0, remote.data.furthestStep ?? 0),
      completed: Boolean(local.data.completed) || Boolean(remote.data.completed),
    },
  };
}

export function mergeRecordVersion(local: LocalRecord, serverVersion: number, version?: number): LocalRecord {
  if (local.serverVersion !== null && local.serverVersion > serverVersion) return local;
  return { ...local, serverVersion, version: version ?? local.version };
}
