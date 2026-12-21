/**
 * «Документы» (`/legal`, лист `b50`, задача 33).
 *
 * `LEGAL_VERSION` — редакция условий: строка «Редакция от 15 ноября 2026»
 * вверху страницы. Её же возьмёт галочка согласия в оформлении (К3) и
 * сохранит в заказе вместе со временем согласия (вариант А блока 3 `b50`,
 * утверждён владельцем 15 ноября). Правка текстов — новая дата здесь, а
 * старая редакция кладётся файлом в репозиторий.
 */
export const LEGAL_VERSION = '2026-11-15';

/** Дата редакции — полдень UTC, чтобы в любом поясе был тот же день. */
export function legalVersionDate(): Date {
    return new Date(`${LEGAL_VERSION}T12:00:00Z`);
}

/** Разделы в порядке листа; имя раздела — его якорь: `/legal#returns`. */
export const LEGAL_SECTIONS = [
    'seller',
    'payment',
    'delivery',
    'returns',
    'custom',
    'reviews',
    'data',
    'contact',
] as const;

export type LegalSection = (typeof LEGAL_SECTIONS)[number];

/** Раздел по якорю адреса (`#returns` или `returns`); чужой — `null`. */
export function sectionFromHash(hash: string): LegalSection | null {
    const id = hash.startsWith('#') ? hash.slice(1) : hash;
    return (LEGAL_SECTIONS as readonly string[]).includes(id)
        ? (id as LegalSection)
        : null;
}
