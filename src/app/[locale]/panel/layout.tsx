import { getTranslations } from 'next-intl/server';

import { Link } from '@/i18n/navigation';
import { requireAdmin } from '@/lib/admin';
import { prisma } from '@/lib/prisma';

/**
 * Оболочка панели владельца (задача 34, листы `b40`, `b43`): «Jane Art»,
 * пилюля «панель» и разделы текстом с янтарной чертой под активным и
 * счётчиком. Шапка уезжает при прокрутке — пришпилена только полоса
 * раздела. Разделы появляются со своими задачами: ссылка на несделанный
 * вела бы в 404, поэтому сейчас в ряду только «Вещи».
 *
 * Замок — здесь и в каждой странице (`requireAdmin`): не владельцу —
 * обычная «Страницы нет». `data-panel-shell` прячет футер и плавающие
 * кнопки витрины (`globals.css`): только когда панель действительно
 * открылась, а не на 404 по её адресу.
 */
export default async function PanelLayout({
    children,
}: {
    children: React.ReactNode;
}) {
    await requireAdmin();

    const [t, itemCount] = await Promise.all([
        getTranslations('panel.shell'),
        prisma.product.count(),
    ]);

    return (
        <div data-panel-shell className="flex grow flex-col">
            <header className="mx-auto w-full max-w-screen-2xl px-4 pt-7 md:px-8 lg:px-12">
                <div className="flex items-center gap-4.5 max-lg:flex-wrap max-lg:gap-3">
                    <span className="font-jane text-[21px] tracking-[0.14em] text-t-1 uppercase">
                        Jane Art
                    </span>
                    <span className="inline-flex h-5.5 items-center rounded-pill border border-acc/32 bg-acc/15 px-2.25 text-[10px] font-bold tracking-[0.12em] text-acc-text uppercase">
                        {t('kind')}
                    </span>
                    <nav
                        aria-label={t('sections')}
                        className="no-scrollbar ml-auto flex items-center gap-6.5 overflow-x-auto max-lg:ml-0 max-lg:w-full max-lg:gap-5"
                    >
                        <Link
                            href="/panel"
                            aria-current="page"
                            className="relative inline-flex flex-none items-center gap-1.75 px-px py-1.75 text-[12.5px] font-semibold tracking-[0.1em] text-t-1 uppercase outline-none after:absolute after:inset-x-0 after:-bottom-px after:h-0.5 after:rounded-xs after:bg-acc focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-acc"
                        >
                            {t('items')}
                            <span className="num text-[11px] font-normal text-acc-text">
                                {itemCount}
                            </span>
                        </Link>
                    </nav>
                </div>
            </header>
            {children}
        </div>
    );
}
