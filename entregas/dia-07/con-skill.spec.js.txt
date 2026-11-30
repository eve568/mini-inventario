const { test, expect } = require('@playwright/test');
const {
  addProduct,
  deleteProductBySku,
  editProduct,
  hasCredentials,
  signInAndWait,
  uniqueSku
} = require('./helpers');

test.beforeEach(async ({ page }) => {
  test.skip(!hasCredentials, 'Configura TEST_EMAIL y TEST_PASSWORD');
  await page.goto('/');
  await signInAndWait(page);
});

test('edita el nombre y las cantidades de un producto', async ({ page }) => {
  const sku = uniqueSku('EDIT');
  const originalName = `Producto original ${sku}`;
  const editedName = `Producto editado ${sku}`;
  try {
    await addProduct(page, { name: originalName, sku, quantity: 12, minimum: 5 });
    const card = page.getByRole('article').filter({ hasText: sku });
    await expect(card).toContainText(originalName);
    await expect(card).not.toContainText('Existencias bajas');

    await editProduct(page, sku, { name: editedName, quantity: 2, minimum: 4 });

    await expect(page.getByRole('status').filter({ hasText: 'Producto guardado.' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Agregar producto' })).toBeVisible();
    await expect(card).toContainText(editedName);
    await expect(card).not.toContainText(originalName);
    await expect(card.getByText('2', { exact: true })).toBeVisible();
    await expect(card.getByText('mín. 4')).toBeVisible();
    await expect(card).toContainText('Existencias bajas');

    // Los cambios deben persistir tras recargar la página.
    await page.reload();
    await expect(card).toContainText(editedName);
    await expect(card).not.toContainText(originalName);
    await expect(card.getByText('2', { exact: true })).toBeVisible();
    await expect(card.getByText('mín. 4')).toBeVisible();
    await expect(page.getByRole('article').filter({ hasText: sku })).toHaveCount(1);
  } finally {
    await deleteProductBySku(page, sku);
  }
});

test('rechaza cambiar el SKU por uno que ya existe', async ({ page }) => {
  const existingSku = uniqueSku('EDITA');
  const editedSku = uniqueSku('EDITB');
  const editedName = `Producto a editar ${editedSku}`;
  try {
    await addProduct(page, { name: `Producto existente ${existingSku}`, sku: existingSku, quantity: 10, minimum: 2 });
    await expect(page.getByRole('article').filter({ hasText: existingSku })).toBeVisible();
    await addProduct(page, { name: editedName, sku: editedSku, quantity: 8, minimum: 3 });
    await expect(page.getByRole('article').filter({ hasText: editedSku })).toBeVisible();

    await editProduct(page, editedSku, { newSku: existingSku });

    await expect(page.getByRole('alert')).toHaveText('Ya existe un producto con ese SKU.');
    // El formulario sigue en modo edición para que el usuario corrija el dato.
    await expect(page.getByRole('heading', { name: 'Editar producto' })).toBeVisible();

    // El SKU duplicado no se guardó: tras recargar, cada producto conserva el suyo.
    await page.reload();
    await expect(page.getByRole('article').filter({ hasText: editedSku })).toContainText(editedName);
    await expect(page.getByRole('article').filter({ hasText: existingSku })).toHaveCount(1);
    await expect(page.getByRole('article').filter({ hasText: existingSku })).not.toContainText(editedName);
  } finally {
    await deleteProductBySku(page, editedSku);
    await deleteProductBySku(page, existingSku);
  }
});
