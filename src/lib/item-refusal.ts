import type {
    PublishDraftActionResult,
    SaveDraftActionResult,
} from '@/actions/panel-drafts';
import type { PublishResult, SaveResult } from '@/actions/panel-items';

/**
 * Коды отказа «Опубликовать», «Сохранить» и «Сохранить черновиком»
 * (задача 37).
 */
export type FormRefusal = Extract<
    | PublishResult
    | SaveResult
    | SaveDraftActionResult
    | PublishDraftActionResult,
    { ok: false }
>['code'];

/**
 * Текст отказа экшена формы вещи — ключ в `panel.form` словаря (доводка
 * задачи 35, п. 2: каждый отказ доходит до владельца). `Record` по всем
 * кодам: новый код в экшене без текста здесь не соберётся.
 */
const KEYS: Record<FormRefusal, string> = {
    FORBIDDEN: 'refusal.forbidden',
    INVALID: 'refusal.invalid',
    INTERNAL: 'refusal.internal',
    EXISTS: 'refusal.exists',
    BAD_PHOTO: 'refusal.badPhoto',
    NO_CATEGORY: 'refusal.noCategory',
    NOT_FOUND: 'refusal.notFound',
    // Со временем — форма подставляет `{time}` сама (`item-form.tsx`).
    PAYING: 'refusal.paying',
    // Черновик опубликовали или удалили в другой вкладке (задача 37).
    GONE: 'refusal.gone',
    // Съёмка 360° не этой вещи или лежит не целиком (задача 39).
    BAD_SPIN: 'refusal.badSpin',
    SPIN_MISSING: 'refusal.spinMissing',
};

export function refusalKey(code: FormRefusal): string {
    return KEYS[code] ?? KEYS.INTERNAL;
}
