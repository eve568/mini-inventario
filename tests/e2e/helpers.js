const { expect } = require('@playwright/test');
const { randomUUID } = require('node:crypto');

const email = process.env.TEST_EMAIL;
const password = process.env.TEST_PASSWORD;
const hasCredentials = Boolean(email && password);

function uniqueSku(prefix) {
  return `${prefix}-${randomUUID().slice(0, 8).toUpperCase()}`;
}

async function signIn(page, credentials = { email, password }) {
  await page.getByLabel('Correo electrónico').fill(credentials.email);
  await page.getByLabel('Contraseña').fill(credentials.password);
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
}

async function signInAndWait(page) {
  await signIn(page);
  await expect(page.getByRole('heading', { name: /Productos/ })).toBeVisible();
}

async function addProduct(page, { name, sku, quantity, minimum }) {
  await page.getByLabel('Nombre del producto').fill(name);
  await page.getByLabel('SKU').fill(sku);
  await page.getByLabel('Cantidad actual').fill(String(quantity));
  await page.getByLabel('Cantidad mínima').fill(String(minimum));
  await page.getByRole('button', { name: /Agregar producto/ }).click();
}

// Abre la edición de la tarjeta con ese SKU, cambia solo los campos indicados y guarda.
async function editProduct(page, sku, { name, newSku, quantity, minimum }) {
  const card = page.getByRole('article').filter({ hasText: sku });
  await card.getByRole('button', { name: /^Editar / }).click();
  await expect(page.getByRole('heading', { name: 'Editar producto' })).toBeVisible();
  if (name !== undefined) await page.getByLabel('Nombre del producto').fill(name);
  if (newSku !== undefined) await page.getByLabel('SKU').fill(newSku);
  if (quantity !== undefined) await page.getByLabel('Cantidad actual').fill(String(quantity));
  if (minimum !== undefined) await page.getByLabel('Cantidad mínima').fill(String(minimum));
  await page.getByRole('button', { name: /Guardar cambios/ }).click();
}

async function accessToken(page) {
  return page.evaluate(() => {
    for (let index = 0; index < localStorage.length; index += 1) {
      const key = localStorage.key(index);
      if (!key || !key.endsWith('-auth-token')) continue;
      try {
        const value = JSON.parse(localStorage.getItem(key));
        if (value?.access_token) return value.access_token;
      } catch {
        // Ignora valores que no sean una sesión de Supabase.
      }
    }
    return null;
  });
}

async function listProducts(page) {
  const token = await accessToken(page);
  if (!token) return [];
  const response = await page.request.get(new URL('/api/products', page.url()).toString(), {
    headers: { Authorization: `Bearer ${token}` }
  });
  if (!response.ok()) return [];
  const { products } = await response.json();
  return products;
}

// Borra solo el producto cuyo SKU generó la propia prueba.
async function deleteProductBySku(page, sku) {
  if (page.isClosed()) return;
  try {
    const token = await accessToken(page);
    if (!token) return;
    const products = await listProducts(page);
    for (const product of products.filter((item) => item.sku === sku)) {
      await page.request.delete(
        new URL(`/api/products/${encodeURIComponent(product.id)}`, page.url()).toString(),
        { headers: { Authorization: `Bearer ${token}` } }
      );
    }
  } catch (error) {
    console.warn('No se pudo limpiar el producto de prueba:', error.message);
  }
}

// Borra los productos cuyo nombre contiene el marcador aleatorio de la prueba
// (útil cuando el SKU guardado puede llevar caracteres invisibles).
async function deleteProductsByMarker(page, marker) {
  if (page.isClosed()) return;
  try {
    const token = await accessToken(page);
    if (!token) return;
    const products = await listProducts(page);
    for (const product of products.filter((item) => item.name.includes(marker))) {
      await page.request.delete(
        new URL(`/api/products/${encodeURIComponent(product.id)}`, page.url()).toString(),
        { headers: { Authorization: `Bearer ${token}` } }
      );
    }
  } catch (error) {
    console.warn('No se pudieron limpiar los productos de prueba:', error.message);
  }
}

module.exports = {
  deleteProductsByMarker,
  addProduct,
  deleteProductBySku,
  editProduct,
  email,
  hasCredentials,
  listProducts,
  password,
  signIn,
  signInAndWait,
  uniqueSku
};
