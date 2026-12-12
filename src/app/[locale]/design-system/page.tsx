import { DesignSystemSample } from '@/components/design-system/design-system-sample';
import { requireLocale } from '@/i18n/locale';
import type { Metadata } from 'next';
import { setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';

/**
 * Страница-образец дизайн-системы — внутренний инструмент для сверки кода
 * с листом b0 борда: все токены и базовые элементы с подписями, обе темы.
 *
 * Покупатели её не видят: ссылок с сайта нет, поисковикам закрыта, а на
 * боевом сайте (`VERCEL_ENV=production`) отвечает 404. Надписи — без
 * словаря: это инструмент, а не экран. Убрать к запуску — пункт в
 * чек-листе запуска `docs/ROADMAP.md`.
 */
export const metadata: Metadata = {
    title: 'Дизайн-система | Jane Art',
    robots: { index: false, follow: false },
};

export default async function DesignSystemPage({
    params,
}: {
    params: Promise<{ locale: string }>;
}) {
    if (process.env.VERCEL_ENV === 'production') {
        notFound();
    }

    const locale = requireLocale((await params).locale);
    setRequestLocale(locale);

    return <DesignSystemSample />;
}
