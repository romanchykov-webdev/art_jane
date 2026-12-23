import { notFound } from 'next/navigation';

import { prisma } from '@/lib/prisma';
import { isScheduledSlug } from '@/lib/storefront-queries';

interface ProductLayoutProps {
    children: React.ReactNode;
    params: Promise<{ locale: string; slug: string }>;
}

/**
 * Вещь ещё не вышла (задача 36) — «Страницы нет», а не «Вещи больше нет»
 * (решение владельца 23 декабря). `notFound()` отсюда, из layout, ловит
 * граница родителя — `[locale]/not-found.tsx` с общей заглушкой:
 * `not-found.tsx` этого сегмента layout оборачивает, а не наоборот.
 * Адреса, которого нет совсем, `page.tsx` отдаёт своей заглушке вещи.
 */
export default async function ProductLayout({
    children,
    params,
}: ProductLayoutProps) {
    const { slug } = await params;
    if (await isScheduledSlug(prisma, slug, new Date())) notFound();
    return children;
}
