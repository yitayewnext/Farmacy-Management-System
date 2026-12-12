import { expect, type APIRequestContext, type Page } from '@playwright/test';

export const admin = { email: 'admin@example.test', password: 'TestAdmin!2026' };
export const cashier = { email: 'cashier@example.test', password: 'TestCashier!2026' };

/** A calendar date `offset` days from now, as date inputs and the API expect it. */
export function day(offset = 0): string {
  return new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
}

export async function login(page: Page, credentials: typeof admin) {
  await page.goto('/login');
  await page.locator('input[name=email]').fill(credentials.email);
  await page.locator('input[name=password]').fill(credentials.password);
  await page.getByRole('button', { name: 'Log in', exact: true }).click();
  await expect(page).toHaveURL(/\/home$/);
}

export async function signOut(page: Page) {
  await page.locator('button[aria-haspopup=menu]').click();
  await page.getByRole('menuitem', { name: 'Sign out', exact: true }).click();
  await page.getByRole('dialog', { name: 'Sign out of this device?' })
    .getByRole('button', { name: 'Sign out', exact: true }).click();
  await expect(page).toHaveURL(/\/login$/);
}

export async function post(request: APIRequestContext, route: string, data: unknown, token?: string) {
  const response = await request.post('/api/v1/' + route, {
    data, headers: token ? { Authorization: 'Bearer ' + token } : {}
  });
  expect(response.ok(), route + ' returned ' + response.status()).toBe(true);
  return (await response.json()).data;
}

export async function get(request: APIRequestContext, route: string, token: string) {
  const response = await request.get('/api/v1/' + route, { headers: { Authorization: 'Bearer ' + token } });
  expect(response.ok(), route + ' returned ' + response.status()).toBe(true);
  return (await response.json()).data;
}
