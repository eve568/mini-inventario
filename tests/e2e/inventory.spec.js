const { test, expect } = require('@playwright/test');
const {
  addProduct,
  deleteProductBySku,
  email,
  hasCredentials,
  password,
  signIn,
  signInAndWait,
  uniqueSku
} = require('./helpers');

test.beforeEach(async ({ page }) => {
  test.skip(!hasCredentials, 'Configura TEST_EMAIL y TEST_PASSWORD en .env');
  await page.goto('/');
});

test('inicia sesión con un usuario confirmado', async ({ page }) => {
  await signInAndWait(page);
  await expect(page.getByRole('button', { name: 'Cerrar sesión' })).toBeVisible();
});

test('rechaza una contraseña incorrecta', async ({ page }) => {
  await signIn(page, { email, password: `${password}-incorrecta` });
  await expect(page.getByRole('status').filter({ hasText: 'No se pudo iniciar sesión' })).toBeVisible({ timeout: 10_000 });
  await expect(page.getByRole('heading', { name: /Productos/ })).toBeHidden();
});

test('agrega un producto al inventario', async ({ page }) => {
  await signInAndWait(page);
  const sku = uniqueSku('PW');
  try {
    await addProduct(page, { name: `Producto de prueba ${sku}`, sku, quantity: 12, minimum: 5 });
    await expect(page.getByRole('article').filter({ hasText: sku })).toBeVisible();
  } finally {
    await deleteProductBySku(page, sku);
  }
});

test('marca como existencias bajas un producto debajo del mínimo', async ({ page }) => {
  await signInAndWait(page);
  const sku = uniqueSku('LOW');
  try {
    await addProduct(page, { name: `Producto bajo mínimo ${sku}`, sku, quantity: 2, minimum: 5 });
    const product = page.getByRole('article').filter({ hasText: sku });
    await expect(product).toContainText('Existencias bajas');

    // El checkbox está oculto tras un interruptor visual; se hace clic en su etiqueta.
    await page.getByText('Solo existencias bajas').click();
    await expect(page.getByLabel('Solo existencias bajas')).toBeChecked();
    await expect(product).toBeVisible();
  } finally {
    await deleteProductBySku(page, sku);
  }
});
