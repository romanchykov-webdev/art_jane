'use client';

import { Loader2, MessageSquare } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
// `input-max` — на тех же полных метаданных, что и проверка номера
// (`checkout.ts`): иначе в плашку приехали бы два набора метаданных.
import PhoneInput from 'react-phone-number-input/input-max';
import { toast } from 'sonner';

import {
    saveProfileDetails,
    type SaveDetailsResult,
} from '@/actions/profile-details';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import {
    SECTION_FIELDS,
    detailsErrors,
    detailsSchemas,
    isBlankSection,
    type DetailsErrors,
    type DetailsField,
    type DetailsSection as Section,
    type StoredDetails,
} from '@/lib/validations/profile-details';

/** Автозаполнение браузера — те же значения, что в форме оформления. */
const AUTOCOMPLETE: Record<DetailsField, string> = {
    firstName: 'given-name',
    lastName: 'family-name',
    phone: 'tel',
    street: 'street-address',
    city: 'address-level2',
    state: 'address-level1',
    country: 'country-name',
    postalCode: 'postal-code',
};

const fieldId = (field: DetailsField | 'email') => `details-${field}`;

interface DetailsSectionProps {
    section: Section;
    /** Что лежит в `User` сейчас — от этого считается «изменилось». */
    saved: StoredDetails;
    onSaved: (details: Partial<StoredDetails>) => void;
    /** Почта учётной записи: в «Получателе» показана, не правится. */
    email: string;
}

/**
 * Раздел плашки «Мои данные» (`b38`, состояния 2–7): пояснение, поля-ниши
 * и полоса с «Сохранить».
 *
 * - «Сохранить» погашена, пока в разделе ничего не изменилось; пробелы по
 *   краям — не изменение. Оживает при изменении — и когда раздел очищен
 *   целиком, а в базе что-то было: тогда он стирается (решение владельца
 *   20 декабря). Пустой раздел без сохранённого — не изменение, кнопка
 *   погашена.
 * - Проверка — схема раздела, вырезанная из схемы оформления: не прошла —
 *   ошибка под полем, запрос не уходит, тоста нет, кнопка живая.
 * - Пока запрос в пути, поля и кнопка погашены (`fieldset disabled`),
 *   кнопка крутит лоудер — «Сохраняем».
 * - Ответ — тост своего раздела (сохранён или удалён) или отказ. Плашку
 *   ни то, ни другое не
 *   сворачивает: раскрытие и сворачивание — только по нажатию.
 */
export function DetailsSection({
    section,
    saved,
    onSaved,
    email,
}: DetailsSectionProps) {
    const t = useTranslations('profile.details');
    const fields = SECTION_FIELDS[section];

    const [values, setValues] = useState(() => valuesOf(fields, saved));
    const [errors, setErrors] = useState<DetailsErrors>({});
    const [isPending, setIsPending] = useState(false);
    // Номер ввода телефона: после сохранения ввод собирается заново и
    // показывает номер из базы, как после перезагрузки («+39 320 123
    // 4567»), а не набранное «320 123 4567». Сам ввод формат не меняет,
    // пока значение то же.
    const [phoneKey, setPhoneKey] = useState(0);

    // Сравнение — без пробелов по краям: схема их всё равно срежет, и
    // «Anna » записалось бы как то же самое «Anna».
    const isChanged = fields.some(
        field => (values[field] ?? '').trim() !== (saved[field] ?? '')
    );
    const isEmptySaved = fields.every(field => !saved[field]);

    const change = (field: DetailsField, value: string) => {
        setValues(current => ({ ...current, [field]: value }));
        setErrors(current => ({ ...current, [field]: undefined }));
    };

    const handleSubmit = async (event: React.FormEvent) => {
        event.preventDefault();
        if (isPending) return;

        // Очищен целиком — стирается: схема пустое не пропустит, и
        // проверять нечего. Сюда доходит, только если было что стирать —
        // иначе кнопка погашена.
        const isClearing = isBlankSection(section, values);
        const checked = isClearing
            ? null
            : detailsSchemas[section].safeParse(values);
        if (checked && !checked.success) {
            const found = detailsErrors(checked.error);
            setErrors(found);
            const first = fields.find(field => found[field]);
            if (first) document.getElementById(fieldId(first))?.focus();
            return;
        }

        setIsPending(true);
        let result: SaveDetailsResult;
        try {
            result = await saveProfileDetails(section, values);
        } catch {
            // Обрыв связи: экшен не ответил вовсе.
            result = { ok: false, code: 'INTERNAL' };
        }
        setIsPending(false);

        if (result.ok) {
            onSaved(result.details);
            setValues(valuesOf(fields, { ...saved, ...result.details }));
            setPhoneKey(key => key + 1);
            const key = isClearing ? (`cleared.${section}` as const) : section;
            toast.success(t(`toast.${key}.title`), {
                description: t(`toast.${key}.text`),
            });
            return;
        }
        if (result.code === 'INVALID' && Object.keys(result.errors).length) {
            setErrors(result.errors);
            return;
        }
        toast.error(t('toast.failed.title'), {
            description: t('toast.failed.text'),
        });
    };

    const field = (name: DetailsField, wide = false) => {
        const error = errors[name];
        const errorId = `${fieldId(name)}-error`;
        const input = {
            id: fieldId(name),
            autoComplete: AUTOCOMPLETE[name],
            placeholder: t(`placeholders.${name}`),
            'aria-invalid': error ? true : undefined,
            'aria-describedby': error ? errorId : undefined,
        } as const;

        return (
            <div
                key={name}
                className={cn('ds-field min-w-0', wide && 'md:col-span-2')}
            >
                <label htmlFor={input.id} className="ds-label">
                    {t(`fields.${name}`)}
                </label>
                {name === 'phone' ? (
                    // Простое поле, как на борде (решение владельца 20
                    // декабря): без флага и списка стран. Набранное без «+»
                    // — итальянский номер, другой страны — со своим кодом
                    // (`+33…`). Сохранённый показан международным —
                    // «+39 320 123 4567»; в базу — E.164.
                    <PhoneInput
                        key={phoneKey}
                        {...input}
                        type="tel"
                        defaultCountry="IT"
                        useNationalFormatForDefaultCountryValue={false}
                        inputComponent={Input}
                        value={values.phone ?? ''}
                        onChange={value => change('phone', value ?? '')}
                    />
                ) : (
                    <Input
                        {...input}
                        value={values[name] ?? ''}
                        onChange={event => change(name, event.target.value)}
                    />
                )}
                {error ? (
                    <p id={errorId} className="ds-hint">
                        {error}
                    </p>
                ) : null}
            </div>
        );
    };

    return (
        <form
            noValidate
            onSubmit={handleSubmit}
            className="flex flex-col gap-5"
        >
            {isEmptySaved ? (
                <div className="flex items-start gap-3 rounded-xl border border-acc/32 bg-acc/12 px-4 py-3.5">
                    <MessageSquare
                        className="mt-px size-[19px] flex-none text-acc-text"
                        strokeWidth={1.9}
                        aria-hidden="true"
                    />
                    <p className="text-[13px] leading-[1.55] text-t-1">
                        {t.rich('empty', { b: bold })}
                    </p>
                </div>
            ) : (
                <p className="text-xs leading-normal text-t-3">
                    {t(`about.${section}`)}
                </p>
            )}

            <fieldset
                disabled={isPending}
                className="grid min-w-0 grid-cols-1 gap-x-5 gap-y-4.5 md:grid-cols-2"
            >
                {section === 'recipient' ? (
                    <>
                        {fields.map(name => field(name))}
                        <div className="ds-field min-w-0">
                            <label
                                htmlFor={fieldId('email')}
                                className="ds-label"
                            >
                                {t('fields.email')}
                            </label>
                            {/* Длинная почта не режется молча: многоточие в
                                поле, целиком — в подсказке. */}
                            <Input
                                id={fieldId('email')}
                                value={email}
                                title={email}
                                readOnly
                                aria-describedby={`${fieldId('email')}-note`}
                                className="truncate border-dashed border-t-3/58 bg-transparent text-t-2 shadow-none"
                            />
                            <p
                                id={`${fieldId('email')}-note`}
                                className="text-xs leading-normal text-t-3"
                            >
                                {t(
                                    isEmptySaved
                                        ? 'emailNoteEmpty'
                                        : 'emailNote'
                                )}
                            </p>
                        </div>
                    </>
                ) : (
                    fields.map(name => field(name, name === 'street'))
                )}
            </fieldset>

            <div className="flex flex-col items-stretch gap-3.5 border-t border-well-line pt-4.5 md:flex-row md:items-center md:justify-between md:gap-5">
                <p className="max-w-[62ch] text-[12.5px] leading-[1.55] text-t-3">
                    {t.rich('foot', { b: footBold })}
                </p>
                <Button
                    type="submit"
                    disabled={isPending || !isChanged}
                    className="flex-none max-md:w-full md:px-7.5"
                >
                    {isPending ? (
                        <>
                            <Loader2
                                className="animate-spin"
                                aria-hidden="true"
                            />
                            {t('saving')}
                        </>
                    ) : (
                        t('save')
                    )}
                </Button>
            </div>
        </form>
    );
}

function bold(chunks: React.ReactNode) {
    return <b className="font-semibold">{chunks}</b>;
}

/** В строке под полями выделенное на ступень ярче (`.ud-foot p b`). */
function footBold(chunks: React.ReactNode) {
    return <b className="font-semibold text-t-2">{chunks}</b>;
}

/** Значения полей раздела: незаполненное в базе — пустая строка. */
function valuesOf(
    fields: readonly DetailsField[],
    details: Partial<StoredDetails>
): Partial<Record<DetailsField, string>> {
    return Object.fromEntries(
        fields.map(field => [field, details[field] ?? ''])
    );
}
