import { describe, expect, it } from 'vitest';

import { customerInfoSchema } from '@/lib/validations/checkout';
import {
    ADDRESS_FIELDS,
    RECIPIENT_FIELDS,
    detailsErrors,
    detailsSchemas,
    hasDetails,
    isBlankSection,
    type DetailsSection,
} from '@/lib/validations/profile-details';

/**
 * Плашка «Мои данные» (задача 32, сценарий 1): разделы профиля пропускают
 * и отклоняют ровно то же, что форма оформления. Иначе в приложении два
 * мнения о верном телефоне (`b38`, состояние 6): профиль сохранит номер,
 * который оформление потом не примет, — или наоборот.
 */

const full = {
    firstName: 'Anna',
    lastName: 'Rossi',
    email: 'anna.rossi@example.com',
    phone: '+393201234567',
    street: 'Via Roma 12, App. 4',
    city: 'Milano',
    state: 'Lombardia',
    country: 'Italia',
    postalCode: '20121',
};

const SECTION_FIELDS = {
    recipient: RECIPIENT_FIELDS,
    address: ADDRESS_FIELDS,
} as const;

/** Поля раздела из полного набора — то, что раздел отправляет. */
function sectionOf(section: DetailsSection, values: Record<string, unknown>) {
    return Object.fromEntries(
        SECTION_FIELDS[section].map(field => [field, values[field]])
    );
}

/** Поля раздела, на которых споткнулась схема оформления. */
function checkoutFailures(section: DetailsSection, values: typeof full) {
    const result = customerInfoSchema.safeParse(values);
    if (result.success) return [];
    const own: readonly string[] = SECTION_FIELDS[section];
    return result.error.issues
        .map(issue => String(issue.path[0]))
        .filter(field => own.includes(field));
}

function profileFailures(section: DetailsSection, values: typeof full) {
    const result = detailsSchemas[section].safeParse(
        sectionOf(section, values)
    );
    return result.success
        ? []
        : result.error.issues.map(issue => String(issue.path[0]));
}

describe('разделы профиля проверяются как оформление', () => {
    it('поля разделов — восемь полей доставки `User`, без почты', () => {
        expect([...RECIPIENT_FIELDS]).toEqual([
            'firstName',
            'lastName',
            'phone',
        ]);
        expect([...ADDRESS_FIELDS]).toEqual([
            'street',
            'city',
            'state',
            'country',
            'postalCode',
        ]);
    });

    const cases: [string, DetailsSection, Partial<typeof full>][] = [
        ['полный набор', 'recipient', {}],
        ['полный набор', 'address', {}],
        ['неполный телефон', 'recipient', { phone: '+3932012' }],
        ['пустой телефон', 'recipient', { phone: '' }],
        ['пустое имя', 'recipient', { firstName: '' }],
        ['имя из пробелов', 'recipient', { firstName: '   ' }],
        ['имя в одну букву', 'recipient', { firstName: 'A' }],
        ['пустая фамилия', 'recipient', { lastName: '' }],
        ['пустой город', 'address', { city: '' }],
        ['пустая улица', 'address', { street: '' }],
        ['пустая страна', 'address', { country: '' }],
        ['пустой индекс', 'address', { postalCode: '' }],
        ['пустой регион', 'address', { state: '' }],
        ['слишком длинный индекс', 'address', { postalCode: '1'.repeat(21) }],
    ];

    it.each(cases)('%s (%s) — тот же ответ', (_, section, change) => {
        const values = { ...full, ...change };
        expect(profileFailures(section, values)).toEqual(
            checkoutFailures(section, values)
        );
    });

    it('неполный телефон, пустое имя, пустой город — ошибка', () => {
        expect(
            profileFailures('recipient', { ...full, phone: '+3932012' })
        ).toEqual(['phone']);
        expect(
            profileFailures('recipient', { ...full, firstName: '' })
        ).toEqual(['firstName']);
        expect(profileFailures('address', { ...full, city: '' })).toEqual([
            'city',
        ]);
    });

    it('регион можно не заполнять', () => {
        expect(profileFailures('address', { ...full, state: '' })).toEqual([]);
        const withoutState = { ...sectionOf('address', full) };
        delete withoutState.state;
        expect(detailsSchemas.address.safeParse(withoutState).success).toBe(
            true
        );
    });

    it('почту и чужие поля раздел отбрасывает', () => {
        const result = detailsSchemas.recipient.safeParse({
            ...full,
            name: 'Другое имя',
        });
        expect(result.success && Object.keys(result.data).sort()).toEqual([
            'firstName',
            'lastName',
            'phone',
        ]);
    });

    it('тексты ошибок — из схемы оформления, по полю', () => {
        const result = detailsSchemas.recipient.safeParse({
            firstName: '',
            lastName: 'Rossi',
            phone: '+3932012',
        });
        expect(result.success).toBe(false);
        if (result.success) return;
        expect(detailsErrors(result.error)).toEqual({
            firstName: 'Имя должно содержать минимум 2 символа',
            phone: 'Введите номер полностью',
        });
    });
});

describe('ошибка телефона в профиле — два текста, как в оформлении', () => {
    const phoneError = (phone: string) => {
        const result = detailsSchemas.recipient.safeParse({
            firstName: 'Anna',
            lastName: 'Rossi',
            phone,
        });
        return result.success ? undefined : detailsErrors(result.error).phone;
    };

    it('короткий — «Введите номер полностью»', () => {
        expect(phoneError('+3932012')).toBe('Введите номер полностью');
    });

    it('недописанный мобильный — «Введите номер полностью»', () => {
        expect(phoneError('+393201234')).toBe('Введите номер полностью');
        expect(phoneError('+39320123')).toBe('Введите номер полностью');
    });

    it('лишние цифры — «Проверьте номер»', () => {
        expect(phoneError('+3932012345678 9')).toBe('Проверьте номер');
    });

    it('полный, но такого не бывает — «Проверьте номер»', () => {
        expect(phoneError('+391234567890')).toBe('Проверьте номер');
    });

    it('пустой — как раньше', () => {
        expect(phoneError('')).toBe('Введите номер телефона');
    });

    it('номер другой страны со своим кодом проходит', () => {
        expect(phoneError('+33612345678')).toBeUndefined();
        expect(phoneError('+4915112345678')).toBeUndefined();
    });
});

describe('isBlankSection — раздел очищен целиком', () => {
    it('все поля раздела пусты, из пробелов или не присланы', () => {
        expect(
            isBlankSection('recipient', {
                firstName: '',
                lastName: '   ',
            })
        ).toBe(true);
        expect(isBlankSection('address', {})).toBe(true);
        expect(
            isBlankSection('address', {
                street: null,
                city: '',
                state: ' ',
                country: undefined,
                postalCode: '',
            })
        ).toBe(true);
    });

    it('хоть одно поле раздела заполнено — не пуст', () => {
        expect(isBlankSection('address', { state: 'Lombardia' })).toBe(false);
        expect(isBlankSection('recipient', { phone: '+39' })).toBe(false);
    });

    it('поля чужого раздела не в счёт', () => {
        expect(
            isBlankSection('recipient', { city: 'Milano', email: 'a@b.c' })
        ).toBe(true);
    });

    it('не объект — не «пустой раздел», а мусор для схемы', () => {
        expect(isBlankSection('recipient', null)).toBe(false);
        expect(isBlankSection('recipient', 'x')).toBe(false);
    });
});

describe('hasDetails', () => {
    const empty = {
        firstName: null,
        lastName: null,
        phone: null,
        street: null,
        city: null,
        state: null,
        country: null,
        postalCode: null,
    };

    it('ни одного из восьми полей — данных нет', () => {
        expect(hasDetails(empty)).toBe(false);
        expect(hasDetails({ ...empty, city: '' })).toBe(false);
    });

    it('хватает одного поля', () => {
        expect(hasDetails({ ...empty, state: 'Lombardia' })).toBe(true);
        expect(hasDetails({ ...empty, phone: '+393201234567' })).toBe(true);
    });
});
