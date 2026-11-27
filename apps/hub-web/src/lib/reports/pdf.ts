/**
 * R-1 — توليد PDF خادمياً: Chromium حقيقي يطبع قالب HTML (pdfTemplate)
 * إلى PDF — الطريق الوحيد الذي يشكّل العربية واتجاه RTL بسلامة.
 * مسار المتصفح من البيئة (CHROMIUM_PATH) وإلا مسار Chromium النظامي في
 * حاوية الإنتاج (يُثبَّت في Dockerfile). أي فشل هنا يظهر خطأً صريحاً في
 * المسار المستدعي — لا بديل صامت بنص مكسور.
 */
export async function renderHtmlToPdf(html: string): Promise<Buffer> {
  // @ts-ignore — puppeteer-core تُثبَّت في بيئة الإنتاج (Dockerfile) فقط
  const puppeteer = (await import('puppeteer-core')).default as any;
  const executablePath =
    process.env.CHROMIUM_PATH ||
    process.env.PUPPETEER_EXECUTABLE_PATH ||
    '/usr/bin/chromium-browser';
  const browser = await puppeteer.launch({
    executablePath,
    headless: true,
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage',
      '--disable-gpu',
      '--font-render-hinting=none',
    ],
  });
  try {
    const page = await browser.newPage();
    await page.setContent(html, { waitUntil: 'networkidle0', timeout: 30_000 });
    const pdf = await page.pdf({
      format: 'A4',
      printBackground: true,
      displayHeaderFooter: true,
      headerTemplate: '<span></span>',
      footerTemplate:
        '<div style="width:100%;text-align:center;font-size:8px;color:#7a8a85;">' +
        '<span class="pageNumber"></span> / <span class="totalPages"></span></div>',
      margin: { top: '14mm', bottom: '16mm', left: '12mm', right: '12mm' },
    });
    return Buffer.from(pdf);
  } finally {
    await browser.close();
  }
}

/** جلب شعار الشركة وتضمينه data URI — عند أي فشل يُحذف الشعار بصمت (النص يبقى) */
export async function fetchLogoDataUri(logoUrl: string | null | undefined): Promise<string | null> {
  if (!logoUrl || !/^https?:\/\//i.test(logoUrl)) return null;
  try {
    const res = await fetch(logoUrl, { signal: AbortSignal.timeout(5000) });
    if (!res.ok) return null;
    const type = res.headers.get('content-type') || 'image/png';
    if (!type.startsWith('image/')) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > 2_000_000) return null;
    return `data:${type};base64,${buf.toString('base64')}`;
  } catch {
    return null;
  }
}
