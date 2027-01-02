import { getTranslations } from 'next-intl/server';

import { LeaveGuardProvider } from '@/components/panel/leave-guard';
import { PanelNav } from '@/components/panel/panel-nav';
import { requireAdmin } from '@/lib/admin';
import { countDrafts } from '@/lib/panel-draft-service';
import { prisma } from '@/lib/prisma';

/**
 * Оболочка панели владельца (задача 34, листы `b40`, `b43`): «Jane Art»,
 * пилюля «панель» и разделы текстом с янтарной чертой под активным и
 * счётчиком. Шапка уезжает при прокрутке — пришпилена только полоса
 * раздела. Разделы появляются со своими задачами: ссылка на несделанный
 * вела бы в 404, поэтому сейчас в ряду «Вещи» и «Черновики» (задача 37).
 * `LeaveGuardProvider` — «Уйти без сохранения?» для форм панели.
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

    const [t, itemCount, draftCount] = await Promise.all([
        getTranslations('panel.shell'),
        prisma.product.count(),
        countDrafts(prisma),
    ]);

    return (
        <LeaveGuardProvider>
            <div data-panel-shell className="flex grow flex-col">
                <header className="mx-auto w-full max-w-screen-2xl px-4 pt-7 md:px-8 lg:px-12">
                    <div className="flex items-center gap-4.5 max-lg:flex-wrap max-lg:gap-3">
                        <span className="font-jane text-[21px] leading-[normal] tracking-[0.14em] text-t-1 uppercase">
                            Jane Art
                        </span>
                        <span className="inline-flex h-5.5 items-center rounded-pill border border-acc/32 bg-acc/15 px-2.25 text-[10px] font-bold tracking-[0.12em] text-acc-text uppercase">
                            {t('kind')}
                        </span>
                        <PanelNav
                            itemCount={itemCount}
                            draftCount={draftCount}
                        />
                    </div>
                </header>
                {children}
            </div>
        </LeaveGuardProvider>
    );
}
