import { hasLocale } from 'next-intl';
import { getRequestConfig } from 'next-intl/server';
import { routing } from './routing';

/**
 * Настройка `next-intl` для каждого запроса: язык и словарь.
 *
 * `requestLocale` — значение сегмента `[locale]`. В `next-intl` 4 он помечен
 * устаревшим в пользу `next/root-params`, но в Next 16.2 тот доступен только
 * за экспериментальным флагом `experimental.rootParams`, которого нет в
 * документации Next. Переедем, когда `next/root-params` станет штатным.
 *
 * Незнакомый язык здесь подменяется языком по умолчанию: адрес с ним до
 * страницы всё равно не дойдёт — `[locale]/layout.tsx` ответит 404.
 */
export default getRequestConfig(async ({ requestLocale }) => {
    const requested = await requestLocale;
    const locale = hasLocale(routing.locales, requested)
        ? requested
        : routing.defaultLocale;

    return {
        locale,
        messages: (await import(`../../messages/${locale}.json`)).default,
    };
});
