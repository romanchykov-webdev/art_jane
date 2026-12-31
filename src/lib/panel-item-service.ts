import { Prisma, type PrismaClient } from '@/generated/prisma';

import { isOwnPhotoPath, itemFolder } from './item-photos';
import type { CategoryChoice, ParsedItem } from './panel-item-form';
import { itemState, type PanelItemState } from './panel-items';
import { toSlug, withSuffix } from './slug';
import type { SocialLinkRow } from './social-links';
import {
    frameName,
    isOwnSpinFolder,
    SPIN_MAX_FRAMES,
    SPIN_MIN_FRAMES,
    SPIN_SETS,
    type SpinValue,
} from './three-sixty';

/**
 * Запись вещи из формы панели (задача 35, лист `b41`) — без экрана и без
 * замка: замок, проверка аргументов и обновление витрины — в экшенах
 * (`src/actions/panel-items.ts`). Хранилище и Stripe приходят снаружи —
 * тесты подставляют заглушки, которые записывают вызовы.
 */

/** Хранилище фотографий: только то, что нужно форме. */
export interface ItemStorage {
    /** Публичный адрес файла — его и пишем в `thumbnailFront/Back`. */
    publicUrl(path: string): string;
    /** Путь в бакете по публичному адресу; адрес не отсюда — `null`. */
    pathOf(url: string): string | null;
    remove(paths: string[]): Promise<void>;
    /** Удаляет папку целиком, со вложенными (`shop/<id>`, папка съёмки). */
    removeFolder(folder: string): Promise<void>;
    /**
     * Файлы папки — одним уровнем, без вложенных папок (задача 39): так
     * сервер проверяет, что съёмка лежит целиком.
     */
    list(folder: string): Promise<{ name: string; size: number }[]>;
}

/** Сессии оплаты Stripe: «Продана» обрывает идущую оплату. */
export interface CheckoutSessions {
    /**
     * Закрывает страницу оплаты. `'paid'` — покупатель уже заплатил, и
     * закрыть её нельзя.
     */
    expire(sessionId: string): Promise<'expired' | 'paid'>;
}

type Fail<C extends string> = { ok: false; code: C };
export type ItemResult<C extends string> = { ok: true; slug: string } | Fail<C>;

/**
 * Отказы съёмки 360° (задача 39, п. 4): `BAD_SPIN` — папка не этой вещи
 * или не того вида, кадров не 12–360; `SPIN_MISSING` — в хранилище не все
 * `3 × N` файлов.
 */
export type SpinCode = 'BAD_SPIN' | 'SPIN_MISSING';
export type PublishCode = 'EXISTS' | 'BAD_PHOTO' | 'NO_CATEGORY' | SpinCode;
export type UpdateCode = 'NOT_FOUND' | 'BAD_PHOTO' | 'NO_CATEGORY' | SpinCode;

/**
 * Перенос в будущее, пока вещь оплачивают (задача 36, решение владельца
 * 3): отказ со сроком, до которого покупатель завершает оплату (ISO).
 */
export type PayingRefusal = { ok: false; code: 'PAYING'; until: string | null };
export type UpdateResult = ItemResult<UpdateCode> | PayingRefusal;
export type SoldCode =
    | 'NOT_FOUND'
    | 'SOLD_BY_ORDER'
    | 'PAID_MEANWHILE'
    | 'CHECKOUT_STARTING';
export type DeleteCode = 'NOT_FOUND' | 'IN_ORDER';

export type Tx = Prisma.TransactionClient;

/** Совпадение уникального поля — гонка за адрес или имя категории. */
export function isUniqueClash(error: unknown): boolean {
    return (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
    );
}

/** Повтор при гонке за свободный адрес: два сохранения в одну секунду. */
export async function retryOnClash<T>(run: () => Promise<T>): Promise<T> {
    for (let attempt = 1; ; attempt++) {
        try {
            return await run();
        } catch (error) {
            if (attempt >= 3 || !isUniqueClash(error)) throw error;
        }
    }
}

export async function freeProductSlug(tx: Tx, title: string): Promise<string> {
    const base = toSlug(title) || 'item';
    const taken = await tx.product.findMany({
        where: { slug: { startsWith: base } },
        select: { slug: true },
    });
    return withSuffix(
        base,
        taken.map(row => row.slug)
    );
}

/**
 * Id категории. Новая заводится здесь, в одной записи с вещью (решение
 * владельца 23 декабря): брошенная форма пустой категории не оставит.
 * Имя уже есть (без учёта регистра) — берётся та категория, а не
 * вторая с тем же именем. Адрес категории строится из имени сам.
 */
export async function resolveCategory(
    tx: Tx,
    choice: CategoryChoice
): Promise<string | null> {
    if (choice.kind === 'existing') {
        const found = await tx.category.findUnique({
            where: { id: choice.id },
            select: { id: true },
        });
        return found?.id ?? null;
    }

    const same = await tx.category.findFirst({
        where: { name: { equals: choice.name, mode: 'insensitive' } },
        select: { id: true },
    });
    if (same) return same.id;

    const base = toSlug(choice.name) || 'category';
    const taken = await tx.category.findMany({
        where: { slug: { startsWith: base } },
        select: { slug: true },
    });
    const created = await tx.category.create({
        data: {
            name: choice.name,
            slug: withSuffix(
                base,
                taken.map(row => row.slug)
            ),
        },
        select: { id: true },
    });
    return created.id;
}

function fields(data: ParsedItem) {
    return {
        title: data.title,
        description: data.description,
        price: data.price,
        size: data.size,
        materials: data.materials,
    };
}

/**
 * Ссылки на публикации (задача 38, п. 4) — в той же транзакции, что вещь:
 * набор заменяется целиком, порядок — как в форме (`position`). Ссылки уже
 * проверены и без хвостов (`parseItemInput` → `parseSocialLinks`).
 */
export async function replaceSocialLinks(
    tx: Tx,
    productId: string,
    links: readonly SocialLinkRow[]
) {
    await tx.productSocialLink.deleteMany({ where: { productId } });
    if (links.length === 0) return;
    await tx.productSocialLink.createMany({
        data: links.map((link, position) => ({
            productId,
            network: link.network,
            url: link.url,
            position,
        })),
    });
}

/** Съёмка, как она лежит в базе: пустая папка — нет. */
export interface StoredSpin {
    folder: string;
    frames: number;
}

/**
 * Съёмка из формы → что записать (задача 39, п. 4). Принимается:
 *
 * - «съёмки нет» — папка пустая, кадров 0;
 * - нынешняя съёмка записи **без изменений** — в том числе общая
 *   `sequence` сида — без похода в хранилище;
 * - своя папка этой вещи того вида, что выдаёт сервер, кадров 12–360, и
 *   в хранилище лежат все `3 × N` файлов `001…N`.
 *
 * Иначе отказ — и ничего не записывается: проверка идёт до записи.
 */
export async function resolveSpin(
    storage: ItemStorage,
    id: string,
    spin: SpinValue | null,
    current: StoredSpin | null
): Promise<{ ok: true; spin: StoredSpin } | { ok: false; code: SpinCode }> {
    if (spin === null) return { ok: true, spin: { folder: '', frames: 0 } };
    if (
        current &&
        current.folder !== '' &&
        spin.folder === current.folder &&
        spin.frames === current.frames
    ) {
        return { ok: true, spin: current };
    }
    if (
        !Number.isInteger(spin.frames) ||
        spin.frames < SPIN_MIN_FRAMES ||
        spin.frames > SPIN_MAX_FRAMES ||
        !isOwnSpinFolder(id, spin.folder)
    ) {
        return { ok: false, code: 'BAD_SPIN' };
    }

    const lists = await Promise.all(
        SPIN_SETS.map(set => storage.list(`${spin.folder}/${set}`))
    );
    const complete = lists.every(files => {
        const names = new Set(files.map(file => file.name));
        for (let frame = 1; frame <= spin.frames; frame++) {
            if (!names.has(frameName(frame))) return false;
        }
        return true;
    });
    if (!complete) return { ok: false, code: 'SPIN_MISSING' };
    return { ok: true, spin: { folder: spin.folder, frames: spin.frames } };
}

/**
 * Папка съёмки, которую запись перестала держать: своя и заменённая или
 * убранная. Общую `sequence` сида и чужое не трогаем никогда.
 */
export function droppedSpinFolder(
    id: string,
    before: string,
    after: string
): string | null {
    return before !== after && isOwnSpinFolder(id, before) ? before : null;
}

/** Вес съёмки — сумма трёх наборов; хранилище не ответило — `null`. */
export async function spinBytes(
    storage: ItemStorage,
    folder: string
): Promise<number | null> {
    try {
        const lists = await Promise.all(
            SPIN_SETS.map(set => storage.list(`${folder}/${set}`))
        );
        return lists.flat().reduce((sum, file) => sum + file.size, 0);
    } catch (error) {
        console.error(`[PANEL_STORAGE] вес съёмки ${folder}:`, error);
        return null;
    }
}

/** Удаление файлов — после записи и без отказа: файл-сирота не беда. */
export async function quietly(label: string, run: () => Promise<void>) {
    try {
        await run();
    } catch (error) {
        console.error(`[PANEL_STORAGE] ${label}:`, error);
    }
}

/**
 * Новая вещь (сценарий 1): сразу или с датой выхода (задача 36). Фото —
 * только что загруженные в папку этой вещи. Адрес на витрине строится из
 * названия здесь и больше не меняется (задача 19) — у отложенной он есть
 * уже сейчас, до даты выхода по нему «Страницы нет». Съёмка 360° — своя
 * папка этой вещи, проверенная в хранилище, или никакой (задача 39).
 */
export async function publishItem(
    db: PrismaClient,
    storage: ItemStorage,
    id: string,
    data: ParsedItem,
    now: Date = new Date()
): Promise<ItemResult<PublishCode>> {
    if (!isOwnPhotoPath(id, data.front) || !isOwnPhotoPath(id, data.back)) {
        return { ok: false, code: 'BAD_PHOTO' };
    }

    const existing = await db.product.findUnique({
        where: { id },
        select: { id: true },
    });
    if (existing) return { ok: false, code: 'EXISTS' };

    const spin = await resolveSpin(storage, id, data.spin, null);
    if (!spin.ok) return spin;

    try {
        return await retryOnClash(() =>
            db.$transaction(async tx => {
                const categoryId = await resolveCategory(tx, data.category);
                if (!categoryId)
                    return { ok: false, code: 'NO_CATEGORY' } as const;

                const slug = await freeProductSlug(tx, data.title);
                // Черновик с этим id (задача 37) — та же работа: форма новой
                // вещи осталась открытой в другой вкладке. Вещь и черновик
                // одной работы рядом не живут — черновик уходит.
                await tx.draft.deleteMany({ where: { id } });
                await tx.product.create({
                    data: {
                        id,
                        slug,
                        ...fields(data),
                        categoryId,
                        thumbnailFront: storage.publicUrl(data.front),
                        thumbnailBack: storage.publicUrl(data.back),
                        sequenceFolder: spin.spin.folder,
                        sequenceFrameCount: spin.spin.frames,
                        publishedAt: data.publishedAt ?? now,
                    },
                });
                await replaceSocialLinks(tx, id, data.links);
                return { ok: true, slug } as const;
            })
        );
    } catch (error) {
        // Тот же id успели записать параллельно — вторая вещь не нужна.
        if (isUniqueClash(error)) return { ok: false, code: 'EXISTS' };
        throw error;
    }
}

/**
 * Правка существующей вещи (сценарии 4 и 5). Адрес на витрине не
 * трогается, в том числе при переименовании. Фото — прежний адрес (не
 * меняли, и он из нашего бакета) или только что загруженный файл из
 * папки вещи; иначе `BAD_PHOTO`. Заменённое
 * фото удаляется, **если оно из папки этой вещи** — общие сидовые снимки
 * остаются.
 *
 * **Дата выхода** (задача 36). «Отложить» — дата из формы: опубликованная
 * вещь уходит с витрины до неё (решение владельца 2: это и есть «отложить
 * обратно»). «Сразу» у отложенной — выходит сейчас; у вышедшей дата не
 * трогается, иначе вещь прыгала бы наверх витрины от каждой правки.
 * Пока вещь оплачивают (заказ `PENDING`, срок не вышел), перенос в
 * будущее запрещён — `PAYING`. Проверка и запись — под блокировкой строки
 * вещи (`FOR UPDATE`), как в оформлении: заказ не заведётся между ними.
 *
 * **Съёмка 360°** (задача 39, п. 4–5) проверяется до записи
 * (`resolveSpin`); после записи своя прежняя папка удаляется, если её
 * заменили или убрали. Общая `sequence` сида не удаляется никогда.
 */
export async function updateItem(
    db: PrismaClient,
    storage: ItemStorage,
    id: string,
    data: ParsedItem,
    now: Date = new Date()
): Promise<UpdateResult> {
    const current = await db.product.findUnique({
        where: { id },
        select: {
            slug: true,
            thumbnailFront: true,
            thumbnailBack: true,
            sequenceFolder: true,
            sequenceFrameCount: true,
        },
    });
    if (!current) return { ok: false, code: 'NOT_FOUND' };

    // Неизменённое фото тоже проверяется: на витрину идут только адреса
    // нашего бакета, даже если чужой уже лежит в базе.
    const photo = (value: string, was: string): string | null => {
        if (value === was) return storage.pathOf(was) !== null ? was : null;
        return isOwnPhotoPath(id, value) ? storage.publicUrl(value) : null;
    };
    const front = photo(data.front, current.thumbnailFront);
    const back = photo(data.back, current.thumbnailBack);
    if (!front || !back) return { ok: false, code: 'BAD_PHOTO' };

    const spin = await resolveSpin(storage, id, data.spin, {
        folder: current.sequenceFolder,
        frames: current.sequenceFrameCount,
    });
    if (!spin.ok) return spin;
    /** Папка съёмки в базе перед записью — её и удаляем, если сменилась. */
    let spinBefore = current.sequenceFolder;

    const result = await retryOnClash(() =>
        db.$transaction(async (tx): Promise<UpdateResult> => {
            const locked = await tx.$queryRaw<{ id: string }[]>`
                SELECT id FROM "Product" WHERE id = ${id} FOR UPDATE
            `;
            if (locked.length === 0) return { ok: false, code: 'NOT_FOUND' };
            const { publishedAt: was, sequenceFolder: spinWas } =
                await tx.product.findUniqueOrThrow({
                    where: { id },
                    select: { publishedAt: true, sequenceFolder: true },
                });
            // Съёмку поменяли в другой вкладке, пока шла проверка: «без
            // изменений» относилось к прежней — не пишем поверх.
            if (
                spinWas !== current.sequenceFolder &&
                spin.spin.folder === current.sequenceFolder &&
                spin.spin.folder !== ''
            ) {
                return { ok: false, code: 'BAD_SPIN' };
            }
            spinBefore = spinWas;

            const later = data.publishedAt;
            if (later && later.getTime() > now.getTime()) {
                const paying = (await itemOrders(tx, id)).filter(order =>
                    isActiveCheckout(order, now)
                );
                if (paying.length > 0) {
                    const until = paying
                        .map(order => order.expiresAt)
                        .filter((date): date is Date => date !== null)
                        .sort((a, b) => b.getTime() - a.getTime())[0];
                    return {
                        ok: false,
                        code: 'PAYING',
                        until: until?.toISOString() ?? null,
                    };
                }
            }
            const publishedAt =
                later ?? (was.getTime() > now.getTime() ? now : was);

            const categoryId = await resolveCategory(tx, data.category);
            if (!categoryId) return { ok: false, code: 'NO_CATEGORY' };
            await tx.product.update({
                where: { id },
                data: {
                    ...fields(data),
                    categoryId,
                    thumbnailFront: front,
                    thumbnailBack: back,
                    sequenceFolder: spin.spin.folder,
                    sequenceFrameCount: spin.spin.frames,
                    publishedAt,
                },
            });
            await replaceSocialLinks(tx, id, data.links);
            return { ok: true, slug: current.slug };
        })
    );
    if (!result.ok) return result;

    const replaced = [
        front !== current.thumbnailFront ? current.thumbnailFront : null,
        back !== current.thumbnailBack ? current.thumbnailBack : null,
    ]
        .map(url => (url ? storage.pathOf(url) : null))
        .filter((path): path is string => path !== null)
        .filter(path => isOwnPhotoPath(id, path));
    if (replaced.length > 0) {
        await quietly(`замена фото ${id}`, () => storage.remove(replaced));
    }
    const droppedSpin = droppedSpinFolder(id, spinBefore, spin.spin.folder);
    if (droppedSpin) {
        await quietly(`замена съёмки ${id}`, () =>
            storage.removeFolder(droppedSpin)
        );
    }
    return result;
}

/** Заказ идёт: оплата не завершена и её срок не вышел. */
function isActiveCheckout(
    order: { status: string; expiresAt: Date | null },
    now: Date
): boolean {
    return (
        order.status === 'PENDING' &&
        (order.expiresAt === null || order.expiresAt.getTime() > now.getTime())
    );
}

const SOLD_BY_ORDER = new Set(['PAID', 'SHIPPED']);

/** Заказы вещи — то, что «Продана» сверяет до и под блокировкой. */
type ItemOrder = {
    id: string;
    status: string;
    expiresAt: Date | null;
    stripeSessionId: string | null;
};

async function itemOrders(db: PrismaClient | Tx, id: string) {
    const rows = await db.orderItem.findMany({
        where: { productId: id },
        select: {
            order: {
                select: {
                    id: true,
                    status: true,
                    expiresAt: true,
                    stripeSessionId: true,
                },
            },
        },
    });
    return rows.map(row => row.order as ItemOrder);
}

/** Сколько раз «Продана» догоняет новых покупателей, прежде чем отказать. */
const SOLD_ATTEMPTS = 3;

/**
 * «Продажа вне сайта» — «Продана» (сценарий 6).
 *
 * Отметка ставит `SOLD` и обнуляет бронь. Если по вещи идёт оплата,
 * страница Stripe закрывается, заказ — `CANCELLED` (решение владельца
 * 23 декабря: иначе деньги пришли бы за проданную вещь). Покупатель успел
 * заплатить — отметка не ставится: вещь продана через заказ, его
 * проведёт вебхук. Заказ заведён, а сессии ещё нет (покупатель нажал
 * «Оплатить» секунду назад) — отказ «подождите»: закрыть пока нечего.
 *
 * **Гонка.** Пока закрываются сессии, вебхук `checkout.session.expired`
 * возвращает вещь в продажу, и новый покупатель успевает начать
 * оформление. Поэтому запись `SOLD` — под блокировкой строки вещи
 * (`FOR UPDATE`, как в оформлении: пока она держится, новый заказ не
 * заведётся), и заказы вещи читаются заново. Новый живой заказ — его
 * сессия закрывается и всё повторяется (до `SOLD_ATTEMPTS` раз, потом
 * отказ «подождите»); новый оплаченный — отказ.
 *
 * Снять отметку можно, только если вещь продана не через заказ.
 */
export async function setItemSold(
    db: PrismaClient,
    checkout: CheckoutSessions,
    id: string,
    sold: boolean,
    now: Date
): Promise<ItemResult<SoldCode>> {
    const product = await db.product.findUnique({
        where: { id },
        select: { slug: true, status: true },
    });
    if (!product) return { ok: false, code: 'NOT_FOUND' };
    const { slug } = product;
    let orders = await itemOrders(db, id);

    if (!sold) {
        if (product.status !== 'SOLD') return { ok: true, slug };
        if (orders.some(order => SOLD_BY_ORDER.has(order.status))) {
            return { ok: false, code: 'SOLD_BY_ORDER' };
        }
        await db.product.updateMany({
            where: { id, status: 'SOLD' },
            data: { status: 'AVAILABLE', reservedUntil: null },
        });
        return { ok: true, slug };
    }

    // Оплаченные заказы, что уже были: новый среди них — продажа заказом.
    const paidBefore = new Set(
        orders.filter(o => SOLD_BY_ORDER.has(o.status)).map(o => o.id)
    );
    const paidSince = (list: ItemOrder[]) =>
        list.some(o => SOLD_BY_ORDER.has(o.status) && !paidBefore.has(o.id));
    const closed = new Set<string>();

    for (let attempt = 0; attempt < SOLD_ATTEMPTS; attempt++) {
        if (attempt > 0) orders = await itemOrders(db, id);
        if (paidSince(orders)) return { ok: false, code: 'PAID_MEANWHILE' };

        const active = orders.filter(
            order => isActiveCheckout(order, now) && !closed.has(order.id)
        );
        if (active.some(order => !order.stripeSessionId)) {
            return { ok: false, code: 'CHECKOUT_STARTING' };
        }
        for (const order of active) {
            const outcome = await checkout.expire(order.stripeSessionId!);
            if (outcome === 'paid') {
                return { ok: false, code: 'PAID_MEANWHILE' };
            }
            closed.add(order.id);
        }

        const outcome = await db.$transaction(async tx => {
            const locked = await tx.$queryRaw<{ id: string }[]>`
                SELECT id FROM "Product" WHERE id = ${id} FOR UPDATE
            `;
            if (locked.length === 0) return 'gone' as const;

            const fresh = await itemOrders(tx, id);
            if (paidSince(fresh)) return 'paid' as const;
            if (
                fresh.some(
                    order =>
                        isActiveCheckout(order, now) && !closed.has(order.id)
                )
            ) {
                return 'again' as const;
            }

            if (closed.size > 0) {
                await tx.order.updateMany({
                    where: { id: { in: [...closed] }, status: 'PENDING' },
                    data: { status: 'CANCELLED' },
                });
            }
            await tx.product.update({
                where: { id },
                data: { status: 'SOLD', reservedUntil: null },
            });
            return 'done' as const;
        });

        if (outcome === 'done') return { ok: true, slug };
        if (outcome === 'gone') return { ok: false, code: 'NOT_FOUND' };
        if (outcome === 'paid') return { ok: false, code: 'PAID_MEANWHILE' };
    }
    return { ok: false, code: 'CHECKOUT_STARTING' };
}

/**
 * «Удалить вещь» (сценарий 7). Нельзя, если вещь есть хоть в одном
 * заказе, даже отменённом: на ней держится чек. Иначе вещь уходит из
 * корзин и избранного (каскад схемы), а папка вещи — из хранилища
 * целиком, со съёмкой 360° (задача 39). Общая `sequence` сида лежит вне
 * папки вещи и остаётся.
 */
export async function deleteItem(
    db: PrismaClient,
    storage: ItemStorage,
    id: string
): Promise<ItemResult<DeleteCode>> {
    let result: ItemResult<DeleteCode>;
    try {
        result = await db.$transaction(async tx => {
            const product = await tx.product.findUnique({
                where: { id },
                select: {
                    slug: true,
                    _count: { select: { orderItems: true } },
                },
            });
            if (!product) return { ok: false, code: 'NOT_FOUND' } as const;
            if (product._count.orderItems > 0) {
                return { ok: false, code: 'IN_ORDER' } as const;
            }
            await tx.product.delete({ where: { id } });
            return { ok: true, slug: product.slug } as const;
        });
    } catch (error) {
        // Заказ с этой вещью завели в ту же секунду: связь его не отпустит.
        if (
            error instanceof Prisma.PrismaClientKnownRequestError &&
            error.code === 'P2003'
        ) {
            return { ok: false, code: 'IN_ORDER' };
        }
        throw error;
    }

    if (result.ok) {
        await quietly(`папка ${id}`, () =>
            storage.removeFolder(itemFolder(id))
        );
    }
    return result;
}

/** Карточка «Состояние» правки (`b41`). */
export interface ItemState {
    status: 'AVAILABLE' | 'RESERVED' | 'SOLD';
    state: PanelItemState;
    reservedUntil: Date | null;
    favorites: number;
    carts: number;
    /** Из корзин — у вошедших: про гостя известна только метка в куке. */
    cartsSignedIn: number;
    /**
     * Сколько разных людей держат вещь в корзине или избранном: вошедший
     * по учётной записи, гость по метке в куке. Это число называет
     * предупреждение об удалении.
     */
    people: number;
    createdAt: Date;
    /** Дата выхода (задача 36): в будущем — вещь отложена. */
    publishedAt: Date;
    slug: string;
    /** Идёт оплата — до какого времени покупатель её завершает. */
    activeCheckoutUntil: Date | null;
    /** Продана через заказ — снять «Продана» нельзя. */
    soldByOrder: boolean;
    /** Есть хоть в одном заказе — удалить нельзя. */
    inOrders: boolean;
}

export async function loadItemState(
    db: PrismaClient,
    id: string,
    now: Date
): Promise<ItemState | null> {
    const holder = { userId: true, guestId: true } as const;
    const [product, cartsSignedIn, favoriteRows, cartRows] = await Promise.all([
        db.product.findUnique({
            where: { id },
            select: {
                slug: true,
                status: true,
                reservedUntil: true,
                createdAt: true,
                publishedAt: true,
                _count: { select: { favorites: true, cartItems: true } },
                orderItems: {
                    select: {
                        order: { select: { status: true, expiresAt: true } },
                    },
                },
            },
        }),
        db.cartItem.count({ where: { productId: id, userId: { not: null } } }),
        db.favorite.findMany({ where: { productId: id }, select: holder }),
        db.cartItem.findMany({ where: { productId: id }, select: holder }),
    ]);
    if (!product) return null;

    const people = new Set(
        [...favoriteRows, ...cartRows].map(row =>
            row.userId ? `u:${row.userId}` : `g:${row.guestId}`
        )
    ).size;

    const orders = product.orderItems.map(row => row.order);
    const until = orders
        .filter(order => isActiveCheckout(order, now))
        .map(order => order.expiresAt)
        .filter((date): date is Date => date !== null)
        .sort((a, b) => b.getTime() - a.getTime())[0];

    return {
        status: product.status,
        state: itemState(product, now),
        reservedUntil: product.reservedUntil,
        favorites: product._count.favorites,
        carts: product._count.cartItems,
        cartsSignedIn,
        people,
        createdAt: product.createdAt,
        publishedAt: product.publishedAt,
        slug: product.slug,
        activeCheckoutUntil: until ?? null,
        soldByOrder: orders.some(order => SOLD_BY_ORDER.has(order.status)),
        inOrders: orders.length > 0,
    };
}

/** Поля вещи для формы правки. */
export async function loadItemForEdit(db: PrismaClient, id: string) {
    return db.product.findUnique({
        where: { id },
        select: {
            id: true,
            title: true,
            description: true,
            price: true,
            size: true,
            materials: true,
            categoryId: true,
            thumbnailFront: true,
            thumbnailBack: true,
            publishedAt: true,
            sequenceFolder: true,
            sequenceFrameCount: true,
        },
    });
}

/**
 * Ссылки на публикации для формы правки (задача 38), в порядке
 * добавления. Отдельным запросом, а не связью в `loadItemForEdit`:
 * страница читает его параллельно с остальным — связь добавила бы ещё
 * один последовательный поход в базу, и форма после «Сохранить»
 * обновлялась бы дольше.
 */
export function loadItemLinks(db: PrismaClient, id: string) {
    return db.productSocialLink.findMany({
        where: { productId: id },
        orderBy: { position: 'asc' },
        select: { network: true, url: true },
    });
}

/**
 * Списки формы (`b41`, «Категория и размер — выбор, а не печать»):
 * категории с числом вещей (пустые тоже) и размеры, уже встречающиеся у
 * вещей, с числом. Своей таблицы у размеров нет — это `distinct` по
 * полю.
 */
export async function loadFormOptions(db: PrismaClient): Promise<{
    categories: { id: string; name: string; count: number }[];
    sizes: { size: string; count: number }[];
}> {
    const [categories, sizes] = await Promise.all([
        db.category.findMany({
            orderBy: { name: 'asc' },
            select: {
                id: true,
                name: true,
                _count: { select: { products: true } },
            },
        }),
        db.product.groupBy({ by: ['size'], _count: { _all: true } }),
    ]);
    return {
        categories: categories.map(({ _count, ...category }) => ({
            ...category,
            count: _count.products,
        })),
        sizes: sizes
            .map(row => ({ size: row.size, count: row._count._all }))
            .sort((a, b) => a.size.localeCompare(b.size, 'ru')),
    };
}
