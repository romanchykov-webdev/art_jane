import { z } from 'zod';

import { ITEM_LIMITS } from './panel-item-form';
import { toSlug, withSuffix } from './slug';

/**
 * «Править категории» (задача 36, п. 8, лист `b40`, «Правка категорий»):
 * логика шторки без экрана и без базы — одна на шторку и на сервер.
 * Шторка показывает ошибки у строк по `checkCategoryChanges`, сервер
 * перепроверяет тем же под транзакцией (`panel-category-service.ts`).
 */

/** Категория, как её видит шторка: число — все вещи, отложенные тоже. */
export interface CurrentCategory {
    id: string;
    name: string;
    slug: string;
    count: number;
}

/** Что шторка просит записать — всё разом, одной транзакцией. */
export interface CategoryChanges {
    renames: { id: string; name: string }[];
    deletes: string[];
    /** `key` — ключ строки в шторке: по нему ошибка встаёт у своей строки. */
    creates: { key: string; name: string }[];
}

export type CategoryErrorCode = 'required' | 'duplicate' | 'tooLong';
/** Ошибки по строкам: ключ — id категории или `key` новой. */
export type CategoryErrors = Record<string, CategoryErrorCode>;

/** Предел имени — тот же, что у «Добавить категорию» в форме вещи. */
export const CATEGORY_NAME_LIMIT = ITEM_LIMITS.category;

/** Сравнение имён — без учёта регистра и пробелов по краям. */
function sameName(name: string): string {
    return name.trim().toLocaleLowerCase('ru');
}

/**
 * Ошибки у строк при таком наборе правок. Пустое имя и слишком длинное —
 * у этой строки. Повтор (без учёта регистра) — у строки, которую
 * правили или добавили; соседка, которую не трогали, ни при чём. Две
 * новые с одним именем — ошибка у второй. Удалённая освобождает имя.
 */
export function checkCategoryChanges(
    current: readonly CurrentCategory[],
    changes: CategoryChanges
): CategoryErrors {
    const deleted = new Set(changes.deletes);
    const renamed = new Map(changes.renames.map(r => [r.id, r.name]));

    const rows = [
        ...current
            .filter(c => !deleted.has(c.id))
            .map(c => {
                const name = renamed.get(c.id) ?? c.name;
                return { key: c.id, name, dirty: name !== c.name };
            }),
        ...changes.creates.map(c => ({
            key: c.key,
            name: c.name,
            dirty: true,
        })),
    ];

    const errors: CategoryErrors = {};
    const groups = new Map<string, typeof rows>();
    for (const row of rows) {
        const trimmed = row.name.trim();
        if (row.dirty && trimmed === '') {
            errors[row.key] = 'required';
            continue;
        }
        if (row.dirty && trimmed.length > CATEGORY_NAME_LIMIT) {
            errors[row.key] = 'tooLong';
            continue;
        }
        const group = groups.get(sameName(trimmed)) ?? [];
        group.push(row);
        groups.set(sameName(trimmed), group);
    }

    for (const group of groups.values()) {
        if (group.length < 2) continue;
        const dirty = group.filter(row => row.dirty);
        // Все повторы правлены — первая остаётся, ошибка у остальных.
        const blamed = dirty.length === group.length ? dirty.slice(1) : dirty;
        for (const row of blamed) errors[row.key] = 'duplicate';
    }
    return errors;
}

/**
 * Адреса переименованных и новых (`b40`: «Адрес категории на витрине
 * пересобирается из названия сам»): той же функцией, что в форме вещи
 * (`toSlug`), совпадение — суффиксом. Свободны адреса удалённых и
 * переименованных; имя не изменилось — категория не трогается.
 */
export function planCategorySlugs(
    current: readonly CurrentCategory[],
    changes: CategoryChanges
): {
    renames: { id: string; name: string; slug: string }[];
    creates: { key: string; name: string; slug: string }[];
} {
    const byId = new Map(current.map(c => [c.id, c]));
    const deleted = new Set(changes.deletes);
    const renames = changes.renames.filter(
        r => byId.has(r.id) && byId.get(r.id)!.name !== r.name
    );
    const moving = new Set(renames.map(r => r.id));

    const taken = new Set(
        current
            .filter(c => !deleted.has(c.id) && !moving.has(c.id))
            .map(c => c.slug)
    );
    const claim = (name: string) => {
        const slug = withSuffix(toSlug(name) || 'category', taken);
        taken.add(slug);
        return slug;
    };

    return {
        renames: renames.map(r => ({ ...r, slug: claim(r.name) })),
        creates: changes.creates.map(c => ({ ...c, slug: claim(c.name) })),
    };
}

const name = z.string().max(CATEGORY_NAME_LIMIT * 4);
const shape = z.object({
    renames: z.array(z.object({ id: z.string().min(1), name })).max(200),
    deletes: z.array(z.string().min(1)).max(200),
    creates: z
        .array(z.object({ key: z.string().min(1).max(40), name }))
        .max(50),
});

/**
 * Разбор запроса шторки: аргументы экшена приходят от клиента. Имена —
 * без пробелов по краям; пустые и повторы ловит `checkCategoryChanges`.
 * Одна категория и удалена, и переименована, или повтор id — отказ.
 */
export function parseCategoryChanges(
    input: unknown
): { ok: true; data: CategoryChanges } | { ok: false } {
    const parsed = shape.safeParse(input);
    if (!parsed.success) return { ok: false };
    const { renames, deletes, creates } = parsed.data;

    const ids = [...renames.map(r => r.id), ...deletes];
    const keys = creates.map(c => c.key);
    if (new Set(ids).size !== ids.length) return { ok: false };
    if (new Set(keys).size !== keys.length) return { ok: false };

    return {
        ok: true,
        data: {
            renames: renames.map(r => ({ id: r.id, name: r.name.trim() })),
            deletes,
            creates: creates.map(c => ({ key: c.key, name: c.name.trim() })),
        },
    };
}
