import { Prisma, type PrismaClient } from '@/generated/prisma';

import {
    checkCategoryChanges,
    planCategorySlugs,
    type CategoryChanges,
    type CategoryErrors,
} from './panel-categories';

/**
 * «Править категории» — запись одной транзакцией (задача 36, п. 8,
 * сценарии 6–8). Без замка: замок и разбор аргументов — в экшене
 * (`src/actions/panel-categories.ts`).
 */

export type SaveCategoriesResult =
    | { ok: true }
    | { ok: false; code: 'INVALID'; errors: CategoryErrors }
    /** В удаляемых категориях есть вещи — имена этих категорий. */
    | { ok: false; code: 'NOT_EMPTY'; names: string[] }
    /** Категорию, которую правили или удаляли, успели удалить. */
    | { ok: false; code: 'NOT_FOUND' };

/** Отказ внутри транзакции: бросок откатывает всё, что уже записано. */
class Refused extends Error {
    constructor(readonly result: Exclude<SaveCategoriesResult, { ok: true }>) {
        super(result.code);
    }
}

/**
 * Применяет всё или ничего:
 *
 * - имена проверяются заново по базе на момент записи — пустое, слишком
 *   длинное и повтор (без учёта регистра) дают `INVALID` с ошибками по
 *   строкам;
 * - удалить можно только пустую. Если к моменту сохранения в удаляемой
 *   появилась вещь — `NOT_EMPTY`, ничего не изменено. Последнее слово за
 *   базой: связь `Product.category` без `onDelete` — `Restrict`, и вещь,
 *   положенная в ту же секунду, уронит удаление (`P2003`) — тоже отказ;
 * - обмен именами двух категорий не упирается в уникальность: сначала
 *   переименованные получают временные имена, потом окончательные.
 */
export async function saveCategories(
    db: PrismaClient,
    changes: CategoryChanges
): Promise<SaveCategoriesResult> {
    try {
        await db.$transaction(async tx => {
            const rows = await tx.category.findMany({
                select: {
                    id: true,
                    name: true,
                    slug: true,
                    _count: { select: { products: true } },
                },
            });
            const current = rows.map(({ _count, ...row }) => ({
                ...row,
                count: _count.products,
            }));
            const byId = new Map(current.map(c => [c.id, c]));

            const touched = [
                ...changes.renames.map(r => r.id),
                ...changes.deletes,
            ];
            if (touched.some(id => !byId.has(id))) {
                throw new Refused({ ok: false, code: 'NOT_FOUND' });
            }

            const errors = checkCategoryChanges(current, changes);
            if (Object.keys(errors).length > 0) {
                throw new Refused({ ok: false, code: 'INVALID', errors });
            }

            const full = changes.deletes
                .map(id => byId.get(id)!)
                .filter(c => c.count > 0);
            if (full.length > 0) {
                throw new Refused({
                    ok: false,
                    code: 'NOT_EMPTY',
                    names: full.map(c => c.name),
                });
            }

            const plan = planCategorySlugs(current, changes);

            if (changes.deletes.length > 0) {
                const { count } = await tx.category.deleteMany({
                    where: {
                        id: { in: changes.deletes },
                        products: { none: {} },
                    },
                });
                if (count !== changes.deletes.length) {
                    throw new Refused(await notEmpty(tx, changes.deletes));
                }
            }

            for (const rename of plan.renames) {
                const hold = `\u2063${rename.id}`;
                await tx.category.update({
                    where: { id: rename.id },
                    data: { name: hold, slug: hold },
                });
            }
            for (const rename of plan.renames) {
                await tx.category.update({
                    where: { id: rename.id },
                    data: { name: rename.name, slug: rename.slug },
                });
            }
            if (plan.creates.length > 0) {
                await tx.category.createMany({
                    data: plan.creates.map(({ name, slug }) => ({
                        name,
                        slug,
                    })),
                });
            }
        });
    } catch (error) {
        if (error instanceof Refused) return error.result;
        // Вещь положили в удаляемую категорию в ту же секунду.
        if (
            error instanceof Prisma.PrismaClientKnownRequestError &&
            error.code === 'P2003'
        ) {
            return notEmpty(db, changes.deletes);
        }
        throw error;
    }
    return { ok: true };
}

/** Какие из удаляемых оказались непустыми — для текста отказа. */
async function notEmpty(
    db: Pick<PrismaClient, 'category'> | Prisma.TransactionClient,
    ids: string[]
): Promise<{ ok: false; code: 'NOT_EMPTY'; names: string[] }> {
    const rows = await db.category.findMany({
        where: { id: { in: ids }, products: { some: {} } },
        select: { name: true },
    });
    return { ok: false, code: 'NOT_EMPTY', names: rows.map(r => r.name) };
}
