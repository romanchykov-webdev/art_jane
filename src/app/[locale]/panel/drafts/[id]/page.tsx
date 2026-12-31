import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { cache } from 'react';

import { DraftAside } from '@/components/panel/item-form/draft-aside';
import { ItemForm } from '@/components/panel/item-form/item-form';
import { ItemPage } from '@/components/panel/item-form/item-page';
import { requireAdmin, viewerIsAdmin } from '@/lib/admin';
import { isItemId } from '@/lib/item-photos';
import { loadDraftForEdit } from '@/lib/panel-draft-service';
import { draftToForm } from '@/lib/panel-drafts';
import { itemStorage } from '@/lib/item-storage';
import { loadFormOptions, spinBytes } from '@/lib/panel-item-service';
import { prisma } from '@/lib/prisma';

export const dynamic = 'force-dynamic';

interface Props {
    params: Promise<{ locale: string; id: string }>;
}

const loadDraft = cache((id: string) =>
    isItemId(id) ? loadDraftForEdit(prisma, id) : null
);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
    if (!(await viewerIsAdmin())) return {};
    const { id } = await params;
    const draft = await loadDraft(id);
    if (!draft) return {};
    const t = await getTranslations('panel');
    return {
        title: t('metadata.editItem', {
            title: draft.title ?? t('form.noTitle'),
        }),
        robots: { index: false, follow: false },
    };
}

/**
 * Черновик (задача 37, листы `b41`, `b42`): та же форма, что у новой вещи,
 * — «Опубликовать» (с окном «Опубликовать вещь?») и «Сохранить
 * черновиком»; справа — «Удалить черновик». Чужой id, опубликованный или
 * удалённый черновик — 404.
 */
export default async function DraftPage({ params }: Props) {
    await requireAdmin();
    const { id } = await params;

    const [draft, options, t] = await Promise.all([
        loadDraft(id),
        loadFormOptions(prisma),
        getTranslations('panel.form'),
    ]);
    if (!draft) notFound();
    const title = draft.title ?? t('noTitle');
    const initial = draftToForm(draft);
    // Вес съёмки — для строки «Съёмка на месте: …, … МБ» (задача 39).
    const bytes = initial.spin
        ? await spinBytes(itemStorage(), initial.spin.folder)
        : null;

    return (
        <ItemPage
            title={title}
            aside={<DraftAside itemId={draft.id} title={title} />}
        >
            <ItemForm
                // Сохранённое с сервера форма берёт сама — без пересборки,
                // чтобы не потерять изменённое после «Сохранить».
                mode="draft"
                itemId={draft.id}
                initial={initial}
                spinBytes={bytes}
                options={options}
            />
        </ItemPage>
    );
}
