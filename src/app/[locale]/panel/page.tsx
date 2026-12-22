import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';

import { PanelItemsView } from '@/components/panel/panel-items-view';
import { requireAdmin, viewerIsAdmin } from '@/lib/admin';
import { loadPanelItems } from '@/lib/panel-query';
import { prisma } from '@/lib/prisma';

export const dynamic = 'force-dynamic';

/**
 * Заголовок вкладки и `noindex` — только владельцу: по адресу панели
 * всякий другой получает обычную 404 сайта, и её заголовок не должен
 * выдавать, что здесь что-то есть.
 */
export async function generateMetadata(): Promise<Metadata> {
    if (!(await viewerIsAdmin())) return {};
    const t = await getTranslations('panel.metadata');
    return {
        title: t('title'),
        robots: { index: false, follow: false },
    };
}

/** «Вещи» — первый раздел панели (задача 34, лист `b40`). */
export default async function PanelItemsPage() {
    await requireAdmin();

    const { categories, items } = await loadPanelItems(prisma);

    return (
        <PanelItemsView
            categories={categories}
            items={items}
            now={new Date()}
        />
    );
}
