import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { ApiProblem } from './api/api-problem';
import { mockWorkspace } from './testing/mock-workspace';
import { BillingStore } from './billing';

describe('BillingStore', () => {
  it('sends quantities and displays the server-calculated invoice and balance', async () => {
    const { api } = mockWorkspace();
    const invoice = {
      id: 'invoice', number: 'INV-01', patientDue: 11.5, paid: 0, balance: 11.5,
      lines: [{ medicineId: 'med', quantity: 2, unitPrice: 5 }], stockAllocations: [], status: 'Outstanding'
    };
    api.post.mockReturnValue(of(invoice));
    api.allPages.mockImplementation((path: string) => of(path === 'billing/invoices' ? [invoice] : []));
    const store = TestBed.inject(BillingStore);
    const result = await store.addInvoice({
      customerId: '', walkInName: 'Walk-in', payerId: '', policyId: '', onAccount: false, note: '',
      lines: [{ medicineId: 'med', qty: 2 }]
    });
    expect(api.post).toHaveBeenCalledWith('billing/invoices', expect.objectContaining({
      customerId: null, lines: [{ medicineId: 'med', quantity: 2, quantityUnit: null }]
    }));
    expect(result?.number).toBe('INV-01');
    expect(store.invoiceBalance(result!)).toBe(11.5);
    expect(store.invoiceById('invoice')?.lines[0].qty).toBe(2);
  });

  it('refunds only direct invoice receipts and posts the reason to the API', async () => {
    const { api } = mockWorkspace();
    const refund = {
      id: 'refund', number: 'RCT-02', invoiceId: 'invoice', accountId: null, claimId: null, amount: -10,
      method: 'Cash', receivedAt: '2026-12-10T10:00:00Z', receivedByName: 'Cashier', note: '', payerName: 'Walk-in',
      refundOfPaymentId: 'receipt', refundedAt: null, refundReason: 'Returned', allocations: []
    };
    api.post.mockReturnValue(of(refund));
    api.allPages.mockReturnValue(of([]));
    const store = TestBed.inject(BillingStore);
    const base = {
      id: 'receipt', number: 'RCT-01', invoiceId: 'invoice', accountId: null, claimId: null, appliedTo: [],
      payerName: 'Walk-in', amount: 10, method: 'Cash' as const, receivedAt: '', receivedBy: '', note: '',
      refundOfPaymentId: null, refundedAt: null, refundReason: ''
    };

    expect(store.canRefund(base)).toBe(true);
    expect(store.canRefund({ ...base, refundedAt: '2026-12-10T10:00:00Z' })).toBe(false);
    expect(store.canRefund({ ...base, accountId: 'account' })).toBe(false);
    expect(store.canRefund({ ...refund, receivedBy: '', appliedTo: [], method: 'Cash' })).toBe(false);

    const result = await store.refundPayment('receipt', 'Returned');
    expect(api.post).toHaveBeenCalledWith('billing/payments/receipt/refund', { reason: 'Returned' });
    expect(result?.amount).toBe(-10);
  });

  it('surfaces rejected payments without recording a receipt', async () => {
    const { api } = mockWorkspace();
    api.post.mockReturnValue(throwError(() => new ApiProblem(409, [{ field: '', message: 'Invoice already paid' }])));
    const store = TestBed.inject(BillingStore);
    expect(await store.recordInvoicePayment('invoice', { amount: 10, method: 'Cash', note: '' })).toBeUndefined();
    expect(store.payments()).toEqual([]);
    expect(store.error()).toBe('Invoice already paid');
  });
});
