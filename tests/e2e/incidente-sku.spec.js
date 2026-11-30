// Incidente #17: «Pude registrar dos productos con el mismo SKU».
const { test, expect } = require('@playwright/test');
const {
  addProduct,
  deleteProductBySku,
  deleteProductsByMarker,
  hasCredentials,
  listProducts,
  signInAndWait,
  uniqueSku
} = require('./helpers');

test.beforeEach(async ({ page }) => {
  test.skip(!hasCredentials, 'Configura TEST_EMAIL y TEST_PASSWORD');
  await page.goto('/');
  await signInAndWait(page);
});

const variantes = [
  ['espacio de ancho cero al final', (sku) => `${sku}​`],
  ['espacio duro en lugar del guion', (sku) => sku.replace('-', ' ')],
  ['letras de ancho completo', (sku) => sku.replace('DUP', 'ＤＵＰ')]
];

for (const [descripcion, variar] of variantes) {
  test(`rechaza un SKU repetido con ${descripcion}`, async ({ page }) => {
    const sku = uniqueSku('DUP');
    // La segunda variante cambia el guion por un espacio, así que se compara contra ese SKU visible.
    const original = descripcion.startsWith('espacio duro') ? sku.replace('-', ' ') : sku;
    try {
      await addProduct(page, { name: `Original ${sku}`, sku: original, quantity: 4, minimum: 2 });
      await expect(page.getByRole('article').filter({ hasText: original })).toHaveCount(1);

      await addProduct(page, { name: `Copia ${sku}`, sku: variar(sku), quantity: 4, minimum: 2 });

      await expect(page.getByRole('alert')).toHaveText('Ya existe un producto con ese SKU.');
      const guardados = (await listProducts(page)).filter((item) => item.name.endsWith(sku));
      expect(guardados.map((item) => item.name)).toEqual([`Original ${sku}`]);
    } finally {
      await deleteProductsByMarker(page, sku);
    }
  });
}

test('el reporte de cantidad -5 ya se rechaza', async ({ page }) => {
  const sku = uniqueSku('NEG');
  try {
    await addProduct(page, { name: `Negativo ${sku}`, sku, quantity: -5, minimum: 2 });
    await expect(page.getByRole('alert')).toContainText('La cantidad actual debe ser un entero entre cero');
    expect((await listProducts(page)).some((item) => item.name.endsWith(sku))).toBe(false);
  } finally {
    await deleteProductBySku(page, sku);
  }
});
