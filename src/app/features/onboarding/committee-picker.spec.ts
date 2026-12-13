import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';

import { CommitteeRole, ImportRow, ResidentImport } from '../../core/models';
import { CommitteePicker } from './committee-picker';

function row(id: number, name: string, flat: string, over: Partial<ImportRow> = {}): ImportRow {
  return {
    id,
    row: id + 1,
    wingText: null,
    flatText: flat,
    name,
    phoneText: '98111000' + String(id).padStart(2, '0'),
    typeText: 'Owner',
    emailText: null,
    email: null,
    flatId: id,
    flatLabel: flat,
    phone: '98111000' + String(id).padStart(2, '0'),
    residentType: 'OWNER',
    error: null,
    invitationId: null,
    newFlat: null,
    committeeRole: null,
    ...over,
  };
}

function sheet(rows: ImportRow[]): ResidentImport {
  return {
    id: 1,
    fileName: 'residents.csv',
    status: 'OPEN',
    uploadedAt: '2026-12-08T10:00:00Z',
    uploadedByName: 'Sec',
    sentAt: null,
    total: rows.length,
    ready: rows.filter((r) => !r.error).length,
    withErrors: rows.filter((r) => r.error).length,
    sent: 0,
    rows,
    newFlats: [],
    newFlatCount: 0,
  };
}

describe('CommitteePicker', () => {
  let fixture: ComponentFixture<CommitteePicker>;
  let http: HttpTestingController;
  const el = () => fixture.nativeElement as HTMLElement;
  const button = (text: string) =>
    [...el().querySelectorAll<HTMLButtonElement>('button')].find((b) =>
      b.textContent?.includes(text),
    )!;

  async function search(text: string): Promise<void> {
    const input = el().querySelector<HTMLInputElement>('input')!;
    input.value = text;
    input.dispatchEvent(new Event('input'));
    await fixture.whenStable();
  }

  beforeEach(async () => {
    TestBed.configureTestingModule({
      imports: [CommitteePicker],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(CommitteePicker);
    fixture.componentRef.setInput('societyId', 7);
    await fixture.whenStable();
  });

  it('says to upload a sheet first when none is staged', async () => {
    http.expectOne('/api/societies/7/resident-imports/current').flush(null);
    await fixture.whenStable();
    expect(el().textContent).toContain('Upload your residents sheet in the previous step');
  });

  it('finds ready residents and picks the chairman', async () => {
    const rows = [
      row(1, 'Meera Shah', 'A-101'),
      row(2, 'Raj Mehta', 'A-102'),
      row(3, 'Meena Bad', 'A-103', { error: 'Name is missing' }),
    ];
    const loaded: (ResidentImport | null)[] = [];
    fixture.componentInstance.loaded.subscribe((s) => loaded.push(s));
    http.expectOne('/api/societies/7/resident-imports/current').flush(sheet(rows));
    await fixture.whenStable();
    expect(loaded.length).toBe(1);
    expect(el().textContent).toContain('No one picked yet');

    // Rows with a problem aren't offered.
    await search('mee');
    expect(el().querySelectorAll('.matches li').length).toBe(1);
    expect(el().textContent).toContain('Meera Shah · A-101');

    const changed: ResidentImport[] = [];
    fixture.componentInstance.changed.subscribe((s) => changed.push(s));
    button('Chairman').click();
    const req = http.expectOne('/api/societies/7/resident-imports/current/rows/1/committee-role');
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({ role: 'CHAIRMAN' as CommitteeRole });
    req.flush(sheet([{ ...rows[0], committeeRole: 'CHAIRMAN' }, rows[1], rows[2]]));
    await fixture.whenStable();

    expect(changed.length).toBe(1);
    expect(el().querySelector('.picked')?.textContent).toContain('Chairman');
    expect(el().querySelector('.picked')?.textContent).toContain('Meera Shah');
    // The search is cleared, and another chairman would replace this one.
    await search('raj');
    expect(button('Make chairman instead')).toBeTruthy();

    button('Remove').click();
    const remove = http.expectOne('/api/societies/7/resident-imports/current/rows/1/committee-role');
    expect(remove.request.body).toEqual({ role: null });
  });
});
