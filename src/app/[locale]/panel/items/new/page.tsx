import { randomUUID } from 'node:crypto';

import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';

import { ItemForm } from '@/components/panel/item-form/item-form';
import { ItemPage } from '@/components/panel/item-form/item-page';
import { requireAdmin, viewerIsAdmin } from '@/lib/admin';
import { emptyItemForm } from '@/lib/panel-item-form';
import { loadFormOptions } from '@/lib/panel-item-service';
import { prisma } from '@/lib/prisma';

export const dynamic = 'force-dynamic';

/** Заголовок и `noindex` — только владельцу, как у «Вещей». */
export async function generateMetadata(): Promise<Metadata> {
    if (!(await viewerIsAdmin())) return {};
    const t = await getTranslations('panel.metadata');
    return {
        title: t('newItem'),
        robots: { index: false, follow: false },
    };
}

/**
 * Новая вещь (задача 35, лист `b41`). Её id заводится здесь, при открытии
 * формы: фото грузятся в `shop/<id>/` раньше, чем вещь появится в базе.
 */
export default async function NewItemPage() {
    await requireAdmin();

    const [t, options] = await Promise.all([
        getTranslations('panel.form'),
        loadFormOptions(prisma),
    ]);

    return (
        <ItemPage title={t('titleNew')}>
            <ItemForm
                mode="new"
                itemId={randomUUID()}
                initial={emptyItemForm()}
                options={options}
            />
        </ItemPage>
    );
}
