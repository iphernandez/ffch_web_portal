import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FfchData } from '../models/ffch-data.model';
import { DEFAULT_TDP_WEIGHTS } from '../models/tdp.model';
import { DataStoreService } from './data-store.service';
import { RemoteSyncService } from './remote-sync.service';
import { ScoringService } from './scoring.service';
import { SeasonArchiveService } from './season-archive.service';
import { TeamBalancerService } from './team-balancer.service';

describe('SeasonArchiveService', () => {
  let data: FfchData;
  let service: SeasonArchiveService;
  let writes: Array<{ path: string; value: unknown }>;
  let archiveExists: boolean;
  let version: number;
  let setBaseVersion: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 24));
    data = {
      players: [
        { id: 'one', galactico: 'Uno', bullying: '', wanombre: '', wanumber: '', posicion: 1, activo: true, sedeTemporadaAnterior: true, socioFundador: false, rating: 8 },
        { id: 'two', galactico: 'Dos', bullying: '', wanombre: '', wanumber: '', posicion: 2, activo: true, sedeTemporadaAnterior: false, socioFundador: false }
      ],
      weeklyRecords: [
        { id: 'one-2026', playerId: 'one', fecha: '2026-12-24', rsvp: true, jugo: true, sede: true, pago: true, tarde: false },
        { id: 'two-2027', playerId: 'two', fecha: '2027-01-07', rsvp: true, jugo: true, sede: true, pago: true, tarde: false }
      ],
      tdpHistory: [{ id: 'one-anualidad-2025', playerId: 'one', category: 'anualidad', year: 2025, participated: true }],
      seasonConfig: { id: 'default', weights: DEFAULT_TDP_WEIGHTS, ptsTemporadaAnteriorIncludedInSum: true },
      updatedAt: '2026-12-24'
    };
    writes = [];
    archiveExists = false;
    version = 3;
    setBaseVersion = vi.fn();
    const store = {
      exportAll: async () => structuredClone(data),
      players: { bulkPut: vi.fn() },
      seasonConfig: {},
      saveSeasonConfig: vi.fn(),
      transaction: async (_mode: string, _tables: unknown, callback: () => Promise<void>) => callback()
    } as unknown as DataStoreService;
    const remoteSync = { getBaseVersion: async () => 3, setBaseVersion } as unknown as RemoteSyncService;
    service = new SeasonArchiveService(store, remoteSync, new ScoringService(), new TeamBalancerService());
    Object.assign(service, { database: {
      doc: (parent: { path?: string }, ...segments: string[]) => ({ path: [parent?.path, ...segments].filter(Boolean).join('/') }),
      runTransaction: async (_firestore: unknown, callback: (transaction: unknown) => Promise<unknown>) => callback({
        get: async (ref: { path: string }) => ref.path.startsWith('seasonArchives/')
          ? { exists: () => archiveExists }
          : { exists: () => true, data: () => ({ ...data, version }) },
        set: (ref: { path: string }, value: unknown) => { writes.push({ path: ref.path, value }); }
      })
    } });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('archives final scores and weeks and advances the shared year atomically', async () => {
    expect(await service.closeYear(2026)).toBe(2027);
    const archivedPlayer = writes.find((entry) => entry.path === 'seasonArchives/2026/players/one')?.value as { summary: { puntos: number }; weeklyRecords: unknown[]; rating: number };
    expect(archivedPlayer.summary.puntos).toBeCloseTo(12 * 1.02);
    expect(archivedPlayer.weeklyRecords).toHaveLength(1);
    expect(archivedPlayer.rating).toBe(8);
    const shared = writes.find((entry) => entry.path === 'data/ffch-puntuacion')?.value as FfchData;
    expect(shared.seasonConfig.activeYear).toBe(2027);
    expect(shared.seasonConfig.activeYearStartedAt).toBe('2026-12-24');
    expect(shared.weeklyRecords).toHaveLength(2);
    expect(shared.players[0]).toMatchObject({ rating: 8, sedeTemporadaAnterior: false });
    expect(shared.players[1].rating).toBeDefined();
    expect(setBaseVersion).toHaveBeenCalledWith(4);
  });

  it('rejects duplicate closures and stale data before writing anything', async () => {
    archiveExists = true;
    await expect(service.closeYear(2026)).rejects.toThrow('ya fue cerrado');
    expect(writes).toHaveLength(0);
    archiveExists = false;
    version = 4;
    await expect(service.closeYear(2026)).rejects.toThrow('desactualizados');
    expect(writes).toHaveLength(0);
  });

  it('can archive the previous year after the automatic change without resetting the new season', async () => {
    vi.setSystemTime(new Date(2027, 0, 2));
    data.seasonConfig.activeYear = 2027;

    expect(await service.closeYear(2026)).toBe(2027);

    const shared = writes.find((entry) => entry.path === 'data/ffch-puntuacion')?.value as FfchData;
    expect(shared.seasonConfig.activeYear).toBe(2027);
    expect(shared.players[0].sedeTemporadaAnterior).toBe(true);
    expect(shared.weeklyRecords).toHaveLength(2);
  });

  it('accepts an identical archive in a backup but refuses to overwrite a different one', async () => {
    const archive = service.prepareArchive(data, 2026, '2026-12-24T00:00:00.000Z');
    vi.spyOn(service, 'listArchives').mockResolvedValue([archive]);

    await expect(service.restoreArchives([structuredClone(archive)])).resolves.toBeUndefined();
    const different = structuredClone(archive);
    different.players[0].summary.puntos = 999;
    await expect(service.restoreArchives([different])).rejects.toThrow('no se puede sobrescribir');
  });

  it('archives early-start dates with their assigned season', () => {
    data.weeklyRecords.push({ id: 'early', playerId: 'one', fecha: '2026-12-31', seasonYear: 2027, rsvp: true, jugo: true, sede: true, pago: true, tarde: false });

    const archived = service.prepareArchive(data, 2027, '2027-12-31T00:00:00.000Z');

    expect(archived.players[0].weeklyRecords.map((record) => record.id)).toEqual(['early']);
  });
});
