import { PharmacyProfile } from './settings';
import { DocumentModel, escapeHtml, renderDocument } from './documents';

const PHARMACY: PharmacyProfile = {
  legalName: 'FFS Distribution PLC',
  tradingName: 'FFS',
  tin: '0009876543',
  licenseNumber: 'EFDA/PH/2019/0417',
  licenseExpiresAt: '2027-03-31',
  phone: '+251 11 555 0199',
  email: 'operations@ffs.et',
  address: 'Bole Sub-city, Woreda 03, Addis Ababa'
};

const MODEL: DocumentModel = {
  kind: 'Invoice',
  title: 'INV-2026-0435',
  subtitle: 'Bole <Clinic> & Co',
  fields: [{ label: 'Status', value: 'Paid' }],
  sections: [
    {
      heading: 'Items',
      table: {
        columns: ['Item', 'Amount'],
        align: ['left', 'right'],
        rows: [['Panadol "500"', 'Br 1,100']],
        total: ['Total', 'Br 1,100']
      }
    },
    { heading: 'Note', note: 'Keep <cold>' }
  ],
  signatures: ['Cashier', 'Supervisor'],
  footer: 'Thank you & come again'
};

describe('renderDocument', () => {
  it('renders the pharmacy header and document identity', () => {
    const html = renderDocument(MODEL, PHARMACY, new Date('2026-11-20T10:30:00Z'));

    expect(html).toContain('FFS Distribution PLC');
    expect(html).toContain('EFDA/PH/2019/0417');
    expect(html).toContain('INV-2026-0435');
    expect(html).toContain('Invoice');
  });

  it('escapes every user-controlled value', () => {
    const html = renderDocument(MODEL, PHARMACY);

    expect(html).not.toContain('<Clinic>');
    expect(html).toContain('Bole &lt;Clinic&gt; &amp; Co');
    expect(html).toContain('Panadol &quot;500&quot;');
    expect(html).toContain('Keep &lt;cold&gt;');
    expect(html).toContain('Thank you &amp; come again');
  });

  it('renders table totals, signatures and the generated stamp', () => {
    const html = renderDocument(MODEL, PHARMACY, new Date('2026-11-20T10:30:00Z'));

    expect(html).toContain('<td class="num">Br 1,100</td>');
    expect(html).toContain('<tr class="total">');
    expect(html).toContain('<div class="signature">Cashier</div>');
    expect(html).toContain('Generated 20 Nov 2026');
  });

  it('escapes the five HTML metacharacters', () => {
    expect(escapeHtml(`&<>"'`)).toBe('&amp;&lt;&gt;&quot;&#39;');
  });
});
