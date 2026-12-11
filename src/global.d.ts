import type { routing } from '@/i18n/routing';
import type messages from '../messages/ru.json';

/**
 * Типы для `next-intl`: опечатка в ключе словаря, отсутствующий ключ или
 * незнакомый язык ловятся `tsc` (`npm run check`), а не на живой странице.
 *
 * Образец — русский словарь: остальные языки обязаны повторять его ключи.
 */
declare module 'next-intl' {
    interface AppConfig {
        Locale: (typeof routing.locales)[number];
        Messages: typeof messages;
    }
}
