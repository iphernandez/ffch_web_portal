import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { describe, expect, it, vi } from 'vitest';
import { FfchData } from '../../core/models/ffch-data.model';
import { WeeklyRecord } from '../../core/models/weekly-record.model';
import { DEFAULT_TDP_WEIGHTS } from '../../core/models/tdp.model';
import { AuthService } from '../../core/services/auth.service';
import { DataStoreService } from '../../core/services/data-store.service';
import { RemoteSyncService } from '../../core/services/remote-sync.service';
import { WeeklyCaptureComponent } from './weekly-capture.component';

describe('WeeklyCaptureComponent date selector', () => {
  it('shows an unsaved selected date before saved dates', async () => {
    await TestBed.configureTestingModule({
      imports: [WeeklyCaptureComponent],
      providers: [
        { provide: AuthService, useValue: { currentUser: () => ({ isAdmin: true }) } },
        { provide: DataStoreService, useValue: {
          getSeasonConfig: async () => ({ id: 'default' }),
          players: { filter: () => ({ sortBy: async () => [] }) },
          weeklyRecords: {
            toArray: async () => [{ fecha: '2026-12-17' }, { fecha: '2026-12-10' }],
            where: () => ({ equals: () => ({ toArray: async () => [] }) })
          }
        } },
        { provide: RemoteSyncService, useValue: {} }
      ]
    }).compileComponents();
    const fixture = TestBed.createComponent(WeeklyCaptureComponent);
    await fixture.whenStable();
    fixture.componentInstance.selectedFecha.set('2026-12-24');
    fixture.detectChanges();

    const options = Array.from(fixture.nativeElement.querySelectorAll('select option')) as HTMLOptionElement[];
    expect(options.map((option) => option.value)).toEqual(['2026-12-24', '2026-12-17', '2026-12-10']);
    expect(options[0].textContent).toContain('(nueva)');
  });

  it.each([false, true])('uses shared season data when another record on the date exists: %s', async (hasExistingDate) => {
    const record: WeeklyRecord = { id: 'one-2026-12-31', playerId: 'one', fecha: '2026-12-31', seasonYear: 2026, rsvp: true, jugo: true, sede: true, pago: true, tarde: false };
    let remote: FfchData = {
      players: [],
      weeklyRecords: hasExistingDate ? [{ ...record, id: 'two-2026-12-31', playerId: 'two', seasonYear: undefined }] : [],
      tdpHistory: [],
      seasonConfig: { id: 'default', weights: DEFAULT_TDP_WEIGHTS, ptsTemporadaAnteriorIncludedInSum: true, activeYear: 2027, activeYearStartedAt: '2026-12-24' },
      updatedAt: ''
    };
    const put = vi.fn().mockResolvedValue(undefined);
    const component: WeeklyCaptureComponent = Object.assign(Object.create(WeeklyCaptureComponent.prototype), {
      auth: { currentUser: () => ({ isAdmin: true }) },
      store: { weeklyRecords: { put, toArray: async () => [] } },
      remoteSync: { update: async (change: (data: FfchData) => FfchData) => { remote = change(remote); return 1; } },
      fechas: signal([]),
      syncMessage: signal('')
    });

    await component.saveRow({ player: {} as never, record });

    const expectedYear = hasExistingDate ? 2026 : 2027;
    expect(remote.weeklyRecords.find((item) => item.id === record.id)?.seasonYear).toBe(expectedYear);
    expect(put).toHaveBeenLastCalledWith(expect.objectContaining({ seasonYear: expectedYear }));
  });
});
