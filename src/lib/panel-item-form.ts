import { z } from 'zod';

import { parseEuros } from './euro-price';
import { romeWallToUtc } from './rome-time';
import {
    parseSocialLinks,
    type LinkError,
    type SocialLinkRow,
} from './social-links';
import type { SpinValue } from './three-sixty';

/**
 * Форма вещи панели (задача 35, лист `b41`): поля, список готовности и
 * проверка — одна на форму и на экшен. Форма запирает «Опубликовать» по
 * `missingFields`, экшен перепроверяет тем же `parseItemInput`: аргументы
 * экшена приходят от клиента.
 */

/** Категория: из нынешних — или новая, заведённая строкой списка. */
export type CategoryChoice =
    | { kind: 'existing'; id: string }
    | { kind: 'new'; name: string };

/** То, что лежит в форме: всё строками, как в полях. */
export interface ItemFormValues {
    /**
     * Фото лица: путь в хранилище только что загруженного (`shop/<id>/…`)
     * или адрес уже сохранённого. `null` — не загружено.
     */
    front: string | null;
    back: string | null;
    title: string;
    category: CategoryChoice | null;
    size: string;
    /** В евро, как ввёл владелец. */
    price: string;
    materials: string;
    description: string;
    /**
     * Шаг «Публикация» (задача 36, `b41`): «Опубликовать сразу» или
     * «Отложить до даты». Черновика здесь нет: его сохраняет своя кнопка
     * «Сохранить черновиком» (задача 37, решение владельца 23 декабря).
     */
    publish: 'now' | 'later';
    /** Дата и время выхода по Риму, как в поле: `2026-10-12T10:00`. */
    releaseAt: string;
    /**
     * «Эта вещь в соцсетях» (задача 38, `b41`): строки в порядке
     * добавления, ссылка — как в поле. Шаг необязательный: в список
     * готовности не входит.
     */
    links: SocialLinkRow[];
    /**
     * «Вращение 360°» (задача 39, `b41`): только **загруженная целиком**
     * съёмка — папка и число кадров; `null` — съёмки нет. Выбранная, но
     * не догруженная живёт в узле (`spin-node.ts`) и сюда не попадает:
     * черновик хранит только целую. Шаг необязательный: в список
     * готовности не входит.
     */
    spin: SpinValue | null;
}

/** Поля с одной ошибкой; у ссылок и съёмки ошибок у поля нет. */
export type ItemField = Exclude<keyof ItemFormValues, 'links' | 'spin'>;

/** Строки списка готовности `b41` — в порядке листа. */
export const READINESS = [
    'front',
    'price',
    'back',
    'description',
    'title',
    'categorySize',
] as const;
export type ReadinessKey = (typeof READINESS)[number];

/** Проверенная вещь: так её пишет сервис (`panel-item-service.ts`). */
export interface ParsedItem {
    front: string;
    back: string;
    title: string;
    category: CategoryChoice;
    size: string;
    /** В центах. */
    price: number;
    materials: string | null;
    description: string;
    /**
     * Дата выхода, UTC. `null` — «Опубликовать сразу»: сервис ставит
     * «сейчас» новой вещи и отложенной, а у вышедшей дату не трогает.
     */
    publishedAt: Date | null;
    /** Проверенные ссылки на публикации, в порядке формы, без хвостов. */
    links: SocialLinkRow[];
    /**
     * Съёмка 360° — как прислала форма: папку, число кадров и файлы в
     * хранилище проверяет сервис (задача 39, п. 4). `null` — съёмки нет.
     */
    spin: SpinValue | null;
}

export type ItemErrorCode =
    | 'required'
    | 'tooLong'
    | 'format'
    | 'notPositive'
    | 'tooBig'
    | 'past';
export type ItemErrors = Partial<Record<ItemField, ItemErrorCode>> & {
    /** Ошибки ссылок по строкам; `null` — строка в порядке. */
    links?: (LinkError | null)[];
};

/** Пределы длины — с запасом над самыми длинными значениями сида. */
export const ITEM_LIMITS = {
    title: 120,
    category: 40,
    size: 40,
    materials: 200,
    description: 5000,
} as const;

export function emptyItemForm(): ItemFormValues {
    return {
        front: null,
        back: null,
        title: '',
        category: null,
        size: '',
        price: '',
        materials: '',
        description: '',
        publish: 'now',
        releaseAt: '',
        links: [],
        spin: null,
    };
}

/**
 * Свежее с сервера поверх формы (доводка задачи 38): после «Сохранить»
 * страница перерисовывается (`router.refresh()`), и в форму приходит то,
 * что теперь в базе. Поле, которое владелец не трогал с последнего
 * сохранения (`base` — что было отправлено или пришло прошлый раз),
 * берёт значение сервера; изменённое после — фото, выбранное сразу после
 * тоста, поле, ссылки — остаётся, как в форме.
 */
export function rebaseFormValues(
    current: ItemFormValues,
    base: ItemFormValues,
    server: ItemFormValues
): ItemFormValues {
    const next: ItemFormValues = { ...server };
    for (const key of Object.keys(server) as (keyof ItemFormValues)[]) {
        if (JSON.stringify(current[key]) !== JSON.stringify(base[key])) {
            Object.assign(next, { [key]: current[key] });
        }
    }
    return next;
}

function filled(value: string | null): boolean {
    return value !== null && value.trim() !== '';
}

function hasCategory(category: CategoryChoice | null): boolean {
    if (!category) return false;
    return category.kind === 'existing'
        ? category.id !== ''
        : filled(category.name);
}

/**
 * Чего не хватает до публикации (сценарий 2): строки списка готовности,
 * которые ещё не закрыты. Цена закрыта, только если она верная — ноль
 * или «сто» не годятся. Материалы необязательны и в списке их нет.
 */
export function missingFields(values: ItemFormValues): ReadinessKey[] {
    const done: Record<ReadinessKey, boolean> = {
        front: filled(values.front),
        back: filled(values.back),
        title: filled(values.title),
        categorySize: hasCategory(values.category) && filled(values.size),
        price: parseEuros(values.price).ok,
        description: filled(values.description),
    };
    return READINESS.filter(key => !done[key]);
}

/**
 * Что не так с датой выхода (задача 36, п. 5): при «отложить» — пустое
 * или кривое поле (`required`) и время, которое уже наступило (`past`).
 * Форма по этому запирает кнопку и пишет строку под полем; сервер
 * проверяет так же. В список готовности дата не входит: на `b41` такой
 * строки нет.
 */
export function releaseProblem(
    values: Pick<ItemFormValues, 'publish' | 'releaseAt'>,
    now: Date
): 'required' | 'past' | null {
    if (values.publish !== 'later') return null;
    const at = romeWallToUtc(values.releaseAt.trim());
    if (!at) return 'required';
    return at.getTime() <= now.getTime() ? 'past' : null;
}

/**
 * Съёмка в аргументах экшена: папка и целое число кадров или `null`. Нет
 * поля — «съёмки нет». Чья папка и есть ли файлы — проверяет сервис.
 */
export const spinShape = z
    .object({ folder: z.string().max(200), frames: z.number().int() })
    .nullable()
    .optional()
    .transform(value => value ?? null);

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
    publish: z.enum(['now', 'later']).default('now'),
    releaseAt: z.string().default(''),
    // Проверяет `parseSocialLinks` — та же функция, что в форме.
    links: z.unknown().optional(),
    spin: spinShape,
});

function text(
    value: string,
    limit: number,
    required: boolean
): { value: string; error?: ItemErrorCode } {
    const trimmed = value.trim();
    if (required && trimmed === '')
        return { value: trimmed, error: 'required' };
    if (trimmed.length > limit) return { value: trimmed, error: 'tooLong' };
    return { value: trimmed };
}

/**
 * Проверка вещи перед записью. Ошибки — по полям, коды, а не тексты:
 * тексты в словаре (`panel.form.errors`).
 */
export function parseItemInput(
    input: unknown,
    now: Date = new Date()
): { ok: true; data: ParsedItem } | { ok: false; errors: ItemErrors } {
    const parsed = shape.safeParse(input);
    if (!parsed.success) return { ok: false, errors: {} };
    const values = parsed.data;
    const errors: ItemErrors = {};

    const front = values.front?.trim() ?? '';
    const back = values.back?.trim() ?? '';
    if (!front) errors.front = 'required';
    if (!back) errors.back = 'required';

    const title = text(values.title, ITEM_LIMITS.title, true);
    if (title.error) errors.title = title.error;

    let category: CategoryChoice | null = null;
    if (!values.category) {
        errors.category = 'required';
    } else if (values.category.kind === 'existing') {
        if (values.category.id.trim() === '') errors.category = 'required';
        else category = { kind: 'existing', id: values.category.id.trim() };
    } else {
        const name = text(values.category.name, ITEM_LIMITS.category, true);
        if (name.error) errors.category = name.error;
        else category = { kind: 'new', name: name.value };
    }

    const size = text(values.size, ITEM_LIMITS.size, true);
    if (size.error) errors.size = size.error;

    const price = parseEuros(values.price);
    if (!price.ok) {
        errors.price = price.reason === 'empty' ? 'required' : price.reason;
    }

    const materials = text(values.materials, ITEM_LIMITS.materials, false);
    if (materials.error) errors.materials = materials.error;

    const description = text(values.description, ITEM_LIMITS.description, true);
    if (description.error) errors.description = description.error;

    const release = releaseProblem(values, now);
    if (release) errors.releaseAt = release;
    const publishedAt =
        values.publish === 'later'
            ? romeWallToUtc(values.releaseAt.trim())
            : null;

    const links = parseSocialLinks(values.links);
    if (!links.ok) errors.links = links.errors;

    if (Object.keys(errors).length > 0 || !category || !price.ok || !links.ok) {
        return { ok: false, errors };
    }

    return {
        ok: true,
        data: {
            front,
            back,
            title: title.value,
            category,
            size: size.value,
            price: price.cents,
            materials: materials.value || null,
            description: description.value,
            publishedAt,
            links: links.links,
            spin: values.spin,
        },
    };
}
