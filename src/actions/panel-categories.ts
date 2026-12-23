'use server';

import { revalidatePath } from 'next/cache';

import { viewerIsAdmin } from '@/lib/admin';
import { parseCategoryChanges } from '@/lib/panel-categories';
import {
    saveCategories,
    type SaveCategoriesResult,
} from '@/lib/panel-category-service';
import { prisma } from '@/lib/prisma';

/**
 * Экшен «Править категории» (задача 36, п. 8, лист `b40`).
 *
 * - Замок — роль из базы на каждый вызов (`viewerIsAdmin`): без неё
 *   `FORBIDDEN`, даже если экшен вызвали напрямую (сценарий 9).
 * - Аргументы приходят от клиента и разбираются здесь; имена и пустоту
 *   удаляемых сервис перепроверяет под транзакцией.
 * - После записи витрина видит новые имена и адреса сразу: главная,
 *   каталог, страница вещи (имя категории над названием) и панель.
 */

export type CategoriesResult =
    | SaveCategoriesResult
    | { ok: false; code: 'FORBIDDEN' | 'INVALID' | 'INTERNAL' };

export async function saveCategoriesAction(
    input: unknown
): Promise<CategoriesResult> {
    if (!(await viewerIsAdmin())) return { ok: false, code: 'FORBIDDEN' };
    const parsed = parseCategoryChanges(input);
    if (!parsed.ok) return { ok: false, code: 'INVALID' };

    try {
        const result = await saveCategories(prisma, parsed.data);
        if (result.ok) {
            revalidatePath('/[locale]', 'page');
            revalidatePath('/[locale]/shop', 'page');
            revalidatePath('/[locale]/product/[slug]', 'page');
            revalidatePath('/[locale]/panel', 'page');
        }
        return result;
    } catch (error) {
        console.error('[PANEL_CATEGORIES] сохранение:', error);
        return { ok: false, code: 'INTERNAL' };
    }
}
