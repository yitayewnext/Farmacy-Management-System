import type { CashShift } from '../staff';

function at(daysAgo: number, hour: number, minute: number): string {
  const date = new Date();
  date.setDate(date.getDate() - daysAgo);
  date.setHours(hour, minute, 0, 0);
  return date.toISOString();
}

export const SHIFTS: CashShift[] = [
  {
    id: 'shf-08',
    number: 'SHF-2026-0149',
    staffId: 'stf-04',
    branch: 'Bole',
    openedAt: at(0, 8, 10),
    closedAt: null,
    openingFloat: 500,
    cashSales: 3240,
    cardSales: 4120,
    mobileSales: 1865,
    payouts: 120,
    countedCash: null,
    note: ''
  },
  {
    id: 'shf-07',
    number: 'SHF-2026-0148',
    staffId: 'stf-07',
    branch: 'Kazanchis',
    openedAt: at(0, 8, 25),
    closedAt: null,
    openingFloat: 400,
    cashSales: 2180,
    cardSales: 3050,
    mobileSales: 940,
    payouts: 0,
    countedCash: null,
    note: ''
  },
  {
    id: 'shf-06',
    number: 'SHF-2026-0147',
    staffId: 'stf-05',
    branch: 'Bole',
    openedAt: at(0, 7, 55),
    closedAt: at(0, 14, 5),
    openingFloat: 500,
    cashSales: 4610,
    cardSales: 5240,
    mobileSales: 2310,
    payouts: 250,
    countedCash: 4860,
    note: ''
  },
  {
    id: 'shf-05',
    number: 'SHF-2026-0146',
    staffId: 'stf-08',
    branch: 'Bole',
    openedAt: at(0, 7, 58),
    closedAt: at(0, 14, 2),
    openingFloat: 500,
    cashSales: 3980,
    cardSales: 4870,
    mobileSales: 1720,
    payouts: 100,
    countedCash: 4335,
    note: 'Short by Br 45 — receipt stubs attached to drawer sheet.'
  },
  {
    id: 'shf-04',
    number: 'SHF-2026-0145',
    staffId: 'stf-04',
    branch: 'Bole',
    openedAt: at(1, 8, 0),
    closedAt: at(1, 14, 10),
    openingFloat: 500,
    cashSales: 5120,
    cardSales: 4660,
    mobileSales: 1940,
    payouts: 300,
    countedCash: 5400,
    note: 'Over by Br 80 — unrecorded payout found at closing.'
  },
  {
    id: 'shf-03',
    number: 'SHF-2026-0144',
    staffId: 'stf-07',
    branch: 'Kazanchis',
    openedAt: at(1, 8, 12),
    closedAt: at(1, 14, 8),
    openingFloat: 400,
    cashSales: 3300,
    cardSales: 2880,
    mobileSales: 1100,
    payouts: 0,
    countedCash: 3700,
    note: ''
  },
  {
    id: 'shf-02',
    number: 'SHF-2026-0143',
    staffId: 'stf-06',
    branch: 'Bole',
    openedAt: at(2, 8, 5),
    closedAt: at(2, 17, 30),
    openingFloat: 500,
    cashSales: 6240,
    cardSales: 5110,
    mobileSales: 2280,
    payouts: 200,
    countedCash: 6380,
    note: 'Short by Br 160 — escalated to the chief pharmacist.'
  },
  {
    id: 'shf-01',
    number: 'SHF-2026-0142',
    staffId: 'stf-05',
    branch: 'Bole',
    openedAt: at(3, 8, 2),
    closedAt: at(3, 14, 0),
    openingFloat: 500,
    cashSales: 3870,
    cardSales: 4310,
    mobileSales: 1560,
    payouts: 90,
    countedCash: 4280,
    note: ''
  }
];
