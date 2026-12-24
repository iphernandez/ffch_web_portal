import { signal } from '@angular/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Player } from '../../core/models/player.model';
import { DEFAULT_TDP_WEIGHTS } from '../../core/models/tdp.model';
import { ScoringService } from '../../core/services/scoring.service';
import { TeamBalancerService } from '../../core/services/team-balancer.service';
import { DashboardComponent } from './dashboard.component';

describe('DashboardComponent yearly standings', () => {
  afterEach(() => vi.useRealTimers());

  it.each([new Date(2026, 11, 24), new Date(2027, 0, 1)])('keeps the active year on %s and preserves historical TDP and ratings', async (date) => {
    vi.useFakeTimers();
    vi.setSystemTime(date);
    const players: Player[] = [
      { id: 'host', galactico: 'Host', bullying: '', wanombre: '', wanumber: '', posicion: 1, activo: true, sedeTemporadaAnterior: true, socioFundador: false, rating: 8 },
      { id: 'other', galactico: 'Other', bullying: '', wanombre: '', wanumber: '', posicion: 2, activo: true, sedeTemporadaAnterior: false, socioFundador: false }
    ];
    const records = [
      { id: 'old', playerId: 'other', fecha: '2026-12-24', rsvp: true, jugo: true, sede: true, pago: true, tarde: true },
      { id: 'early', playerId: 'other', fecha: '2026-12-31', seasonYear: 2027, rsvp: true, jugo: true, sede: true, pago: true, tarde: false },
      { id: 'new', playerId: 'other', fecha: '2027-01-07', rsvp: true, jugo: true, sede: true, pago: true, tarde: true }
    ];
    const history = [{ id: 'host-anualidad-2025', playerId: 'host', category: 'anualidad', year: 2025, participated: true }];
    const component: DashboardComponent = Object.assign(Object.create(DashboardComponent.prototype), {
      store: {
        players: { toArray: async () => players },
        weeklyRecords: { toArray: async () => records },
        tdpHistory: { toArray: async () => history },
        getSeasonConfig: async () => ({ weights: DEFAULT_TDP_WEIGHTS, ptsTemporadaAnteriorIncludedInSum: true, activeYear: 2027 })
      },
      scoring: new ScoringService(),
      balancer: new TeamBalancerService(),
      remoteSync: { pull: async () => null, getBaseVersion: async () => null },
      syncWarning: signal(''),
      activeYear: signal(2026),
      loading: signal(true),
      rows: signal([])
    });

    await component.load();

    const [host, other] = component.rows();
    expect(host.summary.tdp).toBeCloseTo(0.02);
    expect(host.summary.puntos).toBeCloseTo(7 * 1.02);
    expect(host.rating).toBe(8);
    expect(other.summary.puntos).toBe(10);
    expect(other.summary.weeklyScores[1].tarjetaAmarilla).toBe(true);
    expect(other.rating).toBe(10);
  });

  it('uses the remotely advanced year and its data when the local cache is stale', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 24));
    const player: Player = { id: 'one', galactico: 'Uno', bullying: '', wanombre: '', wanumber: '', posicion: 1, activo: true, sedeTemporadaAnterior: false, socioFundador: false, rating: 6 };
    const config = { id: 'default', weights: DEFAULT_TDP_WEIGHTS, ptsTemporadaAnteriorIncludedInSum: true };
    const shared = {
      players: [player],
      weeklyRecords: [{ id: 'new', playerId: 'one', fecha: '2027-01-07', rsvp: true, jugo: true, sede: true, pago: true, tarde: false }],
      tdpHistory: [],
      seasonConfig: { ...config, activeYear: 2027 },
      updatedAt: ''
    };
    const component: DashboardComponent = Object.assign(Object.create(DashboardComponent.prototype), {
      store: {
        players: { toArray: async () => [player] },
        weeklyRecords: { toArray: async () => [] },
        tdpHistory: { toArray: async () => [] },
        getSeasonConfig: async () => config
      },
      scoring: new ScoringService(),
      balancer: new TeamBalancerService(),
      remoteSync: { pull: async () => ({ data: shared, version: 5 }), getBaseVersion: async () => 4 },
      syncWarning: signal(''),
      activeYear: signal(2026),
      loading: signal(true),
      rows: signal([])
    });

    await component.load();

    expect(component.rows()[0].summary.puntos).toBe(5);
    expect(component.rows()[0].rating).toBe(6);
  });
});
