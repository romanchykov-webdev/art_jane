import { NotFoundView } from '@/components/shared/not-found-view';
import { SiteFooter } from '@/components/shared/site-footer';
import { routing } from '@/i18n/routing';
import { fontVariables } from '@/lib/fonts';
import type { Metadata } from 'next';
import { NextIntlClientProvider } from 'next-intl';
import './globals.css';

/**
 * 404 для запросов, у которых нет языка: адрес, не прошедший через proxy
 * (`/api/unknown`, `/unknown.txt`), или незнакомый язык, отвергнутый в
 * `[locale]/layout.tsx`. Next рендерит её в обход layout, поэтому стили и
 * шрифты подключаются здесь заново, а язык — по умолчанию.
 *
 * Включается флагом `experimental.globalNotFound` в `next.config.ts`.
 */
export const metadata: Metadata = {
    title: '404 | Jane Art',
};

export default function GlobalNotFound() {
    return (
        <html
            lang={routing.defaultLocale}
            className={`${fontVariables} scroll-smooth`}
        >
            <body className="font-sans antialiased bg-background text-foreground min-h-screen flex flex-col">
                <NextIntlClientProvider locale={routing.defaultLocale}>
                    <main className="grow flex flex-col">
                        <NotFoundView variant="page" />
                    </main>
                    <SiteFooter />
                </NextIntlClientProvider>
            </body>
        </html>
    );
}
