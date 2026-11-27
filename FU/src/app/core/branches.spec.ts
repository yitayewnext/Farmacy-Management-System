import { TestBed } from '@angular/core/testing';
import { AuditStore } from './audit';
import { BranchDraft, BranchesStore } from './branches';
import { InventoryStore, isoDaysFromNow } from './inventory';

const baseDraft = (overrides: Partial<BranchDraft> = {}): BranchDraft => ({
  name: 'Jijiga branch',
  code: 'BR-05',
  city: 'Jijiga',
  manager: 'Fatuma A.',
  phone: '+251 915 220 110',
  address: 'Kebele 04, main road',
  hours: '08:00 – 20:00',
  licenceNo: 'EFDA-PH-2555',
  licenceExpiry: '2027-06-30',
  state: 'active',
  ...overrides
});

describe('branch CRUD', () => {
  let store: BranchesStore;
  let audit: AuditStore;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({});
    store = TestBed.inject(BranchesStore);
    audit = TestBed.inject(AuditStore);
  });

  afterEach(() => {
    localStorage.clear();
    TestBed.resetTestingModule();
  });

  describe('addBranch', () => {
    it('rejects an incomplete draft', () => {
      const result = store.addBranch(baseDraft({ city: '   ', licenceNo: '' }));

      expect(result.ok).toBe(false);
      expect(result.message).toContain('Complete the branch');
      expect(store.branches()).toHaveLength(5);
    });

    it('rejects a duplicate code after trimming and upper-casing it', () => {
      const result = store.addBranch(baseDraft({ code: ' br-01 ' }));

      expect(result.ok).toBe(false);
      expect(result.message).toBe('Code BR-01 is already used by Bole branch.');
      expect(store.branches()).toHaveLength(5);
    });

    it('adds a branch with an initialised stock sheet and a facility audit entry', () => {
      const result = store.addBranch(
        baseDraft({ code: ' br-05 ', name: '  Jijiga branch ', state: 'opening-soon' })
      );

      expect(result.ok).toBe(true);
      expect(result.branchId).toBe('br-05');
      expect(result.message).toContain('opening soon');

      const branch = store.branchById('br-05');
      expect(branch).toBeDefined();
      expect(branch?.kind).toBe('branch');
      expect(branch?.code).toBe('BR-05');
      expect(branch?.name).toBe('Jijiga branch');
      expect(branch?.state).toBe('opening-soon');
      expect(store.branchStock()['br-05']).toEqual([]);
      expect(store.branchList()).toHaveLength(5);
      expect(store.openingSoonCount()).toBe(2);

      const entry = audit.entries().find((item) => item.action === 'Branch added');
      expect(entry).toBeDefined();
      expect(entry?.category).toBe('facility');
      expect(entry?.severity).toBe('info');
      expect(entry?.reference).toBe('BR-05');
      expect(entry?.entity).toBe('Jijiga branch');
    });

    it('numbers each new branch sequentially', () => {
      expect(store.addBranch(baseDraft()).branchId).toBe('br-05');
      expect(store.addBranch(baseDraft({ code: 'BR-06', name: 'Dire Dawa branch' })).branchId).toBe(
        'br-06'
      );
    });
  });

  describe('updateBranch', () => {
    it('rejects an unknown location and an incomplete draft', () => {
      expect(store.updateBranch('br-99', baseDraft()).ok).toBe(false);
      expect(store.updateBranch('br-01', baseDraft({ phone: '' })).ok).toBe(false);
    });

    it('rejects taking another location\'s code', () => {
      const result = store.updateBranch('br-02', {
        name: 'Piassa branch',
        code: 'BR-01',
        city: 'Addis Ababa',
        manager: 'Selam G.',
        phone: '+251 912 336 908',
        address: 'Piassa, Churchill Road',
        hours: '07:30 – 21:00',
        licenceNo: 'EFDA-PH-2191',
        licenceExpiry: store.branchById('br-02')!.licenceExpiry,
        state: 'active'
      });

      expect(result.ok).toBe(false);
      expect(result.message).toBe('Code BR-01 is already used by Bole branch.');
    });

    it('saves edited hours and licence details with a warning-level audit entry', () => {
      const bole = store.branchById('br-01')!;
      const result = store.updateBranch('br-01', {
        name: bole.name,
        code: bole.code,
        city: bole.city,
        manager: bole.manager,
        phone: bole.phone,
        address: bole.address,
        hours: '07:00 – 22:00',
        licenceNo: 'EFDA-PH-9999',
        licenceExpiry: '2028-01-31',
        state: bole.state
      });

      expect(result.ok).toBe(true);
      expect(result.message).toContain('opening hours');
      expect(result.message).toContain('licence number');

      const updated = store.branchById('br-01')!;
      expect(updated.hours).toBe('07:00 – 22:00');
      expect(updated.licenceNo).toBe('EFDA-PH-9999');
      expect(updated.licenceExpiry).toBe('2028-01-31');
      expect(updated.state).toBe('active');

      const entry = audit.entries().find((item) => item.action === 'Branch updated');
      expect(entry?.category).toBe('facility');
      expect(entry?.severity).toBe('warning');
      expect(entry?.detail).toContain('licence number');
    });

    it('keeps a contact-only edit at info severity and reports no-op saves', () => {
      const bole = store.branchById('br-01')!;
      const draft = {
        name: bole.name,
        code: bole.code,
        city: bole.city,
        manager: bole.manager,
        phone: '+251 911 000 111',
        address: bole.address,
        hours: bole.hours,
        licenceNo: bole.licenceNo,
        licenceExpiry: bole.licenceExpiry,
        state: bole.state
      };

      expect(store.updateBranch('br-01', draft).message).toContain('phone');
      expect(
        audit.entries().find((item) => item.action === 'Branch updated')?.severity
      ).toBe('info');

      const noop = store.updateBranch('br-01', draft);
      expect(noop.ok).toBe(true);
      expect(noop.message).toBe('No changes to save for Bole branch.');
    });
  });

  describe('setBranchState', () => {
    it('pauses a branch with a reason and resumes it again', () => {
      const paused = store.setBranchState('br-01', 'paused', 'Staffing gap');

      expect(paused.ok).toBe(true);
      expect(paused.message).toBe('Bole branch paused — Staffing gap.');
      expect(store.branchById('br-01')?.state).toBe('paused');
      expect(store.activeBranchCount()).toBe(2);

      const pauseEntry = audit.entries().find((item) => item.action === 'Branch paused');
      expect(pauseEntry?.severity).toBe('warning');
      expect(pauseEntry?.category).toBe('facility');
      expect(pauseEntry?.detail).toContain('Staffing gap');

      const resumed = store.setBranchState('br-01', 'active');
      expect(resumed.ok).toBe(true);
      expect(resumed.message).toBe('Bole branch is now active.');
      expect(store.branchById('br-01')?.state).toBe('active');
      expect(
        audit.entries().find((item) => item.action === 'Branch resumed')?.severity
      ).toBe('info');
    });

    it('opens a branch that was opening soon', () => {
      const result = store.setBranchState('br-04', 'active');

      expect(result.ok).toBe(true);
      expect(result.message).toBe('Hawassa branch is now active.');
      expect(store.branchById('br-04')?.state).toBe('active');
      expect(store.openingSoonCount()).toBe(0);
      expect(
        audit.entries().find((item) => item.action === 'Branch opened')?.category
      ).toBe('facility');
    });

    it('refuses the warehouse, same-state changes and unknown locations', () => {
      expect(store.setBranchState('br-wh', 'paused').message).toContain('central warehouse');
      expect(store.setBranchState('br-01', 'active').message).toBe('Bole branch is already active.');
      expect(store.setBranchState('br-99', 'paused').ok).toBe(false);
      expect(store.branchById('br-wh')?.state).toBe('active');
    });
  });

  describe('transfer batch identity', () => {
    it('seeds branch stock with batches that reconcile to the on-hand quantity', () => {
      for (const lines of Object.values(store.branchStock())) {
        for (const line of lines) {
          const batchQty = line.batches.reduce((total, batch) => total + batch.qty, 0);
          expect(batchQty).toBe(line.onHand);
          expect(line.batches.every((batch) => batch.qty > 0 && !!batch.batchNo)).toBe(true);
        }
      }

      const panadol = store.branchStock()['br-01'].find((line) => line.medicineId === 'med-03');
      expect(panadol?.batches.map((batch) => batch.batchNo)).toEqual(['PCM-2504', 'PCM-2506']);
    });

    it('excludes expired branch batches from availability but keeps them on hand', () => {
      store.branchStock.update((stock) => ({
        ...stock,
        'br-01': stock['br-01'].map((line) =>
          line.medicineId === 'med-03'
            ? {
                ...line,
                onHand: 80,
                batches: [
                  { batchNo: 'PCM-2504', expiry: isoDaysFromNow(-2), qty: 30 },
                  { batchNo: 'PCM-2506', expiry: isoDaysFromNow(100), qty: 50 }
                ]
              }
            : line
        )
      }));

      expect(store.stockAt('br-01', 'med-03')).toBe(80);
      expect(store.availableAt('br-01', 'med-03')).toBe(50);
    });

    it('dispatches warehouse stock in FEFO order and receives the same batches', () => {
      const inventory = TestBed.inject(InventoryStore);
      const amx2409 = inventory
        .batches()
        .find((batch) => batch.medicineId === 'med-01' && batch.batchNo === 'AMX-2409')!;

      expect(store.dispatchTransfer('TR-2026-0412').ok).toBe(true);

      const dispatched = store.transfers().find((item) => item.id === 'TR-2026-0412')!;
      const line = dispatched.lines.find((item) => item.medicineId === 'med-01')!;
      expect(line.batches?.map((batch) => batch.batchNo)).toEqual(['AMX-2409', 'AMX-2502']);
      expect(line.batches?.map((batch) => batch.qty)).toEqual([60, 60]);
      expect(line.batches?.[0].expiry).toBe(amx2409.expiry);
      expect(
        inventory.batches().find((batch) => batch.id === amx2409.id)?.qty
      ).toBe(0);

      expect(store.receiveTransfer('TR-2026-0412').ok).toBe(true);

      const target = store.branchStock()['br-02'].find((item) => item.medicineId === 'med-01')!;
      expect(
        target.batches.some(
          (batch) => batch.batchNo === 'AMX-2409' && batch.expiry === amx2409.expiry
        )
      ).toBe(true);
      expect(target.batches.reduce((total, batch) => total + batch.qty, 0)).toBe(target.onHand);
      expect(target.batches.some((batch) => batch.batchNo.startsWith('RTN-'))).toBe(false);
    });

    it('carries branch batch identity through a branch-to-branch transfer', () => {
      expect(store.dispatchTransfer('TR-2026-0410').ok).toBe(true);

      const transfer = store.transfers().find((item) => item.id === 'TR-2026-0410')!;
      const allocated = transfer.lines[0].batches ?? [];
      expect(allocated.length).toBeGreaterThan(0);
      expect(allocated.reduce((total, batch) => total + batch.qty, 0)).toBe(12);

      expect(store.receiveTransfer('TR-2026-0410').ok).toBe(true);

      const target = store.branchStock()['br-02'].find((item) => item.medicineId === 'med-10')!;
      expect(target.onHand).toBe(12);
      for (const allocation of allocated) {
        expect(
          target.batches.some(
            (batch) =>
              batch.batchNo === allocation.batchNo && batch.expiry === allocation.expiry
          )
        ).toBe(true);
      }
    });

    it('returns branch stock to the warehouse under the original batch, not a RTN- batch', () => {
      const inventory = TestBed.inject(InventoryStore);
      const requested = store.createTransfer({
        fromId: 'br-01',
        toId: 'br-wh',
        carrier: 'Own van',
        note: 'Recall to head office.',
        lines: [{ medicineId: 'med-03', qty: 40 }]
      });
      expect(requested.ok).toBe(true);

      const id = store.transfers()[0].id;
      expect(store.approveTransfer(id).ok).toBe(true);
      expect(store.dispatchTransfer(id).ok).toBe(true);

      const allocation = store.transfers().find((item) => item.id === id)!.lines[0].batches![0];
      const before =
        inventory
          .batches()
          .find(
            (batch) =>
              batch.medicineId === 'med-03' &&
              batch.batchNo === allocation.batchNo &&
              batch.expiry === allocation.expiry
          )?.qty ?? 0;

      expect(store.receiveTransfer(id).ok).toBe(true);

      const after =
        inventory
          .batches()
          .find(
            (batch) =>
              batch.medicineId === 'med-03' &&
              batch.batchNo === allocation.batchNo &&
              batch.expiry === allocation.expiry
          )?.qty ?? 0;
      expect(after).toBe(before + allocation.qty);
      expect(inventory.batches().some((batch) => batch.batchNo.startsWith('RTN-'))).toBe(false);
    });

    it('reconstructs source batches for transfers seeded without allocations', () => {
      const pending = store.transfers().find((item) => item.id === 'TR-2026-0413')!;
      const pendingLine = pending.lines.find((item) => item.medicineId === 'med-03')!;
      expect(store.batchAllocations(pending, pendingLine)[0]?.batchNo).toBe('PCM-2504');

      expect(store.receiveTransfer('TR-2026-0413').ok).toBe(true);

      const transfer = store.transfers().find((item) => item.id === 'TR-2026-0413')!;
      const line = transfer.lines.find((item) => item.medicineId === 'med-03')!;
      expect(line.batches?.[0]?.batchNo).toBe('PCM-2504');
      expect(line.batches?.every((batch) => !batch.batchNo.startsWith('RTN-'))).toBe(true);

      const bole = store.branchStock()['br-01'].find((item) => item.medicineId === 'med-03')!;
      expect(bole.onHand).toBe(320 + 240);
      expect(bole.batches.reduce((total, batch) => total + batch.qty, 0)).toBe(bole.onHand);
    });
  });
});
