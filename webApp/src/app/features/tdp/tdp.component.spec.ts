import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';
import { FfchData } from '../../core/models/ffch-data.model';
import { Player } from '../../core/models/player.model';
import { DEFAULT_TDP_WEIGHTS } from '../../core/models/tdp.model';
import { AuthService } from '../../core/services/auth.service';
import { DataStoreService } from '../../core/services/data-store.service';
import { EventService } from '../../core/services/event.service';
import { RemoteSyncService } from '../../core/services/remote-sync.service';
import { SeasonArchiveService } from '../../core/services/season-archive.service';
import { TdpComponent } from './tdp.component';

describe('TdpComponent previous-season host', () => {
  it('updates only the host flag in shared player data', async () => {
    const player: Player = { id: 'p1', galactico: 'Player', bullying: '', wanombre: '', wanumber: '', posicion: 1, activo: true, sedeTemporadaAnterior: false, socioFundador: false, rating: 4 };
    const remote: FfchData = {
      players: [{ ...player, rating: 9, bullying: 'Remote' }],
      weeklyRecords: [],
      tdpHistory: [],
      seasonConfig: { id: 'current', weights: DEFAULT_TDP_WEIGHTS, ptsTemporadaAnteriorIncludedInSum: true },
      updatedAt: ''
    };
    const put = vi.fn().mockResolvedValue(undefined);
    const update = vi.fn(async (change: (data: FfchData) => FfchData) => {
      Object.assign(remote, change(remote));
      return 1;
    });
    const component: TdpComponent = Object.assign(Object.create(TdpComponent.prototype), {
      auth: { currentUser: () => ({ isAdmin: true }) },
      store: { players: { put } },
      remoteSync: { update },
      players: signal([player]),
      syncMessage: signal('')
    });

    await component.savePreviousSeasonHost(player, true);

    expect(put).toHaveBeenCalledWith({ ...player, sedeTemporadaAnterior: true });
    expect(component.players()[0].sedeTemporadaAnterior).toBe(true);
    expect(remote.players[0]).toMatchObject({ sedeTemporadaAnterior: true, rating: 9, bullying: 'Remote' });
  });

  it('does not save changes for non-admin users', async () => {
    const put = vi.fn();
    const component: TdpComponent = Object.assign(Object.create(TdpComponent.prototype), {
      auth: { currentUser: () => ({ isAdmin: false }) },
      store: { players: { put } }
    });

    await component.savePreviousSeasonHost({ id: 'p1' } as Player, true);

    expect(put).not.toHaveBeenCalled();
  });

  it('preserves the shared active year when a stale device changes a weight', async () => {
    const config = { id: 'default', weights: { ...DEFAULT_TDP_WEIGHTS }, ptsTemporadaAnteriorIncludedInSum: true };
    const remote: FfchData = {
      players: [], weeklyRecords: [], tdpHistory: [],
      seasonConfig: { ...config, activeYear: 2027, activeYearStartedAt: '2026-12-24' },
      updatedAt: ''
    };
    const component: TdpComponent = Object.assign(Object.create(TdpComponent.prototype), {
      auth: { currentUser: () => ({ isAdmin: true }) },
      store: { saveSeasonConfig: vi.fn().mockResolvedValue(undefined) },
      remoteSync: { update: async (change: (data: FfchData) => FfchData) => { Object.assign(remote, change(remote)); return 1; } },
      seasonConfig: signal(config),
      players: signal([]),
      tdpValues: signal({}),
      syncMessage: signal('')
    });

    await component.saveWeight('gala', 3);

    expect(remote.seasonConfig).toMatchObject({ activeYear: 2027, activeYearStartedAt: '2026-12-24', weights: { gala: 0.03 } });
  });
});

describe('TdpComponent year close control', () => {
  it.each([true, false])('shows the action only when administrator is %s', async (isAdmin) => {
    await TestBed.configureTestingModule({
      imports: [TdpComponent],
      providers: [
        { provide: AuthService, useValue: { currentUser: () => ({ isAdmin }) } },
        { provide: DataStoreService, useValue: {
          players: { orderBy: () => ({ toArray: async () => [] }) },
          tdpHistory: { toArray: async () => [] },
          getSeasonConfig: async () => ({ id: 'default', weights: DEFAULT_TDP_WEIGHTS, ptsTemporadaAnteriorIncludedInSum: true })
        } },
        { provide: EventService, useValue: { applyRegistrationsToTdp: async () => 0, pendingTdpEntries: async () => [] } },
        { provide: RemoteSyncService, useValue: { pull: async () => null, getBaseVersion: async () => null } },
        { provide: SeasonArchiveService, useValue: { listArchives: async () => [] } }
      ]
    }).compileComponents();
    const fixture = TestBed.createComponent(TdpComponent);
    await fixture.whenStable();
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent.includes('Comenzar nuevo año')).toBe(isAdmin);
  });
});
