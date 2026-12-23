import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { hasLocale } from 'next-intl';
import { getTranslations } from 'next-intl/server';
import { cache } from 'react';

import { ItemAside } from '@/components/panel/item-form/item-aside';
import { ItemForm } from '@/components/panel/item-form/item-form';
import { ItemPage } from '@/components/panel/item-form/item-page';
import { getPathname } from '@/i18n/navigation';
import { routing } from '@/i18n/routing';
import { requireAdmin, viewerIsAdmin } from '@/lib/admin';
import { isItemId } from '@/lib/item-photos';
import {
    loadFormOptions,
    loadItemForEdit,
    loadItemState,
} from '@/lib/panel-item-service';
import { prisma } from '@/lib/prisma';
import { isReleased } from '@/lib/released';
import { utcToRomeWall } from '@/lib/rome-time';

export const dynamic = 'force-dynamic';

interface Props {
    params: Promise<{ locale: string; id: string }>;
}

const loadItem = cache((id: string) =>
    isItemId(id) ? loadItemForEdit(prisma, id) : null
);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
    if (!(await viewerIsAdmin())) return {};
    const { id } = await params;
    const item = await loadItem(id);
    if (!item) return {};
    const t = await getTranslations('panel.metadata');
    return {
        title: t('editItem', { title: item.title }),
        robots: { index: false, follow: false },
    };
}

/**
 * Правка вещи (задача 35, лист `b41`): та же форма, справа — «Состояние»,
 * «Продажа вне сайта» и «Удалить вещь». Чужой или удалённый id — 404.
 */
export default async function EditItemPage({ params }: Props) {
    await requireAdmin();
    const { locale, id } = await params;

    const item = await loadItem(id);
    if (!item) notFound();

    const now = new Date();
    const [info, options, origin] = await Promise.all([
        loadItemState(prisma, id, now),
        loadFormOptions(prisma),
        requestOrigin(),
    ]);
    if (!info) notFound();
    // Отложенная (задача 36): в форме — «Отложить до даты» с её датой по Риму.
    const released = isReleased(item, now);

    const storefrontUrl =
        origin +
        getPathname({
            href: `/product/${info.slug}`,
            locale: hasLocale(routing.locales, locale)
                ? locale
                : routing.defaultLocale,
        });

    return (
        <ItemPage
            title={item.title}
            aside={
                <ItemAside
                    itemId={id}
                    title={item.title}
                    info={info}
                    storefrontUrl={storefrontUrl}
                    now={now}
                />
            }
        >
            <ItemForm
                // Сохранённое с сервера сбрасывает форму: в полях — то,
                // что теперь в базе.
                key={`${item.title}|${item.price}|${item.thumbnailFront}|${item.thumbnailBack}|${item.publishedAt.toISOString()}`}
                mode="edit"
                itemId={id}
                released={released}
                initial={{
                    front: item.thumbnailFront,
                    back: item.thumbnailBack,
                    title: item.title,
                    category: { kind: 'existing', id: item.categoryId },
                    size: item.size,
                    price: euros(item.price),
                    materials: item.materials ?? '',
                    description: item.description,
                    publish: released ? 'now' : 'later',
                    releaseAt: released ? '' : utcToRomeWall(item.publishedAt),
                }}
                options={options}
            />
        </ItemPage>
    );
}

/** Центы — строкой в евро, как их ввёл бы владелец: 15000 → «150», 15050 → «150,50». */
function euros(cents: number): string {
    const whole = Math.trunc(cents / 100);
    const rest = cents % 100;
    return rest === 0
        ? String(whole)
        : `${whole},${String(rest).padStart(2, '0')}`;
}

/**
 * Адрес сайта по запросу: на продакшене — его домен, на превью — превью.
 * Ссылка «Скопировать» ведёт туда же, где открыта панель.
 */
async function requestOrigin(): Promise<string> {
    const list = await headers();
    const host = list.get('x-forwarded-host') ?? list.get('host') ?? '';
    const proto =
        list.get('x-forwarded-proto') ??
        (host.startsWith('localhost') ? 'http' : 'https');
    return `${proto}://${host}`;
}
