import { Component, computed, effect, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { marked } from 'marked';
import { formatEventDate, isRegistrationOpen, safeHttpUrl } from '../../core/models/event.model';
import { DataStoreService } from '../../core/services/data-store.service';
import { EventService } from '../../core/services/event.service';
import { ScoringService, PlayerScoreSummary } from '../../core/services/scoring.service';
import { TeamBalancerService } from '../../core/services/team-balancer.service';
import { RemoteSyncService } from '../../core/services/remote-sync.service';
import { recordSeasonYear } from '../../core/utils/season-year';

interface StandingRow {
  playerId: string;
  posicion: number;
  galactico: string;
  bullying: string;
  summary: PlayerScoreSummary;
  rating: number;
}

const ANNOUNCEMENTS_PATH = 'anuncios.md';
const ANNOUNCEMENTS_COLLAPSED_KEY = 'ffch.announcements.collapsed';

@Component({
  selector: 'app-dashboard',
  imports: [RouterLink],
  templateUrl: './dashboard.component.html',
  styleUrl: './dashboard.component.scss'
})
export class DashboardComponent {
  readonly loading = signal(true);
  readonly activeYear = signal(new Date().getFullYear());
  readonly syncWarning = signal('');
  readonly rows = signal<StandingRow[]>([]);
  readonly sortedRows = computed(() => [...this.rows()].sort((a, b) => b.summary.puntos - a.summary.puntos));

  readonly announcements = signal<string[]>([]);
  readonly announcementsCollapsed = signal(localStorage.getItem(ANNOUNCEMENTS_COLLAPSED_KEY) === 'true');

  readonly activeEvent = computed(() => this.events.activeEvent());
  readonly eventOpen = computed(() => {
    const event = this.activeEvent();
    return !!event && isRegistrationOpen(event);
  });
  /** null = unknown/loading. */
  readonly registeredForEvent = signal<boolean | null>(null);
  readonly formatDate = formatEventDate;
  readonly eventLocationUrl = computed(() => safeHttpUrl(this.activeEvent()?.locationUrl));

  toggleAnnouncements(): void {
    const next = !this.announcementsCollapsed();
    this.announcementsCollapsed.set(next);
    localStorage.setItem(ANNOUNCEMENTS_COLLAPSED_KEY, String(next));
  }

  constructor(
    private readonly store: DataStoreService,
    private readonly scoring: ScoringService,
    private readonly balancer: TeamBalancerService,
    private readonly events: EventService,
    private readonly remoteSync: RemoteSyncService
  ) {
    void this.load();
    void this.loadAnnouncements();
    effect(() => {
      const eventId = this.activeEvent()?.id;
      this.registeredForEvent.set(null);
      if (!eventId) return;
      this.events
        .getMyRegistration(eventId)
        .then((registration) => this.registeredForEvent.set(!!registration))
        .catch(() => this.registeredForEvent.set(null));
    });
  }

  private async loadAnnouncements(): Promise<void> {
    try {
      const response = await fetch(new URL(ANNOUNCEMENTS_PATH, document.baseURI));
      if (!response.ok) return;
      const markdown = (await response.text()).replace(/<!--[\s\S]*?-->/g, '');
      const items = markdown
        .split(/^\s*---\s*$/m)
        .map((block) => block.trim())
        .filter((block) => block.length > 0)
        .map((block) => marked.parse(block, { async: false }));
      this.announcements.set(items);
    } catch {
      // Announcements are optional; ignore load failures.
    }
  }

  async load(): Promise<void> {
    this.loading.set(true);
    const [localPlayers, localRecords, localHistory, localConfig, remote, baseVersion] = await Promise.all([
      this.store.players.toArray(),
      this.store.weeklyRecords.toArray(),
      this.store.tdpHistory.toArray(),
      this.store.getSeasonConfig(),
      this.remoteSync.pull().catch(() => {
        this.syncWarning.set('No se pudo consultar Firestore; se muestran los datos de este dispositivo.');
        return null;
      }),
      this.remoteSync.getBaseVersion()
    ]);

    const shared = remote && (remote.data.seasonConfig.activeYear ?? 0) >= (localConfig.activeYear ?? 0)
      && ((remote.data.seasonConfig.activeYear ?? 0) > (localConfig.activeYear ?? 0) || remote.version > (baseVersion ?? -1))
      ? remote.data : null;
    if (shared) this.syncWarning.set('Se muestran datos compartidos más recientes; los cambios locales pendientes no aparecen.');
    const players = shared?.players ?? localPlayers;
    const weeklyRecords = shared?.weeklyRecords ?? localRecords;
    const tdpHistory = shared?.tdpHistory ?? localHistory;
    const seasonConfig = shared?.seasonConfig ?? localConfig;

    const activePlayers = players.filter((p) => p.activo);
    const activeYear = Math.max(new Date().getFullYear(), seasonConfig.activeYear ?? 0);
    this.activeYear.set(activeYear);
    const currentYearRecords = weeklyRecords.filter((record) => recordSeasonYear(record) === activeYear);
    const summaries = new Map(
      activePlayers.map((player) => [
        player.id,
        this.scoring.summarizePlayer(
          player.id,
          currentYearRecords,
          tdpHistory,
          seasonConfig.weights,
          player.sedeTemporadaAnterior,
          seasonConfig.ptsTemporadaAnteriorIncludedInSum,
          player.socioFundador
        )
      ])
    );
    const ratingPoints = new Map(
      activePlayers.map((player) => [
        player.id,
        this.scoring.summarizePlayer(
          player.id,
          weeklyRecords,
          tdpHistory,
          seasonConfig.weights,
          player.sedeTemporadaAnterior,
          seasonConfig.ptsTemporadaAnteriorIncludedInSum,
          player.socioFundador
        ).puntos
      ])
    );
    const maxPoints = Math.max(0, ...ratingPoints.values());

    const rows: StandingRow[] = activePlayers.map((player) => {
      const summary = summaries.get(player.id)!;
      return {
        playerId: player.id,
        posicion: player.posicion,
        galactico: player.galactico,
        bullying: player.bullying,
        summary,
        rating: player.rating ?? this.balancer.toRatingFromPoints(ratingPoints.get(player.id)!, maxPoints || 1)
      };
    });

    this.rows.set(rows);
    this.loading.set(false);
  }
}
