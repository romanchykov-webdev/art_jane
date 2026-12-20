import { type ZodError } from 'zod';

import { customerInfoSchema } from '@/lib/validations/checkout';

/**
 * Разделы плашки «Мои данные» (задача 32, лист `b38`): восемь полей
 * доставки `User`, по разделу за раз.
 *
 * Правила — **те же, что у оформления**: схема каждого раздела вырезана
 * из `customerInfoSchema`, а не написана заново. Иначе в приложении
 * завелось бы два мнения о том, что такое верный телефон: профиль
 * сохранил бы номер, который оформление потом не примет. Тексты ошибок
 * тоже оттуда.
 *
 * Почты здесь нет: она одна на всё — `User.email`, адрес входа, — и в
 * плашке только показана.
 */

export const RECIPIENT_FIELDS = ['firstName', 'lastName', 'phone'] as const;

/** Порядок — как в форме оформления: улица, город с регионом, страна с индексом. */
export const ADDRESS_FIELDS = [
    'street',
    'city',
    'state',
    'country',
    'postalCode',
] as const;

export type RecipientField = (typeof RECIPIENT_FIELDS)[number];
export type AddressField = (typeof ADDRESS_FIELDS)[number];
export type DetailsField = RecipientField | AddressField;

export const detailsSchemas = {
    recipient: customerInfoSchema.pick({
        firstName: true,
        lastName: true,
        phone: true,
    }),
    address: customerInfoSchema.pick({
        street: true,
        city: true,
        state: true,
        country: true,
        postalCode: true,
    }),
} as const;

export type DetailsSection = keyof typeof detailsSchemas;

export const DETAILS_SECTIONS: readonly DetailsSection[] = [
    'recipient',
    'address',
];

export const SECTION_FIELDS: {
    recipient: readonly RecipientField[];
    address: readonly AddressField[];
} = {
    recipient: RECIPIENT_FIELDS,
    address: ADDRESS_FIELDS,
};

/** Восемь полей, как они лежат в `User`: незаполненное — `null`. */
export type StoredDetails = Record<DetailsField, string | null>;

/** Ошибки раздела по полям: первая на поле, текстом из схемы. */
export type DetailsErrors = Partial<Record<DetailsField, string>>;

export function detailsErrors(error: ZodError): DetailsErrors {
    const errors: DetailsErrors = {};
    for (const issue of error.issues) {
        const field = issue.path[0] as DetailsField;
        errors[field] ??= issue.message;
    }
    return errors;
}

/**
 * Есть ли у человека сохранённые данные: хватает одного поля из восьми.
 * Без данных плашка зовёт «Заполнить данные для доставки».
 */
export function hasDetails(details: Partial<StoredDetails>): boolean {
    return Object.values(details).some(value => !!value);
}

/**
 * Раздел очищен целиком: каждое его поле пустое, из пробелов или не
 * прислано (решение владельца 20 декабря). Такой раздел не проверяется
 * схемой — она пустое не пропустит, — а стирается: все его поля `null`.
 * Поля другого раздела не в счёт. Не объект — не «пустой раздел», а мусор,
 * который отклонит схема.
 */
export function isBlankSection(section: DetailsSection, input: unknown) {
    if (typeof input !== 'object' || input === null) return false;
    const values = input as Record<string, unknown>;
    return SECTION_FIELDS[section].every(field => {
        const value = values[field];
        return (
            value === undefined ||
            value === null ||
            (typeof value === 'string' && !value.trim())
        );
    });
}
