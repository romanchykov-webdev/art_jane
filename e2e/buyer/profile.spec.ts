import { expect, test } from '@playwright/test';

import { BUYER_NAME } from '../buyer-user';
import { SHOT_WIDTHS, setWidth, shot } from './shots';

/**
 * Профиль под входом (задача 24). Гость на профиле — в smoke, здесь не
 * повторяется. «SIGN OUT» не нажимаем: выход гасит сессию, общую для всех
 * спеков проекта `buyer`.
 */
test('профиль: имя, три вкладки, выступ под выбранной, выход виден', async ({
    page,
}) => {
    await page.goto('/ru/profile');
    await expect(page).toHaveURL('/ru/profile');

    await expect(
        page.getByRole('heading', { level: 1, name: BUYER_NAME })
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'SIGN OUT' })).toBeVisible();

    const tablist = page.getByRole('tablist');
    const tabs = tablist.getByRole('tab');
    await expect(tabs).toHaveCount(3);

    // Выступ — отдельный слой `.ds-seg-ink` (`ui/tabs.tsx`): после
    // переезда он совпадает с выбранной вкладкой по месту и размеру.
    const inkMismatch = () =>
        tablist.evaluate(list => {
            const ink = list.querySelector('.ds-seg-ink')!;
            const active = list.querySelector(
                '[role="tab"][data-state="active"]'
            )!;
            const a = ink.getBoundingClientRect();
            const b = active.getBoundingClientRect();
            return Math.max(
                Math.abs(a.x - b.x),
                Math.abs(a.y - b.y),
                Math.abs(a.width - b.width),
                Math.abs(a.height - b.height)
            );
        });

    // На 1440 вкладки в строку, на 390 — столбиком: выступ ездит и так, и так.
    for (const width of SHOT_WIDTHS) {
        await setWidth(page, width);

        for (let i = 0; i < 3; i++) {
            const tab = tabs.nth(i);
            await tab.click();
            await expect(tab).toHaveAttribute('aria-selected', 'true');
            await expect(tablist).toHaveAttribute('data-ink', '');
            await expect.poll(inkMismatch).toBeLessThan(1);
            await shot(page, `profile-tab${i + 1}`, width);
        }
    }
});
