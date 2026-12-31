import { z } from 'zod';

import { centsToEuroInput, parseEuros } from './euro-price';
import {
    emptyItemForm,
    ITEM_LIMITS,
    spinShape,
    type CategoryChoice,
    type ItemErrors,
    type ItemFormValues,
} from './panel-item-form';
import { parseDraftLinks, type SocialLinkRow } from './social-links';
import { hasThreeSixty, type SpinValue } from './three-sixty';

/**
 * Черновики (задача 37, лист `b42`): проверка того, что сохраняется
 * черновиком, строка «чего не хватает» на карточке и поиск по названию.
 * Без базы и без экрана — их проверяет `panel-drafts.test.ts`.
 */

/**
 * Черновик к записи: всё необязательно, `null` — поле пустое. Фото — как
 * в форме: путь только что загруженного или адрес уже сохранённого;
 * какое из двух, решает сервис (`panel-draft-service.ts`).
 */
export interface ParsedDraft {
    front: string | null;
    back: string | null;
    title: string | null;
    category: CategoryChoice | null;
    size: string | null;
    /** В центах. */
    price: number | null;
    materials: string | null;
    description: string | null;
    /**
     * Ссылки на публикации (задача 38) — как их ввели, неверные тоже:
     * адрес проверяется при публикации.
     */
    links: SocialLinkRow[];
    /**
     * Съёмка 360° (задача 39, п. 6) — только загруженная целиком: папку и
     * файлы проверяет сервис. `null` — без съёмки.
     */
    spin: SpinValue | null;
}

/** Черновик для карточки раздела (`b42`). */
export interface DraftCard {
    id: string;
    title: string | null;
    description: string | null;
    price: number | null;
    size: string | null;
    /** Имя категории — нынешней или новой, заведённой в форме; `null` — нет. */
    categoryName: string | null;
    thumbnailFront: string | null;
    thumbnailBack: string | null;
    createdAt: Date;
}

/** Черновик для формы: категория — связью или именем новой. */
export interface DraftRecord {
    title: string | null;
    description: string | null;
    price: number | null;
    size: string | null;
    materials: string | null;
    categoryId: string | null;
    /** Новая категория — создаётся при публикации (решение владельца 23 декабря). */
    categoryName: string | null;
    thumbnailFront: string | null;
    thumbnailBack: string | null;
    /** Поле JSON `Draft.socialLinks`: `[{ network, url }]`. */
    socialLinks?: unknown;
    /** Съёмка 360° черновика (задача 39): пустая папка — нет. */
    sequenceFolder?: string;
    sequenceFrameCount?: number;
}

const shape = z.object({
    front: z.string().nullable(),
    back: z.string().nullable(),
    title: z.string(),
    category: z
        .discriminatedUnion('kind', [
            z.object({ kind: z.literal('existing'), id: z.string() }),
            z.object({ kind: z.literal('new'), name: z.string() }),
        ])
        .nullable(),
    size: z.string(),
    price: z.string(),
    materials: z.string(),
    description: z.string(),
    // Проверяет `parseDraftLinks`: только размер, не адрес.
    links: z.unknown().optional(),
    spin: spinShape,
});

/** Пустое — `null`; длиннее предела — ошибка у поля. */
function optional(value: string, limit: number) {
    const trimmed = value.trim();
    if (trimmed === '') return { value: null };
    if (trimmed.length > limit)
        return { value: null, error: 'tooLong' as const };
    return { value: trimmed };
}

/**
 * «Сохранить черновиком» (п. 5, сценарий 6): пустые поля допустимы,
 * **введённое** проверяется, как в форме, — неверная цена, слишком
 * длинный текст. Шаг «Публикация» черновику не нужен: дата выхода
 * выбирается при публикации.
 */
export function parseDraftInput(
    input: unknown
): { ok: true; data: ParsedDraft } | { ok: false; errors: ItemErrors } {
    const parsed = shape.safeParse(input);
    if (!parsed.success) return { ok: false, errors: {} };
    const values = parsed.data;
    const errors: ItemErrors = {};

    const title = optional(values.title, ITEM_LIMITS.title);
    if (title.error) errors.title = title.error;
    const size = optional(values.size, ITEM_LIMITS.size);
    if (size.error) errors.size = size.error;
    const materials = optional(values.materials, ITEM_LIMITS.materials);
    if (materials.error) errors.materials = materials.error;
    const description = optional(values.description, ITEM_LIMITS.description);
    if (description.error) errors.description = description.error;

    let category: CategoryChoice | null = null;
    if (values.category?.kind === 'existing') {
        const id = values.category.id.trim();
        if (id !== '') category = { kind: 'existing', id };
    } else if (values.category?.kind === 'new') {
        const name = optional(values.category.name, ITEM_LIMITS.category);
        if (name.error) errors.category = name.error;
        else if (name.value) category = { kind: 'new', name: name.value };
    }

    let price: number | null = null;
    const euros = parseEuros(values.price);
    if (euros.ok) price = euros.cents;
    else if (euros.reason !== 'empty') errors.price = euros.reason;

    // Ссылки: адрес не проверяется (решение 5 декабря), только размер.
    // Слишком много строк форма не даёт — это вызов в обход неё.
    const links = parseDraftLinks(values.links);
    if (!links.ok) return { ok: false, errors: {} };

    if (Object.keys(errors).length > 0) return { ok: false, errors };

    const photo = (value: string | null) => {
        const trimmed = value?.trim() ?? '';
        return trimmed === '' ? null : trimmed;
    };
    return {
        ok: true,
        data: {
            front: photo(values.front),
            back: photo(values.back),
            title: title.value,
            category,
            size: size.value,
            price,
            materials: materials.value,
            description: description.value,
            links: links.links,
            spin: values.spin,
        },
    };
}

/** Строки «Не хватает: …» карточки — в порядке листа `b42`. */
export type DraftGap =
    | 'photos'
    | 'front'
    | 'back'
    | 'title'
    | 'price'
    | 'category'
    | 'size'
    | 'description';

/**
 * Чего не хватает до публикации (п. 4): обе фотографии — одним словом
 * «фотографии», одна — названа. Материалы необязательны, как в форме.
 */
export function draftGaps(draft: DraftCard): DraftGap[] {
    const gaps: DraftGap[] = [];
    if (!draft.thumbnailFront && !draft.thumbnailBack) gaps.push('photos');
    else if (!draft.thumbnailFront) gaps.push('front');
    else if (!draft.thumbnailBack) gaps.push('back');
    if (!draft.title) gaps.push('title');
    if (draft.price === null) gaps.push('price');
    if (!draft.categoryName) gaps.push('category');
    if (!draft.size) gaps.push('size');
    if (!draft.description) gaps.push('description');
    return gaps;
}

/**
 * Поиск по названию, без учёта регистра (`b42`). Черновик без названия
 * не находится — искать нечего. `range` — совпавший отрезок для подсветки.
 */
export function searchDrafts<T extends Pick<DraftCard, 'title'>>(
    drafts: readonly T[],
    query: string
): { draft: T; range: [number, number] | null }[] {
    const q = query.trim().toLowerCase();
    if (!q) return drafts.map(draft => ({ draft, range: null }));
    return drafts.flatMap(draft => {
        const at = draft.title?.toLowerCase().indexOf(q) ?? -1;
        return at >= 0
            ? [{ draft, range: [at, at + q.length] as [number, number] }]
            : [];
    });
}

/** Черновик — в значения формы: всё строками, цена в евро. */
export function draftToForm(draft: DraftRecord): ItemFormValues {
    return {
        ...emptyItemForm(),
        front: draft.thumbnailFront,
        back: draft.thumbnailBack,
        title: draft.title ?? '',
        category: draft.categoryId
            ? { kind: 'existing', id: draft.categoryId }
            : draft.categoryName
              ? { kind: 'new', name: draft.categoryName }
              : null,
        size: draft.size ?? '',
        price: draft.price === null ? '' : centsToEuroInput(draft.price),
        materials: draft.materials ?? '',
        description: draft.description ?? '',
        links: (() => {
            const links = parseDraftLinks(draft.socialLinks);
            return links.ok ? links.links : [];
        })(),
        spin: spinOf(draft.sequenceFolder ?? '', draft.sequenceFrameCount ?? 0),
    };
}

/** Папка и число кадров из базы — в съёмку формы; пустая папка — нет. */
export function spinOf(folder: string, frames: number): SpinValue | null {
    return hasThreeSixty(folder, frames) ? { folder, frames } : null;
}
