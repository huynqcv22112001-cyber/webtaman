import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import jsQR from 'jsqr';
import { PNG } from 'pngjs';

const store = 'http://127.0.0.1:14573';
const profile = { id: 'staff-test', username: 'staff', displayName: 'Nhân viên', role: 'Admin' };
const bag = {
  id: '10000000-0000-0000-0000-000000000001',
  name: 'Túi hút chân không 60×40 cm', type: 'SingleBag', sku: 'BAG-60X40', slug: 'tui-60x40',
  saleStatus: 'Available', stockQuantity: 15, priceVnd: 19000, displayOrder: 1,
  isPurchasable: true, usageNeeds: [], images: [], comboComponents: [],
};
const pump = {
  ...bag, id: 'pump-1', name: 'Bơm tay', sku: 'PUMP', slug: 'bom-tay', type: 'Pump',
  isPurchasable: false, stockQuantity: 0, saleStatus: 'OutOfStock',
};
const combo = { ...bag, id: 'combo-1', name: 'Gói du lịch', sku: 'COMBO', slug: 'goi-du-lich', type: 'Combo' };
const hidden = { ...bag, id: 'hidden', name: 'Túi ẩn', sku: 'HIDDEN', saleStatus: 'Discontinued' };
const items = [bag, pump, combo, hidden];

test.beforeEach(async ({ context }) => {
  await context.route(/^https?:\/\/(?!127\.0\.0\.1:)/, (route) => route.abort());
});

async function mockAdmin(page, signedIn = false) {
  const session = { signedIn, protectedPaths: [] };
  await page.route('/api/admin/**', async (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname.slice('/api/admin/'.length);
    const unauthorized = () => route.fulfill({ status: 401, json: {} });
    if (path === 'auth/me') {
      return session.signedIn ? route.fulfill({ json: profile }) : unauthorized();
    }
    if (path === 'auth/login') {
      const { username, password } = req.postDataJSON();
      session.signedIn = username === 'staff' && password === 'test-only';
      return session.signedIn ? route.fulfill({ json: profile }) : unauthorized();
    }
    if (path === 'auth/logout') {
      session.signedIn = false;
      return route.fulfill({ status: 204 });
    }
    session.protectedPaths.push(path);
    if (!session.signedIn) return unauthorized();
    if (path === 'products') return route.fulfill({ json: { items, totalCount: items.length } });
    if (path.startsWith('products/')) {
      return route.fulfill({ json: items.find((p) => p.id === path.split('/')[1]) });
    }
    return route.fulfill({ status: 503, json: {} });
  });
  return session;
}

const loginHeading = (page) => page.getByRole('heading', { name: 'Đăng nhập quản trị' });
const qrButton = (page, product) => page.getByRole('button', { name: 'Mã QR cho ' + product.name });

test('anonymous routes never mount the console or request business data', async ({ page }, info) => {
  const session = await mockAdmin(page);
  for (const path of ['/', '/don-hang/abc', '/san-pham', '/kho-hang', '/combo', '/bao-cao',
    '/noi-dung', '/huong-dan', '/mua-si', '/invalid']) {
    await page.goto(path);
    await expect(loginHeading(page)).toBeVisible();
    await expect(page).toHaveURL('/dang-nhap');
    if (path === '/') await page.screenshot({ path: info.outputPath('login.png') });
    await expect(page.locator('aside')).toHaveCount(0);
    await expect(page.getByText(/Tổng quan vận hành|xem khung|Preview/i)).toHaveCount(0);
  }
  expect(session.protectedPaths).toEqual([]);
});

test('session check waits, then fails closed on network and invalid API responses', async ({ page }) => {
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  await page.route('/api/admin/auth/me', async (route) => {
    await gate;
    return route.abort();
  });
  await page.goto('/');
  await expect(page.getByRole('status')).toContainText('Đang kiểm tra phiên');
  await expect(page.locator('aside')).toHaveCount(0);
  release();
  await expect(loginHeading(page)).toBeVisible();
  await expect(page.getByRole('alert')).toBeVisible();
  await page.route('/api/admin/auth/me', (route) => route.fulfill({ contentType: 'text/html', body: '<html></html>' }));
  await page.goto('/san-pham');
  await expect(loginHeading(page)).toBeVisible();
});

test('a login response without a valid session cookie cannot unlock Admin', async ({ page }) => {
  const session = await mockAdmin(page);
  await page.route('/api/admin/auth/login', (route) => route.fulfill({ json: profile }));
  await page.goto('/san-pham');
  await page.getByLabel('Tên đăng nhập').fill('staff');
  await page.getByLabel('Mật khẩu', { exact: true }).fill('test-only');
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Không thể xác nhận phiên');
  await expect(page).toHaveURL('/dang-nhap');
  expect(session.protectedPaths).toEqual([]);
});

test('phone login, wrong password, deep link, refresh, logout and back', async ({ page }, info) => {
  const session = await mockAdmin(page);
  await page.setViewportSize({ width: 375, height: 740 });
  await page.goto('/san-pham?filter=Pump');
  await expect(loginHeading(page)).toBeVisible();
  await page.screenshot({ path: info.outputPath('mobile-login.png') });
  await page.getByLabel('Tên đăng nhập').fill('staff');
  const password = page.getByLabel('Mật khẩu', { exact: true });
  await password.fill('wrong');
  await page.getByRole('button', { name: 'Hiện mật khẩu' }).click();
  await expect(password).toHaveAttribute('type', 'text');
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('không chính xác');
  expect(session.protectedPaths).toEqual([]);
  await password.fill('test-only');
  await password.press('Enter');
  await expect(page).toHaveURL('/san-pham?filter=Pump');
  await expect(qrButton(page, pump)).toBeVisible();
  await page.reload();
  await expect(qrButton(page, pump)).toBeVisible();
  await page.goto('/dang-nhap');
  await expect(page).toHaveURL('/');
  await expect(page.getByText('Không thể tải số liệu vận hành')).toBeVisible();
  await expect(page.getByText('Dữ liệu khung (Preview)')).toHaveCount(0);
  await page.getByRole('button', { name: 'Đăng xuất' }).click();
  await expect(loginHeading(page)).toBeVisible();
  expect(session.signedIn).toBe(false);
  await page.goBack();
  await expect(loginHeading(page)).toBeVisible();
});

test('a protected API returning 401 closes the console', async ({ page }) => {
  const session = await mockAdmin(page, true);
  await page.goto('/san-pham');
  await qrButton(page, bag).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  session.signedIn = false;
  await page.getByRole('button', { name: 'Tải lại', exact: true }).click();
  await expect(loginHeading(page)).toBeVisible();
  await expect(page.getByRole('alert')).toContainText('hết hạn');
  await expect(page.locator('aside, canvas, table')).toHaveCount(0);
});

async function decodeDownload(page, product) {
  await qrButton(page, product).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.locator('canvas')).toHaveCount(1);
  const download = page.waitForEvent('download');
  await dialog.getByRole('button', { name: /PNG/ }).click();
  const image = await download;
  expect(image.suggestedFilename()).toBe('QR-' + product.sku + '.png');
  const { data, width, height } = PNG.sync.read(await readFile(await image.path()));
  const qr = jsQR(new Uint8ClampedArray(data), width, height);
  expect(qr?.data).toBe(store + '/qr/' + product.id);
  await expect(dialog.getByRole('link')).toHaveAttribute('href', qr.data);
  await page.keyboard.press('Escape');
  return qr.data;
}

test('one decodable PNG per product, stable across views, new slug and public scan', async ({ page, browser }, info) => {
  await mockAdmin(page, true);
  await page.goto('/san-pham?filter=Combo');
  await expect(qrButton(page, bag)).toBeVisible();
  await page.screenshot({ path: info.outputPath('products.png'), fullPage: true, animations: 'disabled' });
  await expect(page.getByRole('row').filter({ hasText: hidden.sku }).getByText('Mã QR')).toBeDisabled();
  const url = await decodeDownload(page, bag);
  await decodeDownload(page, pump);
  const comboUrl = await decodeDownload(page, combo);
  await page.goto('/combo');
  expect(await decodeDownload(page, combo)).toBe(comboUrl);
  await page.goto('/san-pham');
  await qrButton(page, bag).click();
  await page.screenshot({ path: info.outputPath('qr.png') });
  await page.setViewportSize({ width: 375, height: 740 });
  await page.screenshot({ path: info.outputPath('mobile-qr.png'), animations: 'disabled' });

  const customer = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const renamed = { ...bag, slug: 'tui-kich-thuoc-moi' };
  await customer.route(/^https?:\/\/(?!127\.0\.0\.1:)/, (route) => route.abort());
  await customer.route(store + '/api/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/products') return route.fulfill({ json: { items: [renamed] } });
    if (path === '/api/products/' + renamed.slug) return route.fulfill({ json: renamed });
    return route.fulfill({ status: 404, json: {} });
  });
  await customer.goto(url);
  await expect(customer).toHaveURL(store + '/san-pham/' + renamed.slug);
  await expect(customer.getByRole('heading', { name: bag.name })).toBeVisible();
  await expect(customer.getByRole('button', { name: 'Thêm vào giỏ', exact: true })).toBeEnabled();
  await customer.goto(store + '/qr/hidden');
  await expect(customer.getByText('Sản phẩm không còn hiển thị')).toBeVisible();
  await customer.route(store + '/api/products', (route) => route.abort());
  await customer.goto(url);
  await expect(customer.getByText('Chưa thể mở trang sản phẩm')).toBeVisible();
  await customer.unroute(store + '/api/products');
  await customer.getByRole('button', { name: 'Thử lại' }).click();
  await expect(customer).toHaveURL(store + '/san-pham/' + renamed.slug);
  await customer.close();
});
