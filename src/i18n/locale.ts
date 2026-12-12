import { hasLocale, type Locale } from 'next-intl';
import { notFound } from 'next/navigation';
import { routing } from './routing';

/**
 * Язык из адреса — только через эту проверку, если он идёт дальше:
 * в `redirect`, в запрос, в ссылку наружу.
 *
 * Layout отвечает 404 на незнакомый язык, но страница рендерится
 * параллельно с ним и успевает положить перенаправление в ответ: на
 * `/%2F%2Fevil.com/checkout` в теле оказывался `NEXT_REDIRECT` на
 * `/%2F%2Fevil.com`. Проверка в самой странице обрывает рендер раньше —
 * незнакомый язык получает 404, а не перенаправление.
 */
export function requireLocale(value: string): Locale {
    if (!hasLocale(routing.locales, value)) {
        notFound();
    }
    return value;
}
