import { test as base, expect, type Request } from '@playwright/test';
import { appendFileSync } from 'node:fs';

/**
 * Общий `test` всех спеков: картинки хранилища Supabase по умолчанию не
 * качаются (доводка задачи 35, п. 3). Бесплатный план Supabase считает
 * отданные из хранилища байты (Cached Egress), и e2e съел его целиком:
 * кадры героя и фото вещей на каждой странице каждого прогона.
 *
 * Отклоняются только **чтения** (`GET`/`HEAD`) из
 * `*.supabase.co/storage/v1/object/**` и `/storage/v1/render/**` — и
 * напрямую, и через оптимизатор `/_next/image?url=…`. Загрузка фото формы
 * (`PUT`/`POST` по подписанной ссылке) идёт как есть: это не отдача.
 *
 * Картинки нужны — `test.use({ storageImages: true })`. С `E2E_SHOTS`
 * они включены всем: снимки без фотографий бессмысленны.
 *
 * `E2E_STORAGE_LOG=<файл>` — каждый запрос к хранилищу строкой в файл
 * («blocked» / «allowed»): проверка, что после прогона их почти нет.
 */

const READS = new Set(['GET', 'HEAD']);

/**
 * Адрес картинки хранилища — прямой или через `/_next/image?url=…`.
 * Регулярное выражение, а не функция: функцию Playwright проверяет в
 * процессе теста и ради этого задерживает **каждый** запрос страницы — в
 * профиле экшен «Убрать из корзины» не успевал уйти до перезагрузки.
 * Выражение проверяет сам драйвер, прочие запросы идут без задержки.
 */
export const STORAGE_READ =
    /^https:\/\/[^/]+\.supabase\.co\/storage\/v1\/(?:object|render)\/|\/_next\/image\?(?:[^#]*&)?url=https?%3A%2F%2F[^&#]+\.supabase\.co%2Fstorage%2Fv1%2F(?:object|render)%2F/;

function log(request: Request, verdict: 'blocked' | 'allowed') {
    const file = process.env.E2E_STORAGE_LOG;
    if (!file) return;
    appendFileSync(
        file,
        `${verdict}\t${request.method()}\t${request.url()}\n`,
        'utf8'
    );
}

export const test = base.extend<{
    storageImages: boolean;
    blockStorage: void;
}>({
    storageImages: [Boolean(process.env.E2E_SHOTS), { option: true }],
    blockStorage: [
        async ({ context, storageImages }, use) => {
            await context.route(STORAGE_READ, async route => {
                const request = route.request();
                if (!storageImages && READS.has(request.method())) {
                    log(request, 'blocked');
                    await route.abort('blockedbyclient');
                    return;
                }
                log(request, 'allowed');
                await route.continue();
            });
            await use();
        },
        { auto: true },
    ],
});

export { expect };
