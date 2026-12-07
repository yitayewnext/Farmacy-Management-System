import { expect, test, type APIRequestContext, type Page } from '@playwright/test';

const admin = { email: 'admin@example.test', password: 'TestAdmin!2026' };
const cashier = { email: 'cashier@example.test', password: 'TestCashier!2026' };
const today = new Date().toISOString().slice(0, 10);

async function login(page: Page, credentials: typeof admin) {
  await page.goto('/login');
  await page.locator('input[name=email]').fill(credentials.email);
  await page.locator('input[name=password]').fill(credentials.password);
  await page.getByRole('button', { name: 'Log in', exact: true }).click();
  await expect(page).toHaveURL(/\/home$/);
}

async function signOut(page: Page) {
  await page.locator('button[aria-haspopup=menu]').click();
  await page.getByRole('menuitem', { name: 'Sign out', exact: true }).click();
  await page.getByRole('dialog', { name: 'Sign out of this device?' })
    .getByRole('button', { name: 'Sign out', exact: true }).click();
  await expect(page).toHaveURL(/\/login$/);
}

async function post(request: APIRequestContext, route: string, data: unknown, token?: string) {
  const response = await request.post('/api/v1/' + route, {
    data, headers: token ? { Authorization: 'Bearer ' + token } : {}
  });
  expect(response.ok(), route + ' returned ' + response.status()).toBe(true);
  return (await response.json()).data;
}

test('sets up the pharmacy, receives a batch, dispenses, takes payment, and closes the day', async ({ page, request }) => {
  const status = await request.get('/api/v1/auth/bootstrap/status');
  expect((await status.json()).data.isInitialized, 'Use a fresh disposable database.').toBe(false);
  await page.goto('/setup');
  await page.locator('input[name=pharmacyLegalName]').fill('Counter test pharmacy');
  await page.locator('input[name=branchName]').fill('Counter branch');
  await page.locator('input[name=branchCode]').fill('CT-01');
  await page.locator('input[name=adminName]').fill('Test Administrator');
  await page.locator('input[name=adminEmail]').fill(admin.email);
  await page.locator('input[name=adminPassword]').fill(admin.password);
  await page.locator('input[name=confirmPassword]').fill(admin.password);
  await page.getByRole('button', { name: /create workspace/i }).click();
  await expect(page).toHaveURL(/\/home$/);

  const adminLogin = await post(request, 'auth/login', admin);
  const adminToken = adminLogin.session.accessToken;
  const branchId = adminLogin.session.user.branchId;
  const medicine = await post(request, 'inventory/medicines', {
    generic: 'Counter test medicine', brand: 'Counter Tablet', form: 'Tablet',
    schedule: 'Rx', strength: '10 mg', sku: 'COUNTER-TABLET', unitPrice: 10, costPrice: 4
  }, adminToken);
  await post(request, 'staff', {
    email: cashier.email, name: 'Counter Pharmacist', roleCode: 'DispensingPharmacist',
    temporaryPassword: cashier.password, branchId
  }, adminToken);

  await page.goto('/inventory/batches');
  await expect(page.getByRole('button', { name: 'Receive batch', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Receive batch', exact: true }).click();
  const receiving = page.getByRole('dialog');
  await receiving.getByLabel('Medicine', { exact: true }).selectOption(medicine.id);
  await receiving.getByLabel('Batch number').fill('COUNTER-LOT');
  await receiving.getByLabel('Quantity').fill('20');
  await receiving.getByLabel(/Unit cost/).fill('4');
  await receiving.getByRole('button', { name: 'Receive batch', exact: true }).click();
  await expect(page.getByRole('row', { name: /COUNTER-LOT/ })).toBeVisible();
  await signOut(page);
  await login(page, cashier);

  const cashierLogin = await post(request, 'auth/login', cashier);
  const token = cashierLogin.session.accessToken;
  const doctor = await post(request, 'dispensing/doctors', {
    name: 'Test Prescriber', specialty: 'General practice', licence: 'PRESCRIBER-01'
  }, token);
  const patient = await post(request, 'dispensing/patients', {
    name: 'Counter Patient', age: 35, sex: 'Female'
  }, token);
  const rx = await post(request, 'dispensing/prescriptions', {
    patientId: patient.id, doctorId: doctor.id, issuedAt: today,
    lines: [{ medicineId: medicine.id, quantity: 3, instruction: 'Test directions' }]
  }, token);

  await page.goto('/dispensing/prescriptions');
  await page.getByRole('row', { name: new RegExp(rx.number) }).getByRole('button', { name: 'View', exact: true }).click();
  await page.getByRole('button', { name: 'Verify prescription', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Verify prescription', exact: true })).toHaveCount(0);
  await page.getByRole('dialog').getByRole('button', { name: 'Dispense', exact: true }).click();
  await page.getByRole('button', { name: 'Dispense & record', exact: true }).click();
  await expect(page.getByText(/dispensed for Counter Patient/)).toBeVisible();

  await page.goto('/billing/invoices');
  await page.getByRole('row', { name: /Counter Patient/ }).press('Enter');
  await page.getByRole('button', { name: 'Receive payment', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Receive payment', exact: true })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await signOut(page);
  await login(page, admin);
  await page.goto('/billing/close');
  await page.getByLabel('Counted cash at close', { exact: true }).fill('34.5');
  await page.getByRole('button', { name: 'Close day', exact: true }).click();
  await expect(page.getByText(/closed for/i)).toBeVisible();
});
