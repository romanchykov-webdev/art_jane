import type { Page } from '@playwright/test';

/**
 * Снимки экранов под входом для отчёта окна — только когда задан
 * `E2E_SHOTS` (каталог для снимков). В обычном прогоне и в CI ничего не
 * делает. Снимает всю страницу на ширине `width`, высота окна — как у
 * настольного экрана и телефона.
 */
export const SHOT_WIDTHS = [1440, 390] as const;

export async function shot(page: Page, name: string, width: number) {
    const dir = process.env.E2E_SHOTS;
    if (!dir) return;
    await page.screenshot({
        path: `${dir}/${name}-${width}.png`,
        fullPage: true,
    });
}

export async function setWidth(page: Page, width: number) {
    await page.setViewportSize({ width, height: width < 640 ? 844 : 900 });
}
