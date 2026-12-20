// Полные метаданные (`/max`), а не облегчённые по умолчанию: только в них
// есть тип номера. Облегчённые знают лишь длины и общий шаблон страны.
import { parsePhoneNumberFromString } from 'libphonenumber-js/max';
import { z } from 'zod';

/**
 * Номера, по которым курьер дозвонится до человека: мобильный и
 * городской (решение владельца 20 декабря, вторая доводка). Голосовая
 * почта, бесплатные, платные и служебные — неверные, хоть и существуют:
 * «+39 320 123 4567 89» — итальянская голосовая почта, и для доставки он
 * — «Проверьте номер».
 */
const REACHABLE_TYPES = new Set([
    'MOBILE',
    'FIXED_LINE',
    'FIXED_LINE_OR_MOBILE',
]);

export function isReachablePhone(phone: string): boolean {
    const parsed = parsePhoneNumberFromString(phone);
    const type = parsed?.isValid() ? parsed.getType() : undefined;
    return !!type && REACHABLE_TYPES.has(type);
}

/** Самый длинный номер E.164 — 15 цифр вместе с кодом страны. */
const E164_MAX_DIGITS = 15;

/**
 * Можно ли дописать неверный номер до верного своей страны (вторая
 * доводка задачи 32). Длина номеров страны тут не помощник: в Италии
 * бывают и шестизначные, так что недописанный мобильный «+39 320 1234»
 * для библиотеки уже «не короткий». Поэтому — пробуем дописать: к цифрам
 * номера добавляем 1…(15 − их число) цифр — подряд одну и ту же или
 * по возрастанию с любой, — и спрашиваем, верен ли такой номер
 * (`isReachablePhone`). Хватило одного верного — обрывок дописывается. Не нашлось —
 * мешают лишние цифры, невозможный код или начало: дописыванием не
 * исправить. Перебор — не больше 280 проверок, на деле — доли
 * миллисекунды, пара миллисекунд в худшем случае.
 */
function canCompletePhone(phone: string): boolean {
    const compact = phone.replace(/[\s().-]/g, '');
    if (!/^\+\d+$/.test(compact)) return false;
    const digits = compact.slice(1);

    for (let extra = 1; extra <= E164_MAX_DIGITS - digits.length; extra++) {
        for (let first = 0; first < 10; first++) {
            const same = String(first).repeat(extra);
            let rising = '';
            for (let i = 0; i < extra; i++) rising += (first + i) % 10;
            if (
                isReachablePhone(`+${digits}${same}`) ||
                isReachablePhone(`+${digits}${rising}`)
            ) {
                return true;
            }
        }
    }
    return false;
}

/**
 * Схема контактных данных покупателя для Checkout — и для плашки «Мои
 * данные» в профиле (задача 32): разделы плашки вырезаны отсюда `pick`.
 * Телефон приходит из react-phone-number-input в формате E.164
 * (+34612345678) и проверяется по правилам своей страны: верен только
 * мобильный или городской (`isReachablePhone`).
 */
export const customerInfoSchema = z.object({
    firstName: z
        .string()
        .trim()
        .min(2, 'Имя должно содержать минимум 2 символа')
        .max(50, 'Слишком длинное имя'),

    lastName: z
        .string()
        .trim()
        .min(2, 'Фамилия должна содержать минимум 2 символа')
        .max(50, 'Слишком длинная фамилия'),

    email: z
        .string()
        .trim()
        .toLowerCase()
        .email('Некорректный email адрес')
        .max(255, 'Email слишком длинный'),

    // Пустой — своя ошибка; неверный — одна из двух (решение владельца
    // 20 декабря, лист `b38`; вторая доводка): дописывается до верного —
    // «Введите номер полностью», не исправить дописыванием (лишние цифры,
    // невозможный код или начало) — «Проверьте номер». Одно правило для
    // оформления и профиля.
    phone: z
        .string()
        .trim()
        .min(1, 'Введите номер телефона')
        .superRefine((phone, ctx) => {
            if (!phone || isReachablePhone(phone)) return;
            ctx.addIssue({
                code: 'custom',
                message: canCompletePhone(phone)
                    ? 'Введите номер полностью'
                    : 'Проверьте номер',
            });
        }),
    // адрес доставки
    country: z
        .string()
        .trim()
        .min(1, 'Выберите или укажите страну')
        .max(100, 'Название страны слишком длинное'),

    city: z
        .string()
        .trim()
        .min(1, 'Город обязателен')
        .max(100, 'Название города слишком длинное'),

    postalCode: z
        .string()
        .trim()
        .min(1, 'Индекс обязателен')
        .max(20, 'Слишком длинный индекс'),

    street: z
        .string()
        .trim()
        .min(1, 'Улица и номер дома обязательны')
        .max(200, 'Слишком длинный адрес'),

    state: z
        .string()
        .trim()
        .max(100, 'Слишком длинное название региона')
        .optional(),
});

export type CustomerInfo = z.infer<typeof customerInfoSchema>;
