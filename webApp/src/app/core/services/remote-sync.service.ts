import { Injectable } from '@angular/core';
import { doc, getDoc, runTransaction } from 'firebase/firestore';
import { firestore } from './firebase';
import { DataStoreService } from './data-store.service';
import { FfchData } from '../models/ffch-data.model';

const DATA_DOC_PATH = 'data/ffch-puntuacion';
const BASE_VERSION_KEY = 'remoteBaseVersion';

export interface RemoteFfchData {
  data: FfchData;
  version: number;
}

export class SyncConflictError extends Error {
  constructor() {
    super('Los datos cambiaron en Firestore desde la última vez que los leíste. Vuelve a sincronizar antes de guardar.');
  }
}

/**
 * Reads/writes the shared FFCH data (players/weeklyRecords/tdpHistory/seasonConfig) from a single
 * Firestore document. Read access is open to any signed-in user (dashboard is read-only for
 * non-admins); write access is restricted to admins via Firestore security rules, not by a token.
 */
@Injectable({ providedIn: 'root' })
export class RemoteSyncService {
  constructor(private readonly store: DataStoreService) {}

  /** Remote version this device's local data is based on, or null if it was never synced. */
  async getBaseVersion(): Promise<number | null> {
    const value = await this.store.getSetting(BASE_VERSION_KEY);
    return value === null ? null : Number(value);
  }

  async setBaseVersion(version: number): Promise<void> {
    await this.store.setSetting(BASE_VERSION_KEY, String(version));
  }

  /** Returns null if no data has ever been pushed to Firestore yet. */
  async pull(): Promise<RemoteFfchData | null> {
    const snapshot = await getDoc(doc(firestore, DATA_DOC_PATH));
    if (!snapshot.exists()) return null;

    const raw = snapshot.data();
    const { version, ...data } = raw as FfchData & { version?: number };
    return { data: data as FfchData, version: version ?? 0 };
  }

  async push(data: FfchData, expectedVersion: number): Promise<number> {
    const ref = doc(firestore, DATA_DOC_PATH);
    return runTransaction(firestore, async (tx) => {
      const snapshot = await tx.get(ref);
      const currentVersion = snapshot.exists() ? ((snapshot.data()['version'] as number) ?? 0) : 0;
      if (currentVersion !== expectedVersion) {
        throw new SyncConflictError();
      }

      const currentYear = snapshot.exists()
        ? (snapshot.data()['seasonConfig'] as FfchData['seasonConfig'] | undefined)?.activeYear ?? 0
        : 0;
      if (currentYear > (data.seasonConfig.activeYear ?? 0)) throw new SyncConflictError();

      const nextVersion = currentVersion + 1;
      tx.set(ref, { ...data, updatedAt: new Date().toISOString(), version: nextVersion });
      return nextVersion;
    }).then(async (nextVersion) => {
      await this.setBaseVersion(nextVersion);
      return nextVersion;
    });
  }

  /**
   * Applies a change on top of the latest remote data inside a transaction, so concurrent edits from other
   * devices are kept. Returns null (no-op) if nothing was ever pushed to Firestore yet.
   */
  async update(change: (data: FfchData) => FfchData): Promise<number | null> {
    const ref = doc(firestore, DATA_DOC_PATH);
    const base = await this.getBaseVersion();
    const result = await runTransaction(firestore, async (tx) => {
      const snapshot = await tx.get(ref);
      if (!snapshot.exists()) return null;

      const { version, ...data } = snapshot.data() as FfchData & { version?: number };
      const currentVersion = version ?? 0;
      const nextVersion = currentVersion + 1;
      tx.set(ref, { ...change(data as FfchData), updatedAt: new Date().toISOString(), version: nextVersion });
      return { currentVersion, nextVersion };
    });
    if (!result) return null;

    // Only advance the base when this device had the previous remote state; otherwise a later full push must still conflict.
    if (base === result.currentVersion) await this.setBaseVersion(result.nextVersion);
    return result.nextVersion;
  }
}
