import { getTranslations } from 'next-intl/server';

import { Link } from '@/i18n/navigation';
import { cn } from '@/lib/utils';

/**
 * Полоса навигации «О художнице» и «Документов» (листы `b49`, `b50`,
 * задача 33) — плёнка, единственное стекло вверху страницы. Логотип — на
 * главную, «Каталог», «О художнице» и ghost «Свой заказ» — к блоку
 * «Нарисует под вас».
 *
 * Глобальной шапки нет: у каждой страницы своя, в одном стиле (решение
 * 24 сентября). Значков корзины и избранного здесь нет — как на листах
 * (решение владельца 20 декабря); на телефоне их дают плавающие кнопки.
 * Ниже 640 остаются логотип и «Свой заказ».
 */
export async function PageNav({ current }: { current?: 'about' }) {
    const t = await getTranslations('common.pageNav');

    const link = (active: boolean) =>
        cn(
            'inline-flex h-11 items-center rounded-pill text-[13.5px] tracking-[0.04em] outline-none transition-colors duration-150 focus-visible:underline focus-visible:underline-offset-4 max-sm:hidden',
            active ? 'font-semibold text-t-1' : 'text-t-2 hover:text-t-1'
        );

    return (
        <nav
            aria-label={t('label')}
            className="glass glass--film flex h-15 items-center justify-between gap-4 pr-2 pl-6.5 max-sm:h-13 max-sm:pr-1.5 max-sm:pl-4.5"
        >
            <Link
                href="/"
                className="font-jane text-[22px] leading-none tracking-[0.1em] text-t-1 uppercase outline-none focus-visible:underline focus-visible:underline-offset-4 max-sm:text-lg"
            >
                Jane Art
            </Link>
            <div className="flex items-center gap-5.5">
                <Link href="/shop" className={link(false)}>
                    {t('shop')}
                </Link>
                <Link
                    href="/about"
                    aria-current={current === 'about' ? 'page' : undefined}
                    className={link(current === 'about')}
                >
                    {t('about')}
                </Link>
                <Link
                    href="/about#custom"
                    className="ds-btn ds-btn--ghost max-sm:px-4"
                >
                    {t('custom')}
                </Link>
            </div>
        </nav>
    );
}
