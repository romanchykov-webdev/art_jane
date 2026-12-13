import type { Page } from '@playwright/test';

/**
 * Снимки витрины для сверки с `b31`–`b33` (задача 25) — только при
 * `E2E_SHOTS`, как `e2e/buyer/shots.ts`. Три ширины проверки и обе темы:
 * тёмная до К10 включается только классом `.dark` на `<html>` — та же
 * эмуляция, что на странице-образце.
 */
export const STOREFRONT_WIDTHS = [1440, 834, 390] as const;
export const THEMES = ['light', 'dark'] as const;

export const shotsEnabled = () => Boolean(process.env.E2E_SHOTS);

export async function setWidth(page: Page, width: number) {
    await page.setViewportSize({ width, height: width < 640 ? 844 : 900 });
}

export async function setTheme(page: Page, theme: (typeof THEMES)[number]) {
    await page.evaluate(dark => {
        document.documentElement.classList.toggle('dark', dark);
    }, theme === 'dark');
}

/** Снимок окна (`full: false`) или всей страницы. */
export async function storefrontShot(
    page: Page,
    name: string,
    { full = true }: { full?: boolean } = {}
) {
    const dir = process.env.E2E_SHOTS;
    if (!dir) return;
    // Картинки next/image грузятся лениво — дождаться, пока все дойдут.
    await page.waitForLoadState('networkidle');
    // Переходы цвета (150–250 мс) после смены темы и плавная прокрутка
    // страницы — дождаться, пока улягутся, иначе снимок ловит середину.
    await page.waitForTimeout(600);
    await page.screenshot({ path: `${dir}/${name}.png`, fullPage: full });
}
