import { PercentPipe } from '@angular/common';
import { Component, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Player } from '../../core/models/player.model';
import { SeasonConfig } from '../../core/models/season-config.model';
import { TdpCategory, TdpHistoryCategory, TdpHistoryEntry, TdpWeights } from '../../core/models/tdp.model';
import { AuthService } from '../../core/services/auth.service';
import { DataStoreService } from '../../core/services/data-store.service';
import { EventService } from '../../core/services/event.service';
import { RemoteSyncService } from '../../core/services/remote-sync.service';
import { ScoringService, WeeklyScore } from '../../core/services/scoring.service';
import { FfchData } from '../../core/models/ffch-data.model';
import { SeasonArchive } from '../../core/models/season-archive.model';
import { SeasonArchiveService } from '../../core/services/season-archive.service';

const TDP_CATEGORIES: Array<{ value: TdpHistoryCategory; label: string }> = [
  { value: 'anualidad', label: 'Año (Anualidad)' },
  { value: 'pretemporada', label: 'Pre Temporada' },
  { value: 'gala', label: 'Galas' },
  { value: 'partidoPavo', label: 'Partido del Pavo' },
  { value: 'anfitrionGala', label: 'Anfitrión Gala' },
  { value: 'teamBuilding', label: 'Team Building' }
];

const TDP_WEIGHT_CATEGORIES: Array<{ value: TdpCategory; label: string }> = [
  ...TDP_CATEGORIES,
  { value: 'socioFundador', label: 'Socio Fundador' }
];

@Component({
  selector: 'app-tdp',
  imports: [FormsModule, PercentPipe],
  templateUrl: './tdp.component.html',
  styleUrl: './tdp.component.scss'
})
export class TdpComponent {
  readonly categories = TDP_CATEGORIES;
  readonly weightCategories = TDP_WEIGHT_CATEGORIES;
  readonly players = signal<Player[]>([]);
  readonly seasonConfig = signal<SeasonConfig | null>(null);
  readonly yearParticipation = signal<Record<string, Partial<Record<TdpHistoryCategory, boolean>>>>({});
  readonly tdpValues = signal<Record<string, number>>({});
  readonly eventSyncMessage = signal('');
  readonly syncMessage = signal('');
  readonly archives = signal<SeasonArchive[]>([]);
  readonly archiveMessage = signal('');
  readonly closingYear = signal(false);
  year = new Date().getFullYear();

  private history: TdpHistoryEntry[] = [];

  constructor(
    private readonly store: DataStoreService,
    private readonly scoring: ScoringService,
    private readonly auth: AuthService,
    private readonly events: EventService,
    private readonly remoteSync: RemoteSyncService,
    private readonly seasonArchives: SeasonArchiveService
  ) {
    void this.load();
    void this.loadArchives();
  }

  get isAdmin(): boolean {
    return this.auth.currentUser()?.isAdmin ?? false;
  }

  async load(): Promise<void> {
    const pendingFromEvents = await this.syncEventAttendance();
    const [localPlayers, localConfig, localHistory, remote, baseVersion] = await Promise.all([
      this.store.players.orderBy('posicion').toArray(),
      this.store.getSeasonConfig(),
      this.store.tdpHistory.toArray(),
      this.remoteSync.pull().catch(() => null),
      this.remoteSync.getBaseVersion()
    ]);
    const shared = remote && (remote.data.seasonConfig.activeYear ?? 0) >= (localConfig.activeYear ?? 0)
      && ((remote.data.seasonConfig.activeYear ?? 0) > (localConfig.activeYear ?? 0) || remote.version > (baseVersion ?? -1))
      ? remote.data : null;
    const players = shared ? [...shared.players].sort((first, second) => first.posicion - second.posicion) : localPlayers;
    const seasonConfig = shared?.seasonConfig ?? localConfig;
    const history = shared?.tdpHistory ?? localHistory;
    if (shared) this.syncMessage.set('Se muestran datos compartidos más recientes; los cambios locales pendientes no aparecen. Sincroniza antes de cerrar otro año.');
    this.players.set(players);
    this.seasonConfig.set(seasonConfig);
    this.year = Math.max(new Date().getFullYear(), seasonConfig.activeYear ?? 0);
    const merged = new Map(history.map((entry) => [entry.id, entry]));
    for (const entry of pendingFromEvents) merged.set(entry.id, entry);
    this.history = [...merged.values()];
    this.refreshYearParticipation();
    this.recalculateTdp();
  }

  /**
   * Admins fold event registrations into the shared TDP automatically; non-admins can't write the shared
   * data, so they get the not-yet-applied attendance overlaid in memory instead.
   */
  private async syncEventAttendance(): Promise<TdpHistoryEntry[]> {
    try {
      if (!this.isAdmin) return await this.events.pendingTdpEntries();
      const applied = await this.events.applyRegistrationsToTdp();
      if (applied) this.eventSyncMessage.set(`${applied} asistencia(s) de eventos aplicadas al TDP y guardadas en Firestore.`);
    } catch (error) {
      console.error('No se pudieron aplicar las inscripciones de eventos al TDP:', error);
      if (this.isAdmin) this.eventSyncMessage.set('No se pudieron aplicar las inscripciones de eventos al TDP.');
    }
    return [];
  }

  setYear(year: number): void {
    if (!Number.isInteger(year) || year < 1900) return;
    this.year = year;
    this.refreshYearParticipation();
  }

  get selectedArchive(): SeasonArchive | undefined {
    return this.archives().find((archive) => archive.year === this.year);
  }

  async loadArchives(): Promise<void> {
    try {
      this.archives.set(await this.seasonArchives.listArchives());
      this.archiveMessage.set('');
    } catch {
      this.archiveMessage.set('No se pudo cargar el historial de años.');
    }
  }

  async beginNextYear(): Promise<void> {
    if (!this.isAdmin || this.closingYear()) return;
    const year = this.year;
    const confirmed = confirm(`¿Cerrar ${year} y comenzar ${year + 1}? Se guardarán los puntos y las capturas con el TDP y las sedes actuales. Al adelantar el año se desmarcan las sedes para configurarlas de nuevo. Si el año ya cambió, no se borrarán las sedes ni las capturas actuales.`);
    if (!confirmed) return;
    this.closingYear.set(true);
    try {
      await this.events.applyRegistrationsToTdp();
      const nextYear = await this.seasonArchives.closeYear(year);
      await this.load();
      this.setYear(nextYear);
      await this.loadArchives();
      this.syncMessage.set(`Año ${year} cerrado. Año activo: ${nextYear}.`);
    } catch (error) {
      this.syncMessage.set(error instanceof Error ? error.message : 'No se pudo cerrar el año.');
    } finally {
      this.closingYear.set(false);
    }
  }

  async saveParticipation(player: Player, category: TdpHistoryCategory, participated: boolean): Promise<void> {
    if (!this.isAdmin) return;
    const entry: TdpHistoryEntry = {
      id: `${player.id}-${category}-${this.year}`,
      playerId: player.id,
      category,
      year: this.year,
      participated
    };
    this.history = this.history.filter((item) => item.id !== entry.id).concat(entry);
    this.yearParticipation.update((values) => ({
      ...values,
      [player.id]: { ...values[player.id], [category]: participated }
    }));
    this.recalculateTdp();
    await this.store.tdpHistory.put(entry);
    await this.pushToFirestore((data) => ({
      ...data,
      tdpHistory: [...data.tdpHistory.filter((item) => item.id !== entry.id), entry]
    }));
  }

  async savePreviousSeasonHost(player: Player, hosted: boolean): Promise<void> {
    if (!this.isAdmin) return;
    const updated = { ...player, sedeTemporadaAnterior: hosted };
    await this.store.players.put(updated);
    this.players.update((players) => players.map((item) => item.id === player.id ? updated : item));
    await this.pushToFirestore((data) => ({
      ...data,
      players: data.players.map((item) => item.id === player.id ? { ...item, sedeTemporadaAnterior: hosted } : item)
    }));
  }

  async saveWeight(category: TdpCategory, percent: number): Promise<void> {
    if (!this.isAdmin) return;
    const config = this.seasonConfig();
    if (!config || !Number.isFinite(percent) || percent < 0) return;
    const weights: TdpWeights = { ...config.weights, [category]: percent / 100 };
    const updatedConfig = { ...config, weights };
    this.seasonConfig.set(updatedConfig);
    this.recalculateTdp();
    await this.store.saveSeasonConfig(updatedConfig);
    await this.pushToFirestore((data) => ({
      ...data,
      seasonConfig: { ...data.seasonConfig, weights: { ...data.seasonConfig.weights, [category]: percent / 100 } }
    }));
  }

  /** Local edits are mirrored to the shared Firestore data right away so other devices can sync them. */
  private async pushToFirestore(change: (data: FfchData) => FfchData): Promise<void> {
    try {
      const version = await this.remoteSync.update(change);
      this.syncMessage.set(
        version === null
          ? 'Todavía no hay datos en Firestore; usa "Guardar cambios en Firestore" en Ajustes.'
          : ''
      );
    } catch (error) {
      console.error('No se pudo guardar el TDP en Firestore:', error);
      this.syncMessage.set('Guardado solo en este dispositivo: no se pudo guardar en Firestore.');
    }
  }

  tdpFor(playerId: string): number {
    return this.tdpValues()[playerId] ?? 0;
  }

  scoreForDate(scores: WeeklyScore[], fecha: string): number {
    return scores.find((score) => score.fecha === fecha)?.ptosFecha ?? 0;
  }

  private refreshYearParticipation(): void {
    const participation: Record<string, Partial<Record<TdpHistoryCategory, boolean>>> = {};
    for (const entry of this.history) {
      if (entry.year !== this.year) continue;
      participation[entry.playerId] ??= {};
      participation[entry.playerId][entry.category] = entry.participated;
    }
    this.yearParticipation.set(participation);
  }

  private recalculateTdp(): void {
    const config = this.seasonConfig();
    if (!config) return;
    this.tdpValues.set(
      Object.fromEntries(
        this.players().map((player) => [
          player.id,
          this.scoring.computeTdp(
            this.history.filter((entry) => entry.playerId === player.id),
            config.weights,
            player.socioFundador
          )
        ])
      )
    );
  }
}
