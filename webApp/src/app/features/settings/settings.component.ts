import { Component, computed, signal } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { DataStoreService } from '../../core/services/data-store.service';
import { RemoteSyncService } from '../../core/services/remote-sync.service';
import { CsvImportService } from '../../core/services/csv-import.service';
import { FfchData } from '../../core/models/ffch-data.model';
import { SeasonArchive } from '../../core/models/season-archive.model';
import { SeasonArchiveService } from '../../core/services/season-archive.service';
import {
  EVENT_CATEGORIES,
  EventAnswers,
  EventCategory,
  EventOption,
  EventRegistration,
  FfchEvent,
  GUEST_NAME_MAX_LENGTH,
  eventCategoryLabel,
  eventId,
  formatEventDate,
  safeHttpUrl
} from '../../core/models/event.model';
import { Player } from '../../core/models/player.model';
import { PublicUser } from '../../core/models/user.model';
import { AuthService } from '../../core/services/auth.service';
import { EventReportService } from '../../core/services/event-report.service';
import { EventService } from '../../core/services/event.service';
import { EventAnswersComponent } from '../event/event-answers.component';

interface DraftOption extends EventOption {
  /** Comma-separated editor text for `choices`. */
  choicesText: string;
}

interface EventDraft {
  category: EventCategory;
  title: string;
  description: string;
  date: string;
  deadline: string;
  location: string;
  locationUrl: string;
  options: DraftOption[];
}

function emptyDraft(): EventDraft {
  return {
    category: 'pretemporada',
    title: '',
    description: '',
    date: '',
    deadline: '',
    location: '',
    locationUrl: '',
    options: []
  };
}

/** Each zone is rendered right below the buttons that write to it. */
type MessageZone = 'sync' | 'eventList' | 'eventEditor' | 'registrations' | 'table' | 'behalf' | 'guest' | 'backup' | 'csv';

function shiftYear(value: string): string {
  return value ? `${Number(value.slice(0, 4)) + 1}${value.slice(4)}` : '';
}

@Component({
  selector: 'app-settings',
  imports: [FormsModule, NgTemplateOutlet, EventAnswersComponent],
  templateUrl: './settings.component.html',
  styleUrl: './settings.component.scss'
})
export class SettingsComponent {
  readonly messages = signal<Partial<Record<MessageZone, string>>>({});
  readonly lastVersion = signal<number | null>(null);
  readonly csvWarnings = signal<string[]>([]);

  readonly eventCategories = EVENT_CATEGORIES;
  readonly eventList = signal<FfchEvent[]>([]);
  readonly activeEventId = signal<string | null>(null);
  readonly registrationsEventId = signal<string | null>(null);
  readonly registrations = signal<EventRegistration[]>([]);
  readonly formatDate = formatEventDate;
  readonly categoryLabel = eventCategoryLabel;

  /** Active event stays in the main list even if its date passed; other past events are archived. */
  readonly upcomingEvents = computed(() =>
    this.eventList().filter((event) => !this.isPast(event) || event.id === this.activeEventId())
  );
  readonly pastEvents = computed(() =>
    this.eventList().filter((event) => this.isPast(event) && event.id !== this.activeEventId())
  );
  readonly registrationsEvent = computed(() =>
    this.eventList().find((event) => event.id === this.registrationsEventId())
  );
  readonly usage = computed(() => {
    const event = this.registrationsEvent();
    return event ? this.report.usage(event, this.registrations()) : {};
  });

  readonly players = signal<Player[]>([]);
  readonly users = signal<PublicUser[]>([]);
  readonly behalfPlayers = computed(() => {
    const registered = new Set(this.registrations().map((registration) => registration.playerId));
    return this.players().filter((player) => !registered.has(player.id));
  });
  readonly whatsappText = signal('');
  behalfPlayerId = '';
  behalfAttending = true;
  behalfAnswers: EventAnswers = {};
  guestName = '';
  readonly guestNameMaxLength = GUEST_NAME_MAX_LENGTH;

  draft: EventDraft = emptyDraft();
  /** Id of the event loaded into the editor, to warn before overwriting a different existing one. */
  editingId: string | null = null;

  constructor(
    private readonly store: DataStoreService,
    private readonly remoteSync: RemoteSyncService,
    private readonly csvImport: CsvImportService,
    private readonly events: EventService,
    private readonly report: EventReportService,
    private readonly auth: AuthService,
    private readonly seasonArchives: SeasonArchiveService
  ) {
    void this.loadEvents();
  }

  async loadEvents(): Promise<void> {
    try {
      const [eventList, activeId] = await Promise.all([this.events.listEvents(), this.events.getActiveEventId()]);
      this.eventList.set(eventList);
      this.activeEventId.set(activeId);
    } catch (error) {
      this.notify('eventList', this.errorMessage(error));
    }
  }

  newEvent(): void {
    this.draft = emptyDraft();
    this.editingId = null;
  }

  editEvent(event: FfchEvent): void {
    this.draft = {
      category: event.category,
      title: event.title,
      description: event.description,
      date: event.date,
      deadline: event.deadline ?? '',
      location: event.location,
      locationUrl: event.locationUrl ?? '',
      options: event.options.map((option) => ({
        ...option,
        required: option.required ?? false,
        limit: option.limit ?? null,
        choicesText: (option.choices ?? []).join(', ')
      }))
    };
    this.editingId = event.id;
  }

  /** Events repeat yearly with new details: copy into the editor for next year, keeping the old one as history. */
  duplicateToNextYear(event: FfchEvent): void {
    this.editEvent(event);
    this.draft.date = shiftYear(this.draft.date);
    this.draft.deadline = shiftYear(this.draft.deadline);
    this.draft.options = this.draft.options.map((option) => ({ ...option, id: crypto.randomUUID() }));
    this.editingId = null;
    this.notify('eventList', `Copiado a ${this.draft.date.slice(0, 4)}. Revisa los detalles y guarda.`);
  }

  addOption(): void {
    this.draft.options = [
      ...this.draft.options,
      { id: crypto.randomUUID(), label: '', type: 'checkbox', required: false, limit: null, choicesText: '' }
    ];
  }

  removeOption(optionId: string): void {
    this.draft.options = this.draft.options.filter((option) => option.id !== optionId);
  }

  async saveEvent(): Promise<void> {
    const { category, date, deadline } = this.draft;
    const title = this.draft.title.trim();
    const location = this.draft.location.trim();
    if (!title || !date || !location) {
      this.notify('eventEditor', 'Título, fecha y lugar son obligatorios.');
      return;
    }
    if (deadline && deadline > date) {
      this.notify('eventEditor', 'La fecha límite de inscripción debe ser antes del evento.');
      return;
    }
    const locationUrl = this.draft.locationUrl.trim() ? safeHttpUrl(this.draft.locationUrl) : null;
    if (this.draft.locationUrl.trim() && !locationUrl) {
      this.notify('eventEditor', 'El enlace del lugar debe ser una URL completa que empiece con http:// o https://.');
      return;
    }
    const options: EventOption[] = this.draft.options
      .map((option) => ({
        id: option.id,
        label: option.label.trim(),
        type: option.type,
        required: !!option.required,
        limit: option.type !== 'text' && option.limit && option.limit > 0 ? Math.floor(option.limit) : null,
        choices:
          option.type === 'choice'
            ? [...new Set(option.choicesText.split(',').map((choice) => choice.trim()).filter(Boolean))]
            : []
      }))
      .filter((option) => option.label);
    const emptyChoice = options.find((option) => option.type === 'choice' && !option.choices?.length);
    if (emptyChoice) {
      this.notify('eventEditor', `Agrega al menos un valor (separados por coma) para "${emptyChoice.label}".`);
      return;
    }

    const id = eventId(category, date);
    if (id !== this.editingId && this.eventList().some((event) => event.id === id)) {
      if (!confirm(`Ya existe un evento ${this.categoryLabel(category)} ${date.slice(0, 4)}. ¿Sobrescribirlo?`)) return;
    }

    const event: FfchEvent = {
      id,
      category,
      title,
      description: this.draft.description.trim(),
      date,
      location,
      locationUrl,
      options,
      deadline: deadline || null,
      deadlineMs: deadline ? new Date(deadline).getTime() : null,
      updatedAt: new Date().toISOString()
    };
    try {
      await this.events.saveEvent(event);
      this.editingId = id;
      this.notify('eventEditor', `Evento "${title}" guardado.`);
      await this.loadEvents();
    } catch (error) {
      this.notify('eventEditor', this.errorMessage(error));
    }
  }

  async setActiveEvent(id: string | null): Promise<void> {
    try {
      await this.events.setActiveEvent(id);
      this.activeEventId.set(id);
      this.notify('eventList', id ? 'Evento habilitado; los demás quedan deshabilitados.' : 'Todos los eventos deshabilitados.');
    } catch (error) {
      this.notify('eventList', this.errorMessage(error));
    }
  }

  async showRegistrations(id: string): Promise<void> {
    try {
      const [registrations, players, users] = await Promise.all([
        this.events.listRegistrations(id),
        this.players().length ? this.players() : this.store.players.orderBy('galactico').toArray(),
        this.users().length ? this.users() : this.auth.listUsers()
      ]);
      this.registrations.set(registrations);
      this.players.set(players);
      this.users.set(users);
      this.registrationsEventId.set(id);
      this.whatsappText.set('');
      this.resetBehalfForm();
    } catch (error) {
      this.notify('eventList', this.errorMessage(error));
    }
  }

  /** Admin registers a player (e.g. without an account); uses the linked account's uid when there is one. */
  async submitOnBehalf(): Promise<void> {
    const event = this.registrationsEvent();
    const admin = this.auth.currentUser();
    const player = this.players().find((item) => item.id === this.behalfPlayerId);
    if (!event || !admin || !player) {
      this.notify('behalf', 'Selecciona un jugador.');
      return;
    }
    const answers = this.behalfAttending ? this.report.clean(event.options, this.behalfAnswers) : {};
    const invalid = this.behalfAttending ? this.report.validate(event, answers, this.registrations()) : null;
    if (invalid) {
      this.notify('behalf', invalid);
      return;
    }

    const linkedUser = this.users().find((user) => user.playerId === player.id);
    const registration: EventRegistration = {
      userId: linkedUser?.id ?? `player-${player.id}`,
      userName: linkedUser?.name ?? '—',
      playerId: player.id,
      playerName: player.galactico,
      attending: this.behalfAttending,
      answers,
      submittedAt: new Date().toISOString(),
      registeredBy: admin.name
    };
    try {
      await this.events.submitRegistration(event.id, registration);
      this.registrations.update((items) =>
        [...items, registration].sort((a, b) => a.playerName.localeCompare(b.playerName))
      );
      this.resetBehalfForm();
      this.notify('behalf', `Inscripción de ${player.galactico} guardada.`);
      if (linkedUser) {
        try {
          if (await this.events.sendConfirmationEmail(linkedUser.email, event, registration)) {
            this.notify('behalf', `Inscripción de ${player.galactico} guardada; confirmación enviada a ${linkedUser.email}.`);
          }
        } catch (error) {
          console.error('No se pudo enviar el correo de confirmación:', error);
        }
      }
      if (registration.attending) await this.applyRegistrationsToTdp('behalf');
    } catch (error) {
      this.notify('behalf', this.errorMessage(error));
    }
  }

  async addGuest(): Promise<void> {
    const event = this.registrationsEvent();
    const admin = this.auth.currentUser();
    if (!event || !admin) return;
    try {
      const guest = await this.events.addGuest(event.id, this.guestName, admin.name, this.registrations());
      this.registrations.update((items) =>
        [...items, guest].sort((a, b) => a.playerName.localeCompare(b.playerName))
      );
      this.guestName = '';
      this.notify('guest', `Invitado ${guest.playerName} agregado.`);
    } catch (error) {
      this.notify('guest', this.errorMessage(error));
    }
  }

  registrationName(registration: EventRegistration): string {
    return this.report.attendeeName(registration);
  }

  downloadCsv(): void {
    const event = this.registrationsEvent();
    if (!event) return;
    const blob = new Blob([this.report.toCsv(event, this.registrations())], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `inscripciones-${event.id}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async copyWhatsapp(): Promise<void> {
    const event = this.registrationsEvent();
    if (!event) return;
    const text = this.report.toWhatsapp(event, this.registrations());
    this.whatsappText.set(text);
    try {
      await navigator.clipboard.writeText(text);
      this.notify('registrations', 'Resumen copiado al portapapeles.');
    } catch {
      this.notify('registrations', 'No se pudo copiar automáticamente; copia el texto manualmente.');
    }
  }

  private resetBehalfForm(): void {
    this.behalfPlayerId = '';
    this.behalfAttending = true;
    this.behalfAnswers = this.report.emptyAnswers(this.registrationsEvent()?.options ?? []);
  }

  private isPast(event: FfchEvent): boolean {
    return new Date(event.date).getTime() < Date.now();
  }

  async deleteRegistration(registration: EventRegistration): Promise<void> {
    const id = this.registrationsEventId();
    if (!id) return;
    const prompt = registration.guest
      ? `¿Quitar al invitado ${registration.playerName} de la lista?`
      : `¿Eliminar la inscripción de ${registration.playerName}? Podrá volver a inscribirse.`;
    if (!confirm(prompt)) return;
    try {
      await this.events.deleteRegistration(id, registration.userId);
      this.registrations.update((items) => items.filter((item) => item.userId !== registration.userId));
    } catch (error) {
      this.notify('table', this.errorMessage(error));
    }
  }

  async applyRegistrationsToTdp(zone: MessageZone = 'registrations'): Promise<void> {
    try {
      const applied = await this.events.applyRegistrationsToTdp();
      const id = this.registrationsEventId();
      if (id) await this.showRegistrations(id);
      this.notify(
        zone,
        applied ? `${applied} asistencia(s) aplicadas al TDP y guardadas en Firestore.` : 'No hay asistencias pendientes.'
      );
    } catch (error) {
      this.notify(zone, this.errorMessage(error));
    }
  }

  registrationAnswer(registration: EventRegistration, option: EventOption): string {
    return this.report.answerText(registration, option);
  }

  async pullFromFirestore(): Promise<void> {
    try {
      const remote = await this.remoteSync.pull();
      if (!remote) {
        this.notify('sync', 'Todavía no hay datos guardados en Firestore.');
        return;
      }
      await this.store.importAll(remote.data);
      await this.remoteSync.setBaseVersion(remote.version);
      this.lastVersion.set(remote.version);
      this.notify('sync', 'Datos sincronizados desde Firestore.');
    } catch (error) {
      this.notify('sync', this.errorMessage(error));
    }
  }

  async pushToFirestore(): Promise<void> {
    try {
      // Devices that never synced fall back to the current remote version (first push after this fix).
      const expectedVersion = (await this.remoteSync.getBaseVersion()) ?? (await this.remoteSync.pull())?.version ?? 0;
      const data = await this.store.exportAll();
      const newVersion = await this.remoteSync.push(data, expectedVersion);
      this.lastVersion.set(newVersion);
      this.notify('sync', 'Datos guardados en Firestore.');
    } catch (error) {
      this.notify('sync', this.errorMessage(error));
    }
  }

  async exportJson(): Promise<void> {
    try {
      const [data, seasonArchives] = await Promise.all([this.store.exportAll(), this.seasonArchives.listArchives()]);
      const blob = new Blob([JSON.stringify({ ...data, seasonArchives }, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'ffch-puntuacion.json';
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      this.notify('backup', 'No se pudo descargar el respaldo completo. Comprueba la conexión e inténtalo de nuevo.');
    }
  }

  async importJsonFile(event: Event): Promise<void> {
    const file = (event.target as HTMLInputElement).files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const data = JSON.parse(text) as FfchData & { seasonArchives?: SeasonArchive[] };
      if (data.seasonArchives) await this.seasonArchives.restoreArchives(data.seasonArchives);
      await this.store.importAll(data);
      this.notify('backup', 'Datos importados desde archivo JSON.');
    } catch (error) {
      this.notify('backup', this.errorMessage(error));
    }
  }

  async importCsv(puntosInput: HTMLInputElement, tdpInput: HTMLInputElement): Promise<void> {
    const puntosFile = puntosInput.files?.[0];
    const tdpFile = tdpInput.files?.[0];
    if (!puntosFile || !tdpFile) {
      this.notify('csv', 'Selecciona ambos archivos CSV (Puntos y TDP).');
      return;
    }
    const [puntosText, tdpText] = await Promise.all([puntosFile.text(), tdpFile.text()]);
    const { data, warnings } = this.csvImport.import(puntosText, tdpText);
    this.csvWarnings.set(warnings);
    await this.store.importAll(data);
    this.notify('csv', `Importación CSV completa: ${data.players.length} jugadores, ${data.weeklyRecords.length} registros semanales.`);
  }

  private notify(zone: MessageZone, text: string): void {
    this.messages.update((current) => ({ ...current, [zone]: text }));
  }

  private errorMessage(error: unknown): string {
    return error instanceof Error ? error.message : 'Error desconocido.';
  }
}
