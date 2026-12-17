import fs from 'node:fs';
import path from 'node:path';
import puppeteer from 'puppeteer-core';

const CHROME_CANDIDATES = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
];

const executablePath = CHROME_CANDIDATES.find((p) => fs.existsSync(p));
if (!executablePath) {
  throw new Error('No system Chrome/Edge executable found.');
}

const outDir = path.join(process.cwd(), 'docs', 'verification');
fs.mkdirSync(outDir, { recursive: true });

const routes = [
  { name: 'home', path: '/' },
  { name: 'dashboard', path: '/dashboard' },
  { name: 'marketplace', path: '/marketplace' },
  { name: 'provider', path: '/provider' },
  { name: 'docs', path: '/docs' },
  { name: 'add-funds', path: '/add-funds' },
];

const viewports = [
  { width: 360, height: 800 },
  { width: 390, height: 844 },
];

const browser = await puppeteer.launch({
  executablePath,
  headless: 'new',
  args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-gpu'],
});

const report = [];
try {
  const page = await browser.newPage();

  for (const r of routes) {
    for (const vp of viewports) {
      await page.setViewport({ width: vp.width, height: vp.height, isMobile: true, hasTouch: true });
      await page.goto(`http://localhost:3000${r.path}`, { waitUntil: 'networkidle2', timeout: 20000 });
      await new Promise((res) => setTimeout(res, 400));

      const metrics = await page.evaluate(() => {
        const docEl = document.documentElement;
        const body = document.body;
        const scrollWidth = Math.max(docEl.scrollWidth, body ? body.scrollWidth : 0);
        const innerWidth = window.innerWidth;
        const brandEl = document.querySelector('header a span');
        const brandRect = brandEl ? brandEl.getBoundingClientRect() : null;
        return {
          scrollWidth,
          innerWidth,
          overflowPx: Math.max(0, scrollWidth - innerWidth),
          brandText: brandEl ? brandEl.textContent?.trim() : null,
          brandWidth: brandRect ? Math.round(brandRect.width) : null,
          brandHeight: brandRect ? Math.round(brandRect.height) : null,
        };
      });

      const filePath = path.join(outDir, `${r.name}-${vp.width}.png`);
      await page.screenshot({ path: filePath, fullPage: false });
      report.push({
        route: r.path,
        viewport: `${vp.width}x${vp.height}`,
        ...metrics,
        screenshot: `docs/verification/${r.name}-${vp.width}.png`,
      });
    }
  }

  // Test Connect Wallet modal graceful fallback on / at 390x844
  await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  await page.goto('http://localhost:3000/', { waitUntil: 'networkidle2', timeout: 20000 });
  const clicked = await page.evaluate(() => {
    const btns = Array.from(document.querySelectorAll('button'));
    const cw = btns.find((b) => (b.textContent || '').includes('Connect Wallet'));
    if (cw) {
      cw.click();
      return true;
    }
    return false;
  });
  await new Promise((res) => setTimeout(res, 400));
  const modalInfo = await page.evaluate(() => {
    const text = document.body.innerText || '';
    return {
      hasConnectModal: text.includes('MetaMask') || text.includes('Connect Wallet'),
      hasGracefulWcNotice: text.includes('WalletConnect mobile QR is not enabled yet'),
    };
  });
  await page.screenshot({ path: path.join(outDir, 'wallet-modal-390.png'), fullPage: false });
  console.log('WALLET_MODAL:', JSON.stringify({ clicked, ...modalInfo, screenshot: 'docs/verification/wallet-modal-390.png' }));
} finally {
  await browser.close();
}

console.log('MOBILE_REPORT:', JSON.stringify(report, null, 2));
