import { Component, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DataStoreService } from '../../core/services/data-store.service';
import { AuthService } from '../../core/services/auth.service';
import { RemoteSyncService } from '../../core/services/remote-sync.service';
import { FfchData } from '../../core/models/ffch-data.model';
import { Player } from '../../core/models/player.model';

function slugify(text: string): string {
  return (
    text
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'player'
  );
}

@Component({
  selector: 'app-roster',
  imports: [FormsModule],
  templateUrl: './roster.component.html',
  styleUrl: './roster.component.scss'
})
export class RosterComponent {
  readonly players = signal<Player[]>([]);
  readonly syncMessage = signal('');

  readonly newPlayer: Partial<Player> = {
    activo: true,
    sedeTemporadaAnterior: false,
    socioFundador: false
  };
  constructor(
    private readonly store: DataStoreService,
    private readonly auth: AuthService,
    private readonly remoteSync: RemoteSyncService
  ) {
    void this.load();
  }

  get isAdmin(): boolean {
    return this.auth.currentUser()?.isAdmin ?? false;
  }

  async load(): Promise<void> {
    const players = await this.store.players.orderBy('posicion').toArray();
    this.players.set(players);
  }

  async addPlayer(): Promise<void> {
    if (!this.isAdmin) return;
    const galactico = this.newPlayer.galactico?.trim();
    if (!galactico) return;

    let id = slugify(galactico);
    const existingIds = new Set(this.players().map((p) => p.id));
    while (existingIds.has(id)) id += '-2';

    const player: Player = {
      id,
      galactico,
      bullying: this.newPlayer.bullying?.trim() ?? '',
      wanombre: this.newPlayer.wanombre?.trim() ?? '',
      wanumber: this.newPlayer.wanumber?.trim() ?? '',
      posicion: this.newPlayer.posicion ?? this.players().length + 1,
      activo: true,
      sedeTemporadaAnterior: !!this.newPlayer.sedeTemporadaAnterior,
      socioFundador: !!this.newPlayer.socioFundador
    };

    await this.store.players.add(player);
    await this.pushToFirestore((data) => ({ ...data, players: [...data.players.filter((p) => p.id !== player.id), { ...player }] }));
    this.newPlayer.galactico = '';
    this.newPlayer.bullying = '';
    this.newPlayer.wanombre = '';
    this.newPlayer.wanumber = '';
    this.newPlayer.posicion = undefined;
    this.newPlayer.sedeTemporadaAnterior = false;
    this.newPlayer.socioFundador = false;
    await this.load();
  }

  async updatePlayer(player: Player): Promise<void> {
    if (!this.isAdmin) return;
    await this.store.players.put(player);
    await this.pushPlayer(player);
  }

  /** The id stays the same so weekly records, TDP history and registrations keep pointing at the player. */
  async renamePlayer(player: Player, input: HTMLInputElement): Promise<void> {
    if (!this.isAdmin) return;
    const name = input.value.trim().replace(/\s+/g, ' ');
    const duplicate = this.players().some(
      (p) => p.id !== player.id && p.galactico.toLocaleLowerCase('es') === name.toLocaleLowerCase('es')
    );
    if (!name || duplicate) {
      input.value = player.galactico;
      if (duplicate) alert(`Ya existe un jugador llamado "${name}".`);
      return;
    }
    input.value = name;
    player.galactico = name;
    await this.store.players.put(player);
    await this.pushPlayer(player);
  }

  async removePlayer(player: Player): Promise<void> {
    if (!this.isAdmin) return;
    await this.store.players.delete(player.id);
    await this.store.weeklyRecords.where('playerId').equals(player.id).delete();
    await this.store.tdpHistory.where('playerId').equals(player.id).delete();
    await this.load();
    await this.pushToFirestore((data) => ({
      ...data,
      players: data.players.filter((p) => p.id !== player.id),
      weeklyRecords: data.weeklyRecords.filter((r) => r.playerId !== player.id),
      tdpHistory: data.tdpHistory.filter((entry) => entry.playerId !== player.id)
    }));
  }

  private pushPlayer(player: Player): Promise<void> {
    const updated = { ...player };
    return this.pushToFirestore((data) => ({
      ...data,
      // The remote rating wins: the team balancer owns it and this device's copy may be stale.
      players: data.players.some((p) => p.id === updated.id)
        ? data.players.map((p) => (p.id === updated.id ? { ...updated, rating: p.rating ?? updated.rating, sedeTemporadaAnterior: p.sedeTemporadaAnterior } : p))
        : [...data.players, updated]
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
      console.error('No se pudo guardar el roster en Firestore:', error);
      this.syncMessage.set('Guardado solo en este dispositivo: no se pudo guardar en Firestore.');
    }
  }
}
