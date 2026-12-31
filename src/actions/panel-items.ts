'use server';

import { randomBytes } from 'node:crypto';

import { revalidatePath } from 'next/cache';

import { viewerIsAdmin } from '@/lib/admin';
import { stripeCheckoutSessions } from '@/lib/checkout-sessions';
import {
    isItemId,
    isPhotoSide,
    newPhotoPath,
    type PhotoSide,
} from '@/lib/item-photos';
import { itemStorage } from '@/lib/item-storage';
import { parseItemInput, type ItemErrors } from '@/lib/panel-item-form';
import {
    deleteItem,
    publishItem,
    setItemSold,
    updateItem,
    type DeleteCode,
    type PayingRefusal,
    type PublishCode,
    type SoldCode,
    type UpdateCode,
} from '@/lib/panel-item-service';
import { prisma } from '@/lib/prisma';
import { SPIN_BATCH, type SpinTicket } from '@/lib/spin-upload';
import {
    framePath,
    isOwnSpinFolder,
    isSpinSet,
    newSpinFolder,
    SPIN_MAX_FRAMES,
} from '@/lib/three-sixty';

/**
 * Экшены формы вещи панели (задача 35, лист `b41`).
 *
 * - **Замок в каждом экшене** (п. 1, сценарий 8): роль — из базы на каждый
 *   вызов (`viewerIsAdmin`). Без роли — `FORBIDDEN`, а не `notFound()`:
 *   экшен вызывают и напрямую, минуя страницу, и ему нужен ответ.
 * - Аргументы приходят от клиента: id вещи, сторона фото и поля
 *   проверяются здесь, той же схемой, что в форме.
 * - После каждой записи витрина видит правку сразу (п. 11): главная,
 *   каталог, страница вещи и «Вещи» панели.
 * - Отвечают результатом, а не исключением: форма показывает ошибку у
 *   поля или тост.
 */

type Refusal = { ok: false; code: 'FORBIDDEN' | 'INVALID' | 'INTERNAL' };
type Invalid = { ok: false; code: 'INVALID'; errors: ItemErrors };

export type UploadTicket = { ok: true; path: string; token: string } | Refusal;
export type SpinTickets =
    | { ok: true; folder: string; tickets: SpinTicket[] }
    | Refusal;
export type PublishResult =
    | { ok: true; slug: string }
    | Refusal
    | Invalid
    | { ok: false; code: PublishCode };
export type SaveResult =
    | { ok: true; slug: string }
    | Refusal
    | Invalid
    | { ok: false; code: UpdateCode }
    | PayingRefusal;
export type SoldResult =
    | { ok: true; slug: string }
    | Refusal
    | { ok: false; code: SoldCode };
export type DeleteResult =
    | { ok: true; slug: string }
    | Refusal
    | { ok: false; code: DeleteCode };

const FORBIDDEN = { ok: false, code: 'FORBIDDEN' } as const;
const INVALID = { ok: false, code: 'INVALID' } as const;
const INTERNAL = { ok: false, code: 'INTERNAL' } as const;

function refreshStorefront() {
    revalidatePath('/[locale]', 'page');
    revalidatePath('/[locale]/shop', 'page');
    revalidatePath('/[locale]/product/[slug]', 'page');
    revalidatePath('/[locale]/panel', 'page');
}

/** Ошибка без подробностей наружу: в лог — целиком. */
function failed(label: string, error: unknown) {
    console.error(`[PANEL_ITEM] ${label}:`, error);
    return INTERNAL;
}

/**
 * Одноразовая ссылка на загрузку фото в папку вещи. Имя файла выбирает
 * сервер: клиент не может положить файл в чужую папку или поверх чужого.
 */
export async function requestPhotoUpload(
    itemId: string,
    side: PhotoSide
): Promise<UploadTicket> {
    if (!(await viewerIsAdmin())) return FORBIDDEN;
    if (!isItemId(itemId) || !isPhotoSide(side)) return INVALID;

    const path = newPhotoPath(itemId, side, randomBytes(6).toString('hex'));
    try {
        const ticket = await itemStorage().signUpload(path);
        return { ok: true, ...ticket };
    } catch (error) {
        return failed(`ссылка на загрузку ${path}`, error);
    }
}

/**
 * Ссылки на загрузку съёмки 360° — пачкой (задача 39, п. 3; сценарии 6 и
 * 11). Клиент называет только набор и номер кадра; путь —
 * `shop/<id>/360-<хвост>/<набор>/<NNN>.webp` — строит сервер. Первая
 * пачка (`folder` — `null`) заводит папку, своя у каждой загрузки;
 * следующие — в неё же, и только если она этой вещи и того вида, что
 * выдаёт сервер. Пачка — до `SPIN_BATCH` файлов, без повторов.
 */
export async function requestSpinUpload(
    itemId: string,
    folder: string | null,
    files: { set: string; frame: number }[]
): Promise<SpinTickets> {
    if (!(await viewerIsAdmin())) return FORBIDDEN;
    if (!isItemId(itemId)) return INVALID;
    if (folder !== null && !isOwnSpinFolder(itemId, folder)) return INVALID;
    if (
        !Array.isArray(files) ||
        files.length === 0 ||
        files.length > SPIN_BATCH
    ) {
        return INVALID;
    }
    const keys = new Set<string>();
    for (const file of files) {
        if (
            !file ||
            !isSpinSet(file.set) ||
            !Number.isInteger(file.frame) ||
            file.frame < 1 ||
            file.frame > SPIN_MAX_FRAMES
        ) {
            return INVALID;
        }
        const key = `${file.set}/${file.frame}`;
        if (keys.has(key)) return INVALID;
        keys.add(key);
    }

    const target =
        folder ?? newSpinFolder(itemId, randomBytes(6).toString('hex'));
    const listed = files.map(file => ({
        set: file.set as SpinTicket['set'],
        frame: file.frame,
        path: framePath(target, file.set as SpinTicket['set'], file.frame),
    }));
    try {
        const signed = await itemStorage().signUploads(
            listed.map(file => file.path)
        );
        return {
            ok: true,
            folder: target,
            tickets: listed.map((file, index) => ({
                ...file,
                token: signed[index]!.token,
            })),
        };
    } catch (error) {
        return failed(`ссылки на съёмку ${target}`, error);
    }
}

/**
 * «Опубликовать» — новая вещь на витрину сразу или с датой выхода
 * (сценарий 1; задача 36). Дата — римская, проверяется здесь: прошедшая —
 * `INVALID` у поля.
 */
export async function publishItemAction(
    itemId: string,
    input: unknown
): Promise<PublishResult> {
    if (!(await viewerIsAdmin())) return FORBIDDEN;
    if (!isItemId(itemId)) return INVALID;
    const now = new Date();
    const parsed = parseItemInput(input, now);
    if (!parsed.ok) return { ...INVALID, errors: parsed.errors };

    try {
        const result = await publishItem(
            prisma,
            itemStorage(),
            itemId,
            parsed.data,
            now
        );
        if (result.ok) refreshStorefront();
        return result;
    } catch (error) {
        return failed(`публикация ${itemId}`, error);
    }
}

/**
 * «Сохранить» — правка вещи (сценарии 4 и 5), в том числе даты выхода
 * (задача 36): пока вещь оплачивают, перенос в будущее — `PAYING`.
 */
export async function saveItemAction(
    itemId: string,
    input: unknown
): Promise<SaveResult> {
    if (!(await viewerIsAdmin())) return FORBIDDEN;
    if (!isItemId(itemId)) return INVALID;
    const now = new Date();
    const parsed = parseItemInput(input, now);
    if (!parsed.ok) return { ...INVALID, errors: parsed.errors };

    try {
        const result = await updateItem(
            prisma,
            itemStorage(),
            itemId,
            parsed.data,
            now
        );
        if (result.ok) refreshStorefront();
        return result;
    } catch (error) {
        return failed(`правка ${itemId}`, error);
    }
}

/** «Продажа вне сайта» — «Продана» и снятие отметки (сценарий 6). */
export async function setItemSoldAction(
    itemId: string,
    sold: boolean
): Promise<SoldResult> {
    if (!(await viewerIsAdmin())) return FORBIDDEN;
    if (!isItemId(itemId) || typeof sold !== 'boolean') return INVALID;

    try {
        const result = await setItemSold(
            prisma,
            stripeCheckoutSessions,
            itemId,
            sold,
            new Date()
        );
        if (result.ok) refreshStorefront();
        return result;
    } catch (error) {
        return failed(`«Продана» ${itemId}`, error);
    }
}

/** «Удалить вещь» (сценарий 7). */
export async function deleteItemAction(itemId: string): Promise<DeleteResult> {
    if (!(await viewerIsAdmin())) return FORBIDDEN;
    if (!isItemId(itemId)) return INVALID;

    try {
        const result = await deleteItem(prisma, itemStorage(), itemId);
        if (result.ok) refreshStorefront();
        return result;
    } catch (error) {
        return failed(`удаление ${itemId}`, error);
    }
}
