import type { PrismaClient } from '@/generated/prisma';

import { isOwnPhotoPath, itemFolder } from './item-photos';
import type { DraftCard, ParsedDraft } from './panel-drafts';
import type { ParsedItem } from './panel-item-form';
import {
    droppedSpinFolder,
    freeProductSlug,
    isUniqueClash,
    quietly,
    replaceSocialLinks,
    resolveCategory,
    resolveSpin,
    retryOnClash,
    type ItemStorage,
    type SpinCode,
    type StoredSpin,
    type Tx,
} from './panel-item-service';

/**
 * Черновики — запись (задача 37, лист `b42`). Без экрана и без замка:
 * замок, разбор аргументов и обновление панели — в экшенах
 * (`src/actions/panel-drafts.ts`). Хранилище приходит снаружи — тесты
 * подставляют заглушку, которая записывает удаления.
 */

type Fail<C extends string> = { ok: false; code: C };

/**
 * - `EXISTS` — вещь с этим id уже опубликована: черновиком её не вернуть
 *   (решение владельца 23 декабря, задача 36);
 * - `GONE` — черновика уже нет: его опубликовали или удалили в другой
 *   вкладке;
 * - `BAD_PHOTO` — фото не из папки этого черновика;
 * - `NO_CATEGORY` — выбранной категории больше нет;
 * - `BAD_SPIN`, `SPIN_MISSING` — съёмка 360° не этой папки, не того вида
 *   или лежит не целиком (задача 39).
 */
export type SaveDraftCode =
    | 'EXISTS'
    | 'GONE'
    | 'BAD_PHOTO'
    | 'NO_CATEGORY'
    | SpinCode;
export type SaveDraftResult = { ok: true } | Fail<SaveDraftCode>;
export type PublishDraftCode = 'GONE' | 'BAD_PHOTO' | 'NO_CATEGORY' | SpinCode;
export type PublishDraftResult =
    | { ok: true; slug: string }
    | Fail<PublishDraftCode>;
export type DeleteDraftResult = { ok: true } | Fail<'GONE'>;

/** Откуда сохраняют: форма новой вещи или форма черновика. */
export type DraftSaveMode = 'new' | 'draft';

/**
 * Фото черновика (п. 5: «фото только из папки этого черновика»): прежний
 * адрес — если он из папки этого черновика; только что загруженный
 * файл — если путь из неё же. Пусто — пусто. Иначе `undefined`: отказ.
 */
function draftPhoto(
    storage: ItemStorage,
    id: string,
    value: string | null,
    was: string | null
): string | null | undefined {
    if (value === null) return null;
    if (value === was || value.startsWith('http')) {
        const path = storage.pathOf(value);
        return path !== null && isOwnPhotoPath(id, path) ? value : undefined;
    }
    return isOwnPhotoPath(id, value) ? storage.publicUrl(value) : undefined;
}

/**
 * Свои фото, которые запись перестала держать: заменённые или убранные.
 * Удаляются после записи и без отказа — файл-сирота не беда.
 */
function droppedPhotos(
    storage: ItemStorage,
    id: string,
    before: (string | null)[],
    after: (string | null)[]
): string[] {
    return before
        .filter((url): url is string => url !== null && !after.includes(url))
        .map(url => storage.pathOf(url))
        .filter((path): path is string => path !== null)
        .filter(path => isOwnPhotoPath(id, path));
}

/** Съёмка черновика сейчас — до записи, без блокировки. */
async function draftSpin(
    db: PrismaClient,
    id: string
): Promise<StoredSpin | null> {
    const row = await db.draft.findUnique({
        where: { id },
        select: { sequenceFolder: true, sequenceFrameCount: true },
    });
    return row
        ? { folder: row.sequenceFolder, frames: row.sequenceFrameCount }
        : null;
}

/**
 * Съёмку черновика поменяли в другой вкладке, пока шла проверка: «без
 * изменений» относилось к прежней папке — такую запись не делаем.
 */
function spinRaced(
    checked: StoredSpin | null,
    locked: string,
    resolved: StoredSpin
): boolean {
    const before = checked?.folder ?? '';
    return locked !== before && resolved.folder === before && before !== '';
}

/**
 * Категория черновика: из нынешних — связью; новая — именем, сама
 * категория заводится при публикации (решение владельца 23 декабря), если
 * только такое имя уже не есть (без учёта регистра) — тогда связь с ней.
 */
async function draftCategory(
    tx: Tx,
    choice: ParsedDraft['category']
): Promise<
    { categoryId: string | null; categoryName: string | null } | 'missing'
> {
    if (!choice) return { categoryId: null, categoryName: null };
    if (choice.kind === 'existing') {
        const found = await tx.category.findUnique({
            where: { id: choice.id },
            select: { id: true },
        });
        return found ? { categoryId: found.id, categoryName: null } : 'missing';
    }
    const same = await tx.category.findFirst({
        where: { name: { equals: choice.name, mode: 'insensitive' } },
        select: { id: true },
    });
    return same
        ? { categoryId: same.id, categoryName: null }
        : { categoryId: null, categoryName: choice.name };
}

/**
 * «Сохранить черновиком» (п. 5, сценарии 1 и 6). Из формы новой вещи —
 * черновик заводится с id формы (папка фото не переезжает); повторное
 * нажатие обновляет тот же. Из формы черновика — только если он ещё есть:
 * опубликованный или удалённый в другой вкладке не воскресает.
 *
 * Запись — под блокировкой строки черновика: два сохранения подряд не
 * перепутают, какие фото удалять.
 *
 * **Съёмка 360°** (задача 39, п. 6): только загруженная целиком — форма
 * присылает её или `null`; папка и файлы проверяются до записи, как у
 * вещи. Заменённая или убранная своя папка удаляется после записи.
 */
export async function saveDraft(
    db: PrismaClient,
    storage: ItemStorage,
    id: string,
    data: ParsedDraft,
    mode: DraftSaveMode
): Promise<SaveDraftResult> {
    const checked = await draftSpin(db, id);
    const spin = await resolveSpin(storage, id, data.spin, checked);
    if (!spin.ok) return spin;

    const result = await db
        .$transaction(
            async (
                tx
            ): Promise<
                | Fail<SaveDraftCode>
                | { ok: true; dropped: string[]; droppedSpin: string | null }
            > => {
                const published = await tx.product.findUnique({
                    where: { id },
                    select: { id: true },
                });
                if (published) {
                    return {
                        ok: false,
                        code: mode === 'new' ? 'EXISTS' : 'GONE',
                    };
                }

                const locked = await tx.$queryRaw<
                    {
                        thumbnailFront: string | null;
                        thumbnailBack: string | null;
                        sequenceFolder: string;
                    }[]
                >`
                SELECT "thumbnailFront", "thumbnailBack", "sequenceFolder"
                FROM "Draft" WHERE id = ${id} FOR UPDATE
            `;
                const current = locked[0] ?? null;
                if (!current && mode === 'draft')
                    return { ok: false, code: 'GONE' };
                const spinWas = current?.sequenceFolder ?? '';
                if (spinRaced(checked, spinWas, spin.spin)) {
                    return { ok: false, code: 'BAD_SPIN' };
                }

                const front = draftPhoto(
                    storage,
                    id,
                    data.front,
                    current?.thumbnailFront ?? null
                );
                const back = draftPhoto(
                    storage,
                    id,
                    data.back,
                    current?.thumbnailBack ?? null
                );
                if (front === undefined || back === undefined) {
                    return { ok: false, code: 'BAD_PHOTO' };
                }

                const category = await draftCategory(tx, data.category);
                if (category === 'missing') {
                    return { ok: false, code: 'NO_CATEGORY' };
                }

                const fields = {
                    title: data.title,
                    description: data.description,
                    price: data.price,
                    size: data.size,
                    materials: data.materials,
                    ...category,
                    thumbnailFront: front,
                    thumbnailBack: back,
                    // Как ввели, неверные тоже (задача 38, решение 5 декабря).
                    socialLinks: data.links.map(link => ({ ...link })),
                    sequenceFolder: spin.spin.folder,
                    sequenceFrameCount: spin.spin.frames,
                };
                if (current) {
                    await tx.draft.update({ where: { id }, data: fields });
                } else {
                    await tx.draft.create({ data: { id, ...fields } });
                }

                return {
                    ok: true,
                    dropped: current
                        ? droppedPhotos(
                              storage,
                              id,
                              [current.thumbnailFront, current.thumbnailBack],
                              [front, back]
                          )
                        : [],
                    droppedSpin: droppedSpinFolder(
                        id,
                        spinWas,
                        spin.spin.folder
                    ),
                };
            }
        )
        .catch(error => {
            // Тот же id завели параллельно (двойное нажатие в форме новой
            // вещи) — черновик уже есть, это и было нужно.
            if (isUniqueClash(error)) {
                return { ok: true as const, dropped: [], droppedSpin: null };
            }
            throw error;
        });

    if (!result.ok) return result;
    if (result.dropped.length > 0) {
        await quietly(`фото черновика ${id}`, () =>
            storage.remove(result.dropped)
        );
    }
    const { droppedSpin } = result;
    if (droppedSpin) {
        await quietly(`съёмка черновика ${id}`, () =>
            storage.removeFolder(droppedSpin)
        );
    }
    return { ok: true };
}

/**
 * Публикация черновика (п. 6, сценарии 3–5) — переход: в одной
 * транзакции черновик читается под блокировкой, создаётся вещь с тем же
 * `id`, адресом из названия и датой выхода, черновик удаляется.
 *
 * Публикуется то, что сейчас в форме (`data`, уже проверено той же
 * схемой, что у формы новой вещи), — в том числе не сохранённое
 * черновиком. Фото — прежние адреса черновика или только что
 * загруженные файлы его папки; заменённые удаляются после записи.
 *
 * Вторая вкладка или повторный вызов ждёт блокировку, а после неё
 * черновика уже нет — `GONE`, вторая вещь не создаётся.
 *
 * Съёмка 360° переносится на вещь (задача 39, п. 6): та, что в черновике,
 * — без повторного похода в хранилище; новая из формы — с той же
 * проверкой, что у вещи. Заменённая папка черновика удаляется после.
 */
export async function publishDraft(
    db: PrismaClient,
    storage: ItemStorage,
    id: string,
    data: ParsedItem,
    now: Date = new Date()
): Promise<PublishDraftResult> {
    const checked = await draftSpin(db, id);
    if (!checked) return { ok: false, code: 'GONE' };
    const spin = await resolveSpin(storage, id, data.spin, checked);
    if (!spin.ok) return spin;

    let result:
        | Fail<PublishDraftCode>
        | {
              ok: true;
              slug: string;
              dropped: string[];
              droppedSpin: string | null;
          };
    try {
        result = await retryOnClash(() =>
            db.$transaction(async tx => {
                const locked = await tx.$queryRaw<
                    {
                        thumbnailFront: string | null;
                        thumbnailBack: string | null;
                        sequenceFolder: string;
                    }[]
                >`
                    SELECT "thumbnailFront", "thumbnailBack", "sequenceFolder"
                    FROM "Draft" WHERE id = ${id} FOR UPDATE
                `;
                const current = locked[0];
                if (!current) return { ok: false, code: 'GONE' } as const;
                if (spinRaced(checked, current.sequenceFolder, spin.spin)) {
                    return { ok: false, code: 'BAD_SPIN' } as const;
                }

                const front = draftPhoto(
                    storage,
                    id,
                    data.front,
                    current.thumbnailFront
                );
                const back = draftPhoto(
                    storage,
                    id,
                    data.back,
                    current.thumbnailBack
                );
                if (!front || !back) {
                    return { ok: false, code: 'BAD_PHOTO' } as const;
                }

                const categoryId = await resolveCategory(tx, data.category);
                if (!categoryId) {
                    return { ok: false, code: 'NO_CATEGORY' } as const;
                }

                const slug = await freeProductSlug(tx, data.title);
                await tx.product.create({
                    data: {
                        id,
                        slug,
                        title: data.title,
                        description: data.description,
                        price: data.price,
                        size: data.size,
                        materials: data.materials,
                        categoryId,
                        thumbnailFront: front,
                        thumbnailBack: back,
                        sequenceFolder: spin.spin.folder,
                        sequenceFrameCount: spin.spin.frames,
                        publishedAt: data.publishedAt ?? now,
                    },
                });
                // Ссылки — из формы, проверенные, как у новой вещи (задача 38).
                await replaceSocialLinks(tx, id, data.links);
                await tx.draft.delete({ where: { id } });

                return {
                    ok: true,
                    slug,
                    dropped: droppedPhotos(
                        storage,
                        id,
                        [current.thumbnailFront, current.thumbnailBack],
                        [front, back]
                    ),
                    droppedSpin: droppedSpinFolder(
                        id,
                        current.sequenceFolder,
                        spin.spin.folder
                    ),
                } as const;
            })
        );
    } catch (error) {
        // Вещь с этим id успели создать в ту же секунду — черновика уже нет.
        if (isUniqueClash(error)) return { ok: false, code: 'GONE' };
        throw error;
    }

    if (!result.ok) return result;
    const { dropped, droppedSpin, slug } = result;
    if (dropped.length > 0) {
        await quietly(`фото черновика ${id}`, () => storage.remove(dropped));
    }
    if (droppedSpin) {
        await quietly(`съёмка черновика ${id}`, () =>
            storage.removeFolder(droppedSpin)
        );
    }
    return { ok: true, slug };
}

/**
 * «Удалить черновик» (п. 7, сценарий 7): удаляется всегда — его не держит
 * ни чек, ни чужая корзина.
 *
 * **Порядок — сначала запись, потом файлы.** Запись удаляется одним
 * запросом: черновик либо есть целиком, либо его нет. Папка `shop/<id>/`
 * — со съёмкой 360°, со вложенными (задача 39) — чистится после и без
 * отказа: если хранилище упало, файлы остаются
 * сиротами (уборка — чек-лист запуска), но полуживого черновика без фото
 * в разделе нет. Обратный порядок при сбое базы оставил бы именно его.
 *
 * Черновика уже нет (опубликован, удалён) — `GONE`, и папку не трогаем:
 * у опубликованной вещи в ней лежат фото витрины.
 */
export async function deleteDraft(
    db: PrismaClient,
    storage: ItemStorage,
    id: string
): Promise<DeleteDraftResult> {
    const { count } = await db.draft.deleteMany({ where: { id } });
    if (count === 0) return { ok: false, code: 'GONE' };

    await quietly(`папка черновика ${id}`, () =>
        storage.removeFolder(itemFolder(id))
    );
    return { ok: true };
}

/** Раздел «Черновики» (`b42`): все, новые сверху, без сортировки. */
export async function loadDrafts(db: PrismaClient): Promise<DraftCard[]> {
    const rows = await db.draft.findMany({
        orderBy: { createdAt: 'desc' },
        select: {
            id: true,
            title: true,
            description: true,
            price: true,
            size: true,
            categoryName: true,
            category: { select: { name: true } },
            thumbnailFront: true,
            thumbnailBack: true,
            createdAt: true,
        },
    });
    return rows.map(({ category, categoryName, ...row }) => ({
        ...row,
        categoryName: category?.name ?? categoryName,
    }));
}

/** Черновик для формы; `null` — его нет (опубликован, удалён, чужой id). */
export async function loadDraftForEdit(db: PrismaClient, id: string) {
    return db.draft.findUnique({
        where: { id },
        select: {
            id: true,
            title: true,
            description: true,
            price: true,
            size: true,
            materials: true,
            categoryId: true,
            categoryName: true,
            thumbnailFront: true,
            thumbnailBack: true,
            socialLinks: true,
            sequenceFolder: true,
            sequenceFrameCount: true,
            updatedAt: true,
        },
    });
}

/** Число в шапке панели: «Черновики N» (`b43`). */
export function countDrafts(db: PrismaClient): Promise<number> {
    return db.draft.count();
}
