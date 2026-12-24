import { Injectable } from '@angular/core';
import { collection, doc, getDocs, runTransaction, writeBatch } from 'firebase/firestore';
import { FfchData } from '../models/ffch-data.model';
import { SeasonArchive, SeasonArchivePlayer } from '../models/season-archive.model';
import { DataStoreService } from './data-store.service';
import { firestore } from './firebase';
import { RemoteSyncService } from './remote-sync.service';
import { ScoringService } from './scoring.service';
import { TeamBalancerService } from './team-balancer.service';
import { recordSeasonYear } from '../utils/season-year';

const ARCHIVES = 'seasonArchives';

@Injectable({ providedIn: 'root' })
export class SeasonArchiveService {
  private readonly database = { doc, runTransaction };

  constructor(
    private readonly store: DataStoreService,
    private readonly remoteSync: RemoteSyncService,
    private readonly scoring: ScoringService,
    private readonly balancer: TeamBalancerService
  ) {}

  prepareArchive(data: FfchData, year: number, closedAt: string): SeasonArchive {
    const records = data.weeklyRecords.filter((record) => recordSeasonYear(record) === year);
    const historicalPoints = new Map(data.players.filter((player) => player.activo).map((player) => [
      player.id,
      this.scoring.summarizePlayer(player.id, data.weeklyRecords, data.tdpHistory, data.seasonConfig.weights,
        player.sedeTemporadaAnterior, data.seasonConfig.ptsTemporadaAnteriorIncludedInSum, player.socioFundador).puntos
    ]));
    const maximum = Math.max(0, ...historicalPoints.values());
    const players: SeasonArchivePlayer[] = data.players.map((player) => ({
      player: { ...player },
      summary: this.scoring.summarizePlayer(player.id, records, data.tdpHistory, data.seasonConfig.weights,
        player.sedeTemporadaAnterior, data.seasonConfig.ptsTemporadaAnteriorIncludedInSum, player.socioFundador),
      rating: player.rating ?? this.balancer.toRatingFromPoints(historicalPoints.get(player.id) ?? 0, maximum || 1),
      weeklyRecords: records.filter((record) => record.playerId === player.id)
    }));
    return { year, closedAt, seasonConfig: data.seasonConfig, players };
  }

  async closeYear(year: number): Promise<number> {
    const calendarYear = new Date().getFullYear();
    if (!Number.isInteger(year) || year < calendarYear - 1 || year > calendarYear) {
      throw new Error('Solo se puede cerrar el año actual o el anterior.');
    }
    const baseVersion = await this.remoteSync.getBaseVersion();
    if (baseVersion === null) throw new Error('Sincroniza desde Firestore antes de comenzar el nuevo año.');
    const local = await this.store.exportAll();
    const archiveRef = this.database.doc(firestore, ARCHIVES, String(year));
    const dataRef = this.database.doc(firestore, 'data/ffch-puntuacion');
    const result = await this.database.runTransaction(firestore, async (transaction) => {
      const [dataSnapshot, archiveSnapshot] = await Promise.all([
        transaction.get(dataRef), transaction.get(archiveRef)
      ]);
      if (!dataSnapshot.exists()) throw new Error('No hay datos compartidos en Firestore.');
      if (archiveSnapshot.exists()) throw new Error(`El año ${year} ya fue cerrado.`);
      const { version, ...data } = dataSnapshot.data() as FfchData & { version?: number };
      if ((version ?? 0) !== baseVersion || !this.sameData(local, data)) {
        throw new Error('Hay cambios pendientes o datos desactualizados. Sincroniza y guarda los cambios antes de cerrar el año.');
      }
      const activeYear = Math.max(calendarYear, data.seasonConfig.activeYear ?? 0);
      const nextYear = year + 1;
      if (nextYear < activeYear) throw new Error('No se puede retroceder el año activo.');
      if (data.players.length > 450) throw new Error('Hay demasiados jugadores para cerrar el año en una sola operación.');
      const archive = this.prepareArchive(data, year, new Date().toISOString());
      const advancing = nextYear > activeYear;
      const ratings = new Map(archive.players.map((entry) => [entry.player.id, entry.rating]));
      const players = data.players.map((player) => ({
        ...player,
        rating: player.rating ?? ratings.get(player.id)!,
        sedeTemporadaAnterior: advancing ? false : player.sedeTemporadaAnterior
      }));
      const { activeYearStartedAt, ...previousConfig } = data.seasonConfig;
      const now = new Date();
      const startDate = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
      const seasonConfig = { ...previousConfig, activeYear: nextYear, ...(advancing ? { activeYearStartedAt: startDate } : {}) };
      const nextVersion = (version ?? 0) + 1;
      transaction.set(archiveRef, { year, closedAt: archive.closedAt, seasonConfig: archive.seasonConfig });
      for (const entry of archive.players) transaction.set(this.database.doc(archiveRef, 'players', entry.player.id), entry);
      transaction.set(dataRef, { ...data, players, seasonConfig, version: nextVersion, updatedAt: new Date().toISOString() });
      return { nextYear, nextVersion, players, seasonConfig };
    });
    try {
      await this.store.transaction('rw', [this.store.players, this.store.weeklyRecords, this.store.tdpHistory, this.store.seasonConfig], async () => {
        if (!this.sameData(local, await this.store.exportAll())) throw new Error('Local data changed.');
        await this.store.players.bulkPut(result.players);
        await this.store.saveSeasonConfig(result.seasonConfig);
      });
      await this.remoteSync.setBaseVersion(result.nextVersion);
    } catch {
      throw new Error('El año se cerró en Firestore, pero este dispositivo no se actualizó. Respalda tus cambios y sincroniza desde Firestore.');
    }
    return result.nextYear;
  }

  async listArchives(): Promise<SeasonArchive[]> {
    const headers = await getDocs(collection(firestore, ARCHIVES));
    return Promise.all(headers.docs.map(async (header) => {
      const players = await getDocs(collection(header.ref, 'players'));
      return { ...header.data(), players: players.docs.map((entry) => entry.data() as SeasonArchivePlayer) } as SeasonArchive;
    }));
  }

  async restoreArchives(archives: SeasonArchive[]): Promise<void> {
    const existing = await this.listArchives();
    const years = new Set<number>();
    for (const archive of archives) {
      if (!Number.isInteger(archive.year) || !Array.isArray(archive.players) || archive.players.length > 450 || years.has(archive.year)) {
        throw new Error('El respaldo contiene un historial de años inválido.');
      }
      years.add(archive.year);
      const current = existing.find((item) => item.year === archive.year);
      if (current && !this.sameArchive(current, archive)) {
        throw new Error(`El historial de ${archive.year} ya existe y es diferente; no se puede sobrescribir.`);
      }
    }
    for (const archive of archives) {
      if (existing.some((item) => item.year === archive.year)) continue;
      const archiveRef = doc(firestore, ARCHIVES, String(archive.year));
      const batch = writeBatch(firestore);
      batch.set(archiveRef, { year: archive.year, closedAt: archive.closedAt, seasonConfig: archive.seasonConfig });
      for (const player of archive.players) batch.set(doc(archiveRef, 'players', player.player.id), player);
      await batch.commit();
    }
  }

  private sameArchive(left: SeasonArchive, right: SeasonArchive): boolean {
    const normalize = (archive: SeasonArchive) => ({
      ...archive,
      players: [...archive.players].sort((first, second) => first.player.id.localeCompare(second.player.id))
    });
    return JSON.stringify(this.stable(normalize(left))) === JSON.stringify(this.stable(normalize(right)));
  }

  private sameData(left: FfchData, right: FfchData): boolean {
    const normalize = (data: FfchData) => ({
      players: [...data.players].sort((first, second) => first.id.localeCompare(second.id)),
      weeklyRecords: [...data.weeklyRecords].sort((first, second) => first.id.localeCompare(second.id)),
      tdpHistory: [...data.tdpHistory].sort((first, second) => first.id.localeCompare(second.id)),
      seasonConfig: data.seasonConfig
    });
    return JSON.stringify(this.stable(normalize(left))) === JSON.stringify(this.stable(normalize(right)));
  }

  private stable(value: unknown): unknown {
    if (Array.isArray(value)) return value.map((item) => this.stable(item));
    if (value && typeof value === 'object') {
      return Object.fromEntries(Object.entries(value).sort(([first], [second]) => first.localeCompare(second))
        .map(([key, item]) => [key, this.stable(item)]));
    }
    return value;
  }
}
