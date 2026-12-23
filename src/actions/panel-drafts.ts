'use server';

import { revalidatePath } from 'next/cache';

import { viewerIsAdmin } from '@/lib/admin';
import { isItemId } from '@/lib/item-photos';
import { itemStorage } from '@/lib/item-storage';
import {
    deleteDraft,
    publishDraft,
    saveDraft,
    type DraftSaveMode,
    type PublishDraftCode,
    type SaveDraftCode,
} from '@/lib/panel-draft-service';
import { parseDraftInput } from '@/lib/panel-drafts';
import { parseItemInput, type ItemErrors } from '@/lib/panel-item-form';
import { prisma } from '@/lib/prisma';

/**
 * Экшены черновиков (задача 37, лист `b42`) — по образцу экшенов формы
 * вещи (`panel-items.ts`):
 *
 * - **замок в каждом экшене** (п. 2, сценарий 10): роль — из базы на
 *   каждый вызов; без неё — `FORBIDDEN`, ничего не пишется;
 * - аргументы от клиента проверяются здесь: id, вид сохранения, поля —
 *   у черновика пустые допустимы, введённое проверяется (сценарий 6), у
 *   публикации — та же проверка, что у формы новой вещи;
 * - после записи обновляется вся панель (`layout`): счётчик «Черновики N»
 *   живёт в шапке; публикация обновляет и витрину;
 * - отвечают результатом, а не исключением: форма показывает ошибку у
 *   поля или тост.
 */

type Refusal = { ok: false; code: 'FORBIDDEN' | 'INVALID' | 'INTERNAL' };
type Invalid = { ok: false; code: 'INVALID'; errors: ItemErrors };

export type SaveDraftActionResult =
    | { ok: true }
    | Refusal
    | Invalid
    | { ok: false; code: SaveDraftCode };
export type PublishDraftActionResult =
    | { ok: true; slug: string }
    | Refusal
    | Invalid
    | { ok: false; code: PublishDraftCode };
export type DeleteDraftActionResult =
    | { ok: true }
    | Refusal
    | { ok: false; code: 'GONE' };

const FORBIDDEN = { ok: false, code: 'FORBIDDEN' } as const;
const INVALID = { ok: false, code: 'INVALID' } as const;
const INTERNAL = { ok: false, code: 'INTERNAL' } as const;

const MODES: readonly DraftSaveMode[] = ['new', 'draft'];

/** Вся панель: шапка со счётчиками, «Вещи», «Черновики», формы. */
function refreshPanel() {
    revalidatePath('/[locale]/panel', 'layout');
}

/** Опубликованная вещь — ещё и на витрине. */
function refreshStorefront() {
    revalidatePath('/[locale]', 'page');
    revalidatePath('/[locale]/shop', 'page');
    revalidatePath('/[locale]/product/[slug]', 'page');
}

function failed(label: string, error: unknown) {
    console.error(`[PANEL_DRAFT] ${label}:`, error);
    return INTERNAL;
}

/**
 * «Сохранить черновиком» (п. 5): из формы новой вещи (`new`) — черновик
 * заводится с id формы; из формы черновика (`draft`) — сохраняется.
 */
export async function saveDraftAction(
    itemId: string,
    input: unknown,
    mode: DraftSaveMode
): Promise<SaveDraftActionResult> {
    if (!(await viewerIsAdmin())) return FORBIDDEN;
    if (!isItemId(itemId) || !MODES.includes(mode)) return INVALID;
    const parsed = parseDraftInput(input);
    if (!parsed.ok) return { ...INVALID, errors: parsed.errors };

    try {
        const result = await saveDraft(
            prisma,
            itemStorage(),
            itemId,
            parsed.data,
            mode
        );
        if (result.ok) refreshPanel();
        return result;
    } catch (error) {
        return failed(`сохранение ${itemId}`, error);
    }
}

/**
 * «Опубликовать» из формы черновика (п. 6): сразу или с датой выхода.
 * Неполный черновик не публикуется — `INVALID` с полями, как у формы.
 */
export async function publishDraftAction(
    itemId: string,
    input: unknown
): Promise<PublishDraftActionResult> {
    if (!(await viewerIsAdmin())) return FORBIDDEN;
    if (!isItemId(itemId)) return INVALID;
    const now = new Date();
    const parsed = parseItemInput(input, now);
    if (!parsed.ok) return { ...INVALID, errors: parsed.errors };

    try {
        const result = await publishDraft(
            prisma,
            itemStorage(),
            itemId,
            parsed.data,
            now
        );
        if (result.ok) {
            refreshPanel();
            refreshStorefront();
        }
        return result;
    } catch (error) {
        return failed(`публикация ${itemId}`, error);
    }
}

/** «Удалить черновик» (п. 7): поштучно, удаляется всегда. */
export async function deleteDraftAction(
    itemId: string
): Promise<DeleteDraftActionResult> {
    if (!(await viewerIsAdmin())) return FORBIDDEN;
    if (!isItemId(itemId)) return INVALID;

    try {
        const result = await deleteDraft(prisma, itemStorage(), itemId);
        if (result.ok) refreshPanel();
        return result;
    } catch (error) {
        return failed(`удаление ${itemId}`, error);
    }
}
