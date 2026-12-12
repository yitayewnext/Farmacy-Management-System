import { expect, test } from '@playwright/test';
import { admin, day, get, login, post } from './support';

test('orders stock, receives the delivery, and transfers part of it to another branch', async ({ page, request }) => {
  // The specs share one database. The counter spec normally sets the workspace up first.
  const status = await get(request, 'auth/bootstrap/status', '');
  if (!status.isInitialized) {
    await post(request, 'auth/bootstrap', {
      pharmacyLegalName: 'Supply test pharmacy', branchName: 'Supply warehouse', branchCode: 'SW-01',
      email: admin.email, adminName: 'Test Administrator', adminEmail: admin.email, adminPassword: admin.password
    });
  }

  const { session } = await post(request, 'auth/login', admin);
  const token = session.accessToken;
  const tag = Date.now().toString(36).toUpperCase();
  const medicine = await post(request, 'inventory/medicines', {
    generic: 'Supply test medicine', brand: 'Supply ' + tag, form: 'Tablet',
    schedule: 'OTC', strength: '5 mg', sku: 'SUPPLY-' + tag, unitPrice: 10, costPrice: 4
  }, token);
  const supplier = await post(request, 'procurement/suppliers', {
    name: 'Supplier ' + tag, terms: 'Net 30', creditLimit: 10_000
  }, token);
  const branch = await post(request, 'branches', {
    name: 'Receiving ' + tag, code: 'R' + tag.slice(-5), kind: 'branch', state: 'active'
  }, token);
  const onHand = async (branchId: string) => {
    const batches = await get(request, `inventory/batches?medicineId=${medicine.id}&branchId=${branchId}`, token);
    return batches.items.reduce((sum: number, batch: { quantityOnHand: number }) => sum + batch.quantityOnHand, 0);
  };

  await login(page, admin);

  await page.goto('/procurement/purchase-orders');
  await page.getByRole('button', { name: 'New purchase order', exact: true }).click();
  await page.locator('#po-supplier').selectOption(supplier.id);
  await page.locator('#po-expected').fill(day(7));
  if (await page.locator('#po-line-med-0').count() === 0) {
    await page.getByRole('button', { name: 'Add line', exact: true }).click();
  }
  await page.locator('#po-line-med-0').selectOption(medicine.id);
  await page.locator('#po-line-qty-0').fill('30');
  await page.locator('#po-line-cost-0').fill('4');
  await page.getByRole('button', { name: 'Raise purchase order', exact: true }).click();
  await expect(page.getByText(/raised for Supplier .* Draft saved/)).toBeVisible();

  await page.getByRole('row', { name: new RegExp('Supplier ' + tag) }).click();
  await page.getByRole('button', { name: 'Mark as sent', exact: true }).click();
  await expect(page.getByText(/marked as sent/)).toBeVisible();

  await page.getByRole('button', { name: 'Receive delivery', exact: true }).click();
  await expect(page).toHaveURL(/\/procurement\/receiving/);
  await expect(page.locator('#recv-qty-0')).toHaveValue('30');
  await page.locator('#recv-batch-0').fill('LOT/' + tag);
  await page.locator('#recv-exp-0').fill(day(365));
  await page.getByRole('button', { name: 'Post goods receipt', exact: true }).click();
  await expect(page.getByText(/30 units received into stock/)).toBeVisible();
  expect(await onHand(session.user.branchId)).toBe(30);

  await page.goto('/branches/transfers');
  await page.getByRole('button', { name: 'New transfer', exact: true }).click();
  await page.locator('#xfer-from').selectOption(session.user.branchId);
  await page.locator('#xfer-to').selectOption(branch.id);
  await page.locator('#xfer-med-0').selectOption(medicine.id);
  await page.locator('#xfer-qty-0').fill('12');
  await page.getByRole('button', { name: 'Request transfer', exact: true }).click();

  const row = page.getByRole('row', { name: new RegExp('Receiving ' + tag) });
  await expect(row).toContainText('Requested');
  await row.getByRole('button', { name: 'Approve', exact: true }).click();
  await expect(row).toContainText('Approved');
  await row.getByRole('button', { name: 'Dispatch', exact: true }).click();
  await expect(row).toContainText('In transit');
  expect(await onHand(session.user.branchId), 'stock leaves the sender at dispatch').toBe(18);
  expect(await onHand(branch.id), 'and arrives only when received').toBe(0);
  await row.getByRole('button', { name: /receive/i }).click();
  await expect(row).toContainText('Received');
  expect(await onHand(branch.id)).toBe(12);
});
