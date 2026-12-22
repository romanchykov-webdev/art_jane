import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { cache } from 'react';

import { isAdmin } from '@/lib/admin-role';
import { auth } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

/**
 * Владелец ли тот, кто сейчас смотрит (задача 34). Сессия — better-auth,
 * роль — из базы на каждый запрос: снятая `admin:revoke` действует сразу.
 * `cache` склеивает вызовы раскладки, страницы и метаданных в пределах
 * одного запроса — к следующему запросу не переживает.
 */
export const viewerIsAdmin = cache(async (): Promise<boolean> => {
    const session = await auth.api.getSession({ headers: await headers() });
    return isAdmin(prisma, session?.user.id);
});

/**
 * Замок панели: не владельцу — обычная «Страницы нет» сайта, панель себя
 * ничем не выдаёт (решение владельца 22 декабря). Вызывается в каждой
 * странице панели, не только в раскладке, и дальше — в каждом экшене.
 */
export async function requireAdmin(): Promise<void> {
    if (!(await viewerIsAdmin())) notFound();
}
