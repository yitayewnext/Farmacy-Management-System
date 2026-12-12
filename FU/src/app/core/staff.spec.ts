import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { StaffStore } from './staff';
import type { ShiftDto, StaffDto } from './api/generated.models';
import { signInAs } from './testing/sign-in';

describe('StaffStore', () => {
  let http: HttpTestingController;
  let store: StaffStore;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
    store = TestBed.inject(StaffStore);
    signInAs();
  });

  afterEach(() => {
    http.verify();
    sessionStorage.clear();
  });

  it('creates a staff account with API role and branch identifiers', async () => {
    const staff: StaffDto = {
      id: 'staff-1', code: 'STF-0001', name: 'New Pharmacist', email: 'staff@example.test',
      phone: '1234', roleName: 'Dispensing Pharmacist / Cashier', roleCode: 'DispensingPharmacist',
      branchId: 'branch-1', branchName: 'Central', status: 'Active', licenseNumber: '',
      licenseExpiresAt: null, licenseVerifiedAt: null, pinSetAt: null, lastActiveAt: null,
      startedAt: '2026-12-05', note: '', twoFactorEnabled: false, permissions: ['drawer.manage']
    };
    const pending = store.addStaff({
      name: staff.name, email: staff.email, phone: staff.phone, role: 'Dispensing Pharmacist / Cashier',
      branchId: 'branch-1', licenseNumber: '', licenseExpiresAt: '', note: ''
    });
    const request = http.expectOne('/api/v1/staff');
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toMatchObject({
      roleCode: 'DispensingPharmacist', branchId: 'branch-1', licenseExpiresAt: null
    });
    expect(store.staff()).toHaveLength(0);
    request.flush({ success: true, data: { staff, temporaryPassword: 'test-password', invitationSent: null } });
    expect(await pending).toMatchObject({ temporaryPassword: 'test-password' });
    expect(store.activeStaff()[0]).toMatchObject({ code: staff.code, branch: 'Central' });

    const invite = store.invite(staff.id);
    http.expectOne(`/api/v1/staff/${staff.id}/invitation`).flush({
      success: true,
      data: { staff: { ...staff, status: 'Invited' }, temporaryPassword: null, invitationSent: false }
    });
    expect(await invite).toMatchObject({ temporaryPassword: null, invitationSent: false });
    expect(store.invitedStaff()).toHaveLength(1);
  });

  it('sends decimal counted cash and maps the server variance', async () => {
    const closed: ShiftDto = {
      id: 'shift-1', number: 'SHF-1', staffId: 'staff-1', staffName: 'Cashier',
      branchId: 'branch-1', branchName: 'Central', openedAt: '2026-12-05T08:00:00Z',
      closedAt: '2026-12-05T17:00:00Z', openingFloat: 30, cashSales: 100, cardSales: 0,
      mobileSales: 0, payouts: 0, countedCash: 109.5, expected: 130,
      variance: -20.5, status: 'Closed', note: 'Recounted'
    };
    const pending = store.reconcileShift('shift-1', 109.5, ' Recounted ');
    const request = http.expectOne('/api/v1/shifts/shift-1/close');
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({ countedCash: 109.5, note: 'Recounted' });
    request.flush({ success: true, data: closed });
    const shift = await pending;
    expect(shift).toMatchObject({ status: 'Variance', variance: -20.5, staffName: 'Cashier' });
    expect(store.openShifts()).toHaveLength(0);
  });
});
