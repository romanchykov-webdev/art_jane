import type { ProductStatus } from '@/generated/prisma';

import { SECTION_PREVIEW } from './home-section';
import { isReleased } from './released';

/**
 * Раздел «Вещи» панели (задача 34, лист `b40`) — логика сетки без экрана.
 * Все вещи приходят одним запросом (`panel-query.ts`), фильтр, поиск и
 * «Показать все» работают в браузере по уже загруженному списку.
 */

/** Вещь в сетке панели: поля карточки витрины плюс подвал владельца. */
export interface PanelItem {
    id: string;
    title: string;
    slug: string;
    price: number;
    status: ProductStatus;
    reservedUntil: Date | null;
    thumbnailFront: string;
    thumbnailBack: string;
    size: string;
    categoryId: string;
    createdAt: Date;
    /** Дата выхода (задача 36): в будущем — вещь запланирована. */
    publishedAt: Date;
    /** Строк `Favorite` — живой счёт. */
    favorites: number;
    /** Строк `CartItem`. */
    carts: number;
    /** Съёмка 360° есть: папка кадров не пустая. */
    has360: boolean;
}

export interface PanelCategory {
    id: string;
    name: string;
    slug: string;
}

/**
 * Состояние вещи на карточке. «Бронь истекла» — `RESERVED`, срок которой
 * прошёл, а уборка по расписанию ещё не сняла (лист `b40`). Бронь без
 * срока держать нечем — тоже истёкшая.
 */
export type PanelItemState = 'available' | 'reserved' | 'stale' | 'sold';

export function itemState(
    item: Pick<PanelItem, 'status' | 'reservedUntil'>,
    now: Date
): PanelItemState {
    switch (item.status) {
        case 'AVAILABLE':
            return 'available';
        case 'SOLD':
            return 'sold';
        case 'RESERVED':
            return item.reservedUntil &&
                item.reservedUntil.getTime() > now.getTime()
                ? 'reserved'
                : 'stale';
    }
}

/**
 * Куда вещь попадает в фильтре (задача 36, `b40`): отложенная — в
 * «Запланированные», и только туда; остальные — по состоянию. На карточке
 * доступность и публикация независимы (бейдж слева, плашка даты справа),
 * а в фильтре состояние исключающее: 1 + 18 + 2 + 5 = 26.
 */
export type PanelBucket = PanelItemState | 'scheduled';

export function itemBucket(
    item: Pick<PanelItem, 'status' | 'reservedUntil' | 'publishedAt'>,
    now: Date
): PanelBucket {
    return isReleased(item, now) ? itemState(item, now) : 'scheduled';
}

/**
 * Сегменты фильтра: «Запланированные» — вторым, после «Все» (задача 36).
 * «Забронированные» — и живая бронь, и истёкшая: в базе у обеих
 * `RESERVED`, разницу видно на карточке (`b40`).
 */
export const PANEL_FILTERS = [
    'all',
    'scheduled',
    'available',
    'reserved',
    'sold',
] as const;
export type PanelFilter = (typeof PANEL_FILTERS)[number];

export function matchesFilter(
    bucket: PanelBucket,
    filter: PanelFilter
): boolean {
    switch (filter) {
        case 'all':
            return true;
        case 'scheduled':
            return bucket === 'scheduled';
        case 'available':
            return bucket === 'available';
        case 'reserved':
            return bucket === 'reserved' || bucket === 'stale';
        case 'sold':
            return bucket === 'sold';
    }
}

export function filterCounts(
    items: readonly PanelItem[],
    now: Date
): Record<PanelFilter, number> {
    const counts = { all: 0, scheduled: 0, available: 0, reserved: 0, sold: 0 };
    for (const item of items) {
        const bucket = itemBucket(item, now);
        for (const filter of PANEL_FILTERS) {
            if (matchesFilter(bucket, filter)) counts[filter] += 1;
        }
    }
    return counts;
}

/** Числа заголовка: работы, категории (пустые тоже) и состояния. */
export function panelSummary(
    categories: readonly PanelCategory[],
    items: readonly PanelItem[],
    now: Date
) {
    const counts = filterCounts(items, now);
    return {
        items: counts.all,
        categories: categories.length,
        available: counts.available,
        reserved: counts.reserved,
        sold: counts.sold,
        scheduled: counts.scheduled,
    };
}

/**
 * Порядок внутри секции (решение владельца 9–10 октября): непроданное
 * новее сверху, проданное в конце. Бронь стоит среди непроданных по дате
 * — её ещё могут не выкупить. «Новее» — по дате выхода, как на витрине
 * (решение владельца 23 декабря, задача 36): отложенная стоит сверху своей
 * категории; в подвале карточки по-прежнему дата добавления.
 */
export function sortPanelItems(items: readonly PanelItem[]): PanelItem[] {
    return [...items].sort((a, b) => {
        const soldA = a.status === 'SOLD' ? 1 : 0;
        const soldB = b.status === 'SOLD' ? 1 : 0;
        if (soldA !== soldB) return soldA - soldB;
        return b.publishedAt.getTime() - a.publishedAt.getTime();
    });
}

/**
 * Поиск по названию и по адресу вещи, без учёта регистра (`b40`); по
 * описанию — нет, это длинный итальянский текст. `range` — совпавший
 * отрезок названия для подсветки; найдено только по адресу — `null`.
 */
export function searchMatch(
    title: string,
    slug: string,
    query: string
): { found: boolean; range: [number, number] | null } {
    const q = query.trim().toLowerCase();
    if (!q) return { found: true, range: null };
    const at = title.toLowerCase().indexOf(q);
    if (at >= 0) return { found: true, range: [at, at + q.length] };
    return { found: slug.toLowerCase().includes(q), range: null };
}

export interface PanelPill extends PanelCategory {
    /** Вещей после фильтра и поиска — не всех в категории. */
    count: number;
    /** Секции нет: пилюля гаснет, но остаётся на месте. */
    off: boolean;
}

export interface PanelSection {
    category: PanelCategory;
    /**
     * `empty` — в категории ничего нет (только без фильтра и поиска);
     * `preview` — первые четыре; `expanded` — раскрыта «Показать все»;
     * `search` — найденная категория, раскрыта целиком.
     */
    kind: 'empty' | 'preview' | 'expanded' | 'search';
    /** Что показано. */
    shown: PanelItem[];
    /** Сколько вещей в секции после фильтра и поиска. */
    total: number;
    /** Есть «Показать все (N)» или «Свернуть». */
    canExpand: boolean;
}

interface ViewInput {
    categories: readonly PanelCategory[];
    items: readonly PanelItem[];
    filter: PanelFilter;
    query: string;
    /** Категории, раскрытые «Показать все». */
    expanded: ReadonlySet<string>;
    now: Date;
}

/**
 * Что видно в сетке при данных фильтре и поиске (`b40`): ряд пилюль не
 * перестраивается — гаснут; исчезают только секции. Пустая категория
 * видна, пока не включён фильтр или поиск. Найденная поиском категория
 * раскрыта целиком, без «Показать все».
 */
export function buildPanelView({
    categories,
    items,
    filter,
    query,
    expanded,
    now,
}: ViewInput): {
    pills: PanelPill[];
    sections: PanelSection[];
    nothingFound: boolean;
} {
    const searching = query.trim() !== '';
    const narrowed = filter !== 'all' || searching;

    const byCategory = new Map<string, PanelItem[]>();
    for (const item of items) {
        if (!matchesFilter(itemBucket(item, now), filter)) continue;
        if (!searchMatch(item.title, item.slug, query).found) continue;
        const list = byCategory.get(item.categoryId) ?? [];
        list.push(item);
        byCategory.set(item.categoryId, list);
    }

    const pills: PanelPill[] = [];
    const sections: PanelSection[] = [];

    for (const category of categories) {
        const list = sortPanelItems(byCategory.get(category.id) ?? []);
        const visible = list.length > 0 || !narrowed;
        pills.push({ ...category, count: list.length, off: !visible });
        if (!visible) continue;

        if (list.length === 0) {
            sections.push({
                category,
                kind: 'empty',
                shown: [],
                total: 0,
                canExpand: false,
            });
        } else if (searching) {
            sections.push({
                category,
                kind: 'search',
                shown: list,
                total: list.length,
                canExpand: false,
            });
        } else {
            const open = expanded.has(category.id);
            sections.push({
                category,
                kind: open ? 'expanded' : 'preview',
                shown: open ? list : list.slice(0, SECTION_PREVIEW),
                total: list.length,
                canExpand: list.length > SECTION_PREVIEW,
            });
        }
    }

    return {
        pills,
        sections,
        nothingFound: searching && sections.length === 0,
    };
}
