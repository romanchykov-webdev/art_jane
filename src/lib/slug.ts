/**
 * Адрес на витрине из названия (задача 35, п. 4 и п. 6): у вещи —
 * `/product/<адрес>`, у категории — её `slug`. Владелец адреса не видит и
 * не правит (`b41`, «Решено 19 октября»), поэтому строится он сам: в
 * латинице, буквы с ударениями теряют знак, кириллица переводится.
 * Латинские названия дают то же, что сид (`prisma/seed.ts`).
 */

/** Кириллица → латиница, упрощённо и без апострофов: адрес, а не паспорт. */
const CYRILLIC: Record<string, string> = {
    а: 'a',
    б: 'b',
    в: 'v',
    г: 'g',
    д: 'd',
    е: 'e',
    ё: 'e',
    ж: 'zh',
    з: 'z',
    и: 'i',
    й: 'y',
    к: 'k',
    л: 'l',
    м: 'm',
    н: 'n',
    о: 'o',
    п: 'p',
    р: 'r',
    с: 's',
    т: 't',
    у: 'u',
    ф: 'f',
    х: 'h',
    ц: 'ts',
    ч: 'ch',
    ш: 'sh',
    щ: 'shch',
    ъ: '',
    ы: 'y',
    ь: '',
    э: 'e',
    ю: 'yu',
    я: 'ya',
    // Украинские буквы — Jane пишет и по-украински.
    і: 'i',
    ї: 'yi',
    є: 'ye',
    ґ: 'g',
};

export function toSlug(text: string): string {
    return Array.from(text.toLowerCase(), char => CYRILLIC[char] ?? char)
        .join('')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '');
}

/**
 * Свободный адрес: сам `base`, а если занят — `base-2`, `base-3` и так
 * далее (`b41`, «Адрес строится без участия владельца — один раз»).
 */
export function withSuffix(base: string, taken: Iterable<string>): string {
    const used = new Set(taken);
    if (!used.has(base)) return base;
    for (let n = 2; ; n++) {
        const candidate = `${base}-${n}`;
        if (!used.has(candidate)) return candidate;
    }
}
