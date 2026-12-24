import { signal } from '@angular/core';
import { describe, expect, it, vi } from 'vitest';
import { FfchData } from '../../core/models/ffch-data.model';
import { Player } from '../../core/models/player.model';
import { DEFAULT_TDP_WEIGHTS } from '../../core/models/tdp.model';
import { RosterComponent } from './roster.component';

describe('RosterComponent player updates', () => {
  it('keeps the shared host flag and rating when the local player is stale', async () => {
    const player: Player = { id: 'one', galactico: 'Uno', bullying: 'Nuevo', wanombre: '', wanumber: '', posicion: 1, activo: true, sedeTemporadaAnterior: true, socioFundador: false, rating: 4 };
    const remote: FfchData = {
      players: [{ ...player, sedeTemporadaAnterior: false, rating: 8 }],
      weeklyRecords: [],
      tdpHistory: [],
      seasonConfig: { id: 'default', weights: DEFAULT_TDP_WEIGHTS, ptsTemporadaAnteriorIncludedInSum: true, activeYear: 2027 },
      updatedAt: ''
    };
    const component: RosterComponent = Object.assign(Object.create(RosterComponent.prototype), {
      auth: { currentUser: () => ({ isAdmin: true }) },
      store: { players: { put: vi.fn().mockResolvedValue(undefined) } },
      remoteSync: { update: async (change: (data: FfchData) => FfchData) => { Object.assign(remote, change(remote)); return 1; } },
      syncMessage: signal('')
    });

    await component.updatePlayer(player);

    expect(remote.players[0]).toMatchObject({ bullying: 'Nuevo', sedeTemporadaAnterior: false, rating: 8 });
  });
});
