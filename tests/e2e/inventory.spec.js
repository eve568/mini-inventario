const { test, expect } = require('@playwright/test');
const { randomUUID } = require('node:crypto');

const email = 'prueba@mini-inventario.test';
const password = 'Password123';

test.beforeEach(async ({ page }) => {
  await page.route('**/auth.js', route => route.fulfill({
    contentType: 'application/javascript',
    body: `
      (() => {
        let currentSession = null;
        let listener = null;

        window.AuthReady = Promise.resolve({
          signIn: async (email, password) => {
            if (password.endsWith('-incorrecta')) {
              return {
                data: { session: null },
                error: new Error('Credenciales incorrectas')
              };
            }

            currentSession = {
              access_token: 'token-simulado',
              user: { id: 'usuario-prueba', email }
            };

            if (listener) listener('SIGNED_IN', currentSession);

            return {
              data: { session: currentSession },
              error: null
            };
          },
          signUp: async () => ({
            data: { session: null },
            error: null
          }),
          signOut: async () => {
            currentSession = null;
            if (listener) listener('SIGNED_OUT', null);
            return { error: null };
          },
          getSession: async () => ({
            data: { session: currentSession },
            error: null
          }),
          onAuthStateChange: callback => {
            listener = callback;
            return { data: { subscription: { unsubscribe() {} } } };
          },
          accessToken: async () => currentSession?.access_token || null
        });
      })();
    `
  }));

  await page.route('**/productos.js', route => route.fulfill({
    contentType: 'application/javascript',
    body: `
      (() => {
        let products = [];

        window.Productos = Object.freeze({
          list: async () => [...products],

          save: async input => {
            const product = {
              id: input.id || crypto.randomUUID(),
              name: String(input.name).trim(),
              sku: String(input.sku).trim().toUpperCase(),
              quantity: Number(input.quantity),
              minimum_quantity: Number(input.minimum_quantity)
            };

            products = products.filter(item => item.id !== product.id);
            products.push(product);
            return product;
          },

          remove: async id => {
            products = products.filter(item => item.id !== id);
          }
        });
      })();
    `
  }));

  await page.goto('/');
});

async function signIn(page, credentials = { email, password }) {
  await page.getByLabel('Correo electrónico').fill(credentials.email);
  await page.getByLabel('Contraseña').fill(credentials.password);
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
}

async function addProduct(page, { name, sku, quantity, minimum }) {
  await page.getByLabel('Nombre del producto').fill(name);
  await page.getByLabel('SKU').fill(sku);
  await page.getByLabel('Cantidad actual').fill(String(quantity));
  await page.getByLabel('Cantidad mínima').fill(String(minimum));
  await page.getByRole('button', { name: /Agregar producto/ }).click();
}

test('inicia sesión con un usuario confirmado', async ({ page }) => {
  await signIn(page);

  await expect(page.locator('#workspace')).toBeVisible();
  await expect(page.getByRole('heading', { name: /Productos/ })).toBeVisible();
});

test('rechaza una contraseña incorrecta', async ({ page }) => {
  await signIn(page, {
    email,
    password: password + '-incorrecta'
  });

  await expect(page.locator('#auth-message')).toContainText(
    'No se pudo iniciar sesión'
  );
  await expect(page.locator('#workspace')).toBeHidden();
});

test('agrega un producto al inventario', async ({ page }) => {
  await signIn(page);
  await expect(page.locator('#workspace')).toBeVisible();

  const sku = 'PW-' + randomUUID().slice(0, 8).toUpperCase();

  await addProduct(page, {
    name: 'Producto de prueba ' + sku,
    sku,
    quantity: 12,
    minimum: 5
  });

  await expect(page.locator('#product-list')).toContainText(sku);
});

test('marca como existencias bajas un producto debajo del mínimo', async ({ page }) => {
  await signIn(page);
  await expect(page.locator('#workspace')).toBeVisible();

  const sku = 'LOW-' + randomUUID().slice(0, 8).toUpperCase();

  await addProduct(page, {
    name: 'Producto bajo mínimo ' + sku,
    sku,
    quantity: 2,
    minimum: 5
  });

  const product = page.locator('.product-card').filter({ hasText: sku });

  await expect(product).toContainText('Existencias bajas');

  await page.locator('label.filter-control').click();

  await expect(product).toBeVisible();
});
