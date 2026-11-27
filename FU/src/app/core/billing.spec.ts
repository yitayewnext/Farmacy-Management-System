import { TestBed } from '@angular/core/testing';
import { BillingStore, InvoiceDraft } from './billing';
import { DayCloseStore } from './day-close';
import { InventoryStore } from './inventory';

const draft = (overrides: Partial<InvoiceDraft> = {}): InvoiceDraft => ({
  customerId: '',
  walkInName: 'Walk-in customer',
  payerId: '',
  policyId: '',
  onAccount: false,
  lines: [],
  note: '',
  ...overrides
});

const batchQty = (inventory: InventoryStore, batchId: string): number =>
  inventory.batches().find((batch) => batch.id === batchId)?.qty ?? -1;

const batchStock = (inventory: InventoryStore): { id: string; qty: number }[] =>
  inventory.batches().map((batch) => ({ id: batch.id, qty: batch.qty }));

describe('account payment allocation', () => {
  let billing: BillingStore;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({});
    billing = TestBed.inject(BillingStore);
  });

  afterEach(() => {
    localStorage.clear();
    TestBed.resetTestingModule();
  });

  it('keeps every seeded account balance reconciled to its invoice aging', () => {
    for (const account of billing.accounts()) {
      expect(account.balance, account.code).toBe(
        account.openingBalance + billing.accountOpenInvoiceBalance(account.id)
      );
    }
  });

  it('applies an account receipt to the oldest open invoice', () => {
    const account = billing.accountById('cus-01')!;
    const beforeOpening = account.openingBalance;

    const payment = billing.recordAccountPayment('cus-01', {
      amount: 300,
      method: 'Bank transfer',
      note: ''
    });

    expect(payment).toBeTruthy();
    expect(payment!.appliedTo).toEqual([{ invoiceId: 'inv-08', amount: 300 }]);
    expect(billing.invoiceById('inv-08')!.paid).toBe(300);
    expect(billing.invoiceBalance(billing.invoiceById('inv-08')!)).toBe(442);
    expect(billing.invoiceStatus(billing.invoiceById('inv-08')!)).toBe('Part paid');

    const updated = billing.accountById('cus-01')!;
    expect(updated.balance).toBe(account.balance - 300);
    expect(updated.openingBalance).toBe(beforeOpening);
    expect(updated.balance).toBe(
      updated.openingBalance + billing.accountOpenInvoiceBalance('cus-01')
    );
  });

  it('settles covered invoices and leaves only the prior balance unapplied', () => {
    const account = billing.accountById('cus-01')!;

    const payment = billing.recordAccountPayment('cus-01', {
      amount: 5000,
      method: 'Bank transfer',
      note: ''
    })!;

    expect(payment.appliedTo).toEqual([{ invoiceId: 'inv-08', amount: 742 }]);
    expect(billing.invoiceById('inv-08')!.paid).toBe(742);
    expect(billing.invoiceBalance(billing.invoiceById('inv-08')!)).toBe(0);
    expect(billing.invoiceStatus(billing.invoiceById('inv-08')!)).toBe('Paid');
    expect(billing.paymentsFor('inv-08').map((item) => item.id)).toContain(payment.id);

    const updated = billing.accountById('cus-01')!;
    expect(updated.balance).toBe(account.balance - 5000);
    expect(updated.openingBalance).toBe(account.openingBalance - (5000 - 742));
    expect(updated.balance).toBe(
      updated.openingBalance + billing.accountOpenInvoiceBalance('cus-01')
    );
  });

  it('spreads a receipt across invoices oldest first', () => {
    const account = billing.addAccount({
      name: 'Allocation Test Clinic',
      type: 'Corporate',
      contact: '',
      phone: '+251 11 000 0000',
      creditLimit: 10000,
      termsDays: 30,
      notes: ''
    })!;

    const first = billing.addInvoice(
      draft({
        customerId: account.id,
        walkInName: '',
        onAccount: true,
        lines: [{ medicineId: 'med-03', qty: 10 }]
      })
    )!;
    const second = billing.addInvoice(
      draft({
        customerId: account.id,
        walkInName: '',
        onAccount: true,
        lines: [{ medicineId: 'med-03', qty: 20 }]
      })
    )!;

    const payment = billing.recordAccountPayment(account.id, {
      amount: 15,
      method: 'Cash',
      note: ''
    })!;

    expect(payment.appliedTo).toHaveLength(2);
    expect(payment.appliedTo[0]).toEqual({
      invoiceId: first.id,
      amount: first.patientDue
    });
    expect(payment.appliedTo[1].invoiceId).toBe(second.id);
    expect(payment.appliedTo[1].amount).toBeCloseTo(15 - first.patientDue, 2);
    expect(billing.invoiceStatus(billing.invoiceById(first.id)!)).toBe('Paid');
    expect(billing.invoiceStatus(billing.invoiceById(second.id)!)).toBe('Part paid');
    expect(billing.accountById(account.id)!.balance).toBeCloseTo(
      first.patientDue + second.patientDue - 15,
      2
    );
    expect(billing.accountById(account.id)!.openingBalance).toBe(0);
  });

  it('rejects a receipt above the account balance without touching invoices', () => {
    const beforePaid = billing.invoiceById('inv-08')!.paid;
    const beforeBalance = billing.accountById('cus-01')!.balance;

    const payment = billing.recordAccountPayment('cus-01', {
      amount: beforeBalance + 1,
      method: 'Cash',
      note: ''
    });

    expect(payment).toBeUndefined();
    expect(billing.invoiceById('inv-08')!.paid).toBe(beforePaid);
    expect(billing.accountById('cus-01')!.balance).toBe(beforeBalance);
  });
});

describe('invoice void', () => {
  let billing: BillingStore;
  let inventory: InventoryStore;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({});
    billing = TestBed.inject(BillingStore);
    inventory = TestBed.inject(InventoryStore);
  });

  afterEach(() => {
    localStorage.clear();
    TestBed.resetTestingModule();
  });

  it('restores the deducted batches and zeroes the balance', () => {
    const beforeBatch = batchQty(inventory, 'bat-01');
    const invoice = billing.addInvoice(
      draft({ lines: [{ medicineId: 'med-01', qty: 70 }] })
    )!;

    expect(batchQty(inventory, 'bat-01')).toBe(0);

    const voided = billing.voidInvoice(invoice.id, 'Duplicate invoice');

    expect(voided?.voidedAt).toBeTruthy();
    expect(voided?.voidReason).toBe('Duplicate invoice');
    expect(billing.invoiceStatus(voided!)).toBe('Void');
    expect(billing.invoiceBalance(voided!)).toBe(0);
    expect(batchQty(inventory, 'bat-01')).toBe(beforeBatch);
  });

  it('reverses the account charge and clears the draft claim', () => {
    const account = billing.accountById('cus-04')!;
    const beforeBalance = account.balance;
    const beforeBatch = batchQty(inventory, 'bat-04');

    const invoice = billing.addInvoice(
      draft({
        customerId: 'cus-04',
        walkInName: '',
        payerId: 'pay-01',
        policyId: 'pol-01',
        onAccount: true,
        lines: [{ medicineId: 'med-02', qty: 2 }]
      })
    )!;

    expect(billing.claimsForInvoice(invoice.id)).toHaveLength(1);
    expect(billing.accountById('cus-04')!.balance).toBeGreaterThan(beforeBalance);

    expect(billing.voidInvoice(invoice.id, 'Pricing error')).toBeTruthy();

    expect(billing.accountById('cus-04')!.balance).toBeCloseTo(beforeBalance);
    expect(billing.claimsForInvoice(invoice.id)).toEqual([]);
    expect(batchQty(inventory, 'bat-04')).toBe(beforeBatch);
  });

  it('refuses to void once a payment is recorded', () => {
    const invoice = billing.addInvoice(
      draft({ lines: [{ medicineId: 'med-01', qty: 1 }] })
    )!;
    billing.recordInvoicePayment(invoice.id, { amount: 1, method: 'Cash', note: '' });

    expect(billing.voidBlockReason(billing.invoiceById(invoice.id)!)).toContain('Payments');
    expect(billing.voidInvoice(invoice.id)).toBeUndefined();
    expect(billing.invoiceById(invoice.id)!.voidedAt).toBeNull();
  });

  it('voids a seeded invoice using its reconstructed allocation', () => {
    const before03 = inventory.medicineById('med-03')!.onHand;
    const before11 = inventory.medicineById('med-11')!.onHand;

    expect(billing.voidInvoice('inv-05', 'Counter typo')).toBeTruthy();

    expect(inventory.medicineById('med-03')!.onHand).toBe(before03 + 30);
    expect(inventory.medicineById('med-11')!.onHand).toBe(before11 + 20);
    expect(billing.invoiceStatus(billing.invoiceById('inv-05')!)).toBe('Void');
  });
});

describe('billing stock movement', () => {
  let billing: BillingStore;
  let inventory: InventoryStore;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({});
    billing = TestBed.inject(BillingStore);
    inventory = TestBed.inject(InventoryStore);
  });

  afterEach(() => {
    localStorage.clear();
    TestBed.resetTestingModule();
  });

  it('deducts batches FEFO and lowers on-hand when an invoice is raised', () => {
    const beforeOnHand = inventory.medicineById('med-01')!.onHand;
    const beforeInvoices = billing.invoices().length;

    const invoice = billing.addInvoice(draft({ lines: [{ medicineId: 'med-01', qty: 70 }] }));

    expect(invoice).toBeTruthy();
    expect(billing.invoices()).toHaveLength(beforeInvoices + 1);
    expect(batchQty(inventory, 'bat-01')).toBe(0);
    expect(batchQty(inventory, 'bat-02')).toBe(210);
    expect(batchQty(inventory, 'bat-03')).toBe(140);
    expect(inventory.medicineById('med-01')!.onHand).toBe(beforeOnHand - 70);
  });

  it('rejects a sale above sellable stock without touching the books', () => {
    const beforeInvoices = billing.invoices().length;
    const beforeClaims = billing.claims().length;
    const beforeBatches = batchStock(inventory);
    const beforeOnHand = inventory.medicineById('med-12')!.onHand;

    const invoice = billing.addInvoice(
      draft({
        payerId: 'pay-01',
        lines: [
          { medicineId: 'med-12', qty: 10 },
          { medicineId: 'med-12', qty: 5 }
        ]
      })
    );

    expect(invoice).toBeUndefined();
    expect(billing.invoices()).toHaveLength(beforeInvoices);
    expect(billing.claims()).toHaveLength(beforeClaims);
    expect(batchStock(inventory)).toEqual(beforeBatches);
    expect(inventory.medicineById('med-12')!.onHand).toBe(beforeOnHand);
  });

  it('excludes quarantined and expired batches from sellable stock', () => {
    expect(billing.sellableQty('med-12')).toBe(14);
    expect(batchQty(inventory, 'bat-13')).toBe(20);

    const shortages = billing.stockShortages(
      draft({ lines: [{ medicineId: 'med-12', qty: 15 }] })
    );

    expect(shortages).toEqual([
      { medicineId: 'med-12', name: expect.any(String), required: 15, sellable: 14 }
    ]);
  });

  it('deducts stock and posts the account charge and claim on an insured credit sale', () => {
    const account = billing.accountById('cus-04')!;
    const beforeBalance = account.balance;

    const invoice = billing.addInvoice(
      draft({
        customerId: 'cus-04',
        walkInName: '',
        payerId: 'pay-01',
        policyId: 'pol-01',
        onAccount: true,
        lines: [{ medicineId: 'med-02', qty: 2 }]
      })
    );

    expect(invoice).toBeTruthy();
    expect(invoice!.onAccount).toBe(true);
    expect(invoice!.coverage).toBeGreaterThan(0);

    expect(batchQty(inventory, 'bat-04')).toBe(34);
    expect(inventory.medicineById('med-02')!.onHand).toBe(94);
    expect(billing.accountById('cus-04')!.balance).toBe(beforeBalance + invoice!.patientDue);

    const claims = billing.claimsForInvoice(invoice!.id);
    expect(claims).toHaveLength(1);
    expect(claims[0].status).toBe('Draft');
    expect(claims[0].claimed).toBe(invoice!.coverage);
  });

  it('books an insurance settlement payment and clears the receivable', () => {
    const claim = billing.claimById('clm-07')!;
    const invoice = billing.invoiceById(claim.invoiceId)!;
    const beforePayments = billing.payments().length;
    const beforeReceivable = billing.insuranceReceivable();
    const beforeInvoicePaid = invoice.paid;

    expect(billing.settleClaim(claim.id)).toBe(true);

    const settled = billing.claimById(claim.id)!;
    expect(settled.status).toBe('Paid');
    expect(settled.settledAt).toBeTruthy();

    const payments = billing.payments();
    expect(payments).toHaveLength(beforePayments + 1);
    const payment = payments[0];
    expect(payment.claimId).toBe(claim.id);
    expect(payment.invoiceId).toBe(claim.invoiceId);
    expect(payment.method).toBe('Insurance settlement');
    expect(payment.payerName).toBe('Nyala Insurance');
    expect(payment.amount).toBe(billing.claimDue(claim));
    expect(payment.amount).toBe(13);

    expect(billing.insuranceReceivable()).toBe(beforeReceivable - payment.amount);
    expect(billing.invoiceById(claim.invoiceId)!.paid).toBe(beforeInvoicePaid);
    expect(billing.invoiceBalance(invoice)).toBe(53);

    expect(billing.settleClaim(claim.id)).toBe(false);
    expect(billing.payments()).toHaveLength(beforePayments + 1);
  });

  it('settles a partially approved claim at the approved amount', () => {
    expect(billing.approveClaim('clm-04', 20)).toBe(true);
    expect(billing.claimById('clm-04')!.status).toBe('Partially approved');

    expect(billing.settleClaim('clm-04')).toBe(true);

    const payment = billing.payments()[0];
    expect(payment.claimId).toBe('clm-04');
    expect(payment.amount).toBe(20);
    expect(billing.claimById('clm-04')!.status).toBe('Paid');
  });

  it('keeps every paid claim backed by a settlement payment', () => {
    const paid = billing.claims().filter((claim) => claim.status === 'Paid');

    expect(paid.length).toBeGreaterThan(0);
    for (const claim of paid) {
      const payment = billing
        .payments()
        .find(
          (item) =>
            item.claimId === claim.id &&
            item.amount === billing.claimDue(claim) &&
            item.method === 'Insurance settlement'
        );
      expect(payment, claim.number).toBeTruthy();
    }
  });

  it('reconciles a settlement into the daily Z-report', () => {
    const dayClose = TestBed.inject(DayCloseStore);
    const today = dayClose.todayKey();
    const before = dayClose.snapshot(today);

    expect(billing.settleClaim('clm-07')).toBe(true);

    const after = dayClose.snapshot(today);
    expect(after.collectedInsurance).toBeCloseTo(before.collectedInsurance + 13, 2);
    expect(after.collectedTotal).toBeCloseTo(before.collectedTotal + 13, 2);
  });
});
