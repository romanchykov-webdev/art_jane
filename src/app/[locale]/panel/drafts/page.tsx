import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';

import { PanelDraftsView } from '@/components/panel/panel-drafts-view';
import { requireAdmin, viewerIsAdmin } from '@/lib/admin';
import { loadDrafts } from '@/lib/panel-draft-service';
import { prisma } from '@/lib/prisma';

export const dynamic = 'force-dynamic';

/** Заголовок и `noindex` — только владельцу, как у «Вещей». */
export async function generateMetadata(): Promise<Metadata> {
    if (!(await viewerIsAdmin())) return {};
    const t = await getTranslations('panel.metadata');
    return {
        title: t('drafts'),
        robots: { index: false, follow: false },
    };
}

/** «Черновики» — раздел панели (задача 37, лист `b42`). */
export default async function PanelDraftsPage() {
    await requireAdmin();
    const drafts = await loadDrafts(prisma);
    return <PanelDraftsView drafts={drafts} />;
}
