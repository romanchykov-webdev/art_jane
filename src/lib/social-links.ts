import { z } from 'zod';

/**
 * Ссылки на публикации о вещи (задача 38, лист `b41`, блок «Эта вещь в
 * соцсетях»): один модуль без базы — общий для формы и сервера.
 *
 * - **Сеть по адресу**, публикация или канал — по таблице `b41` и решению
 *   владельца 24 декабря (мобильные адреса, Instagram `/reels/` и `/tv/`,
 *   Facebook `watch?v=…`, YouTube `/live/…`; доводка: TikTok `/t/…`,
 *   Instagram `/<имя>/reel/…` и `/<имя>/p/…`). Ссылка проверяется только
 *   по адресу, без перехода по ней: короткие `vm.tiktok.com`, `fb.watch`,
 *   `youtu.be` по устройству ведут на публикацию.
 * - **Хвосты «Поделиться»** (`igsh`, `igshid`, `si`, `_t`, `_r`,
 *   `is_from_webapp`, `sender_device`, `feature=share`) отрезаются;
 *   остальные параметры не трогаются — `watch?v=` у YouTube обязателен.
 * - Нормальный адрес — всегда `https://`, домен строчными. В поле формы
 *   он стоит без `https://` (решение владельца 24 декабря, как на `b41`).
 */

export const SOCIAL_NETWORKS = [
    'TIKTOK',
    'INSTAGRAM',
    'FACEBOOK',
    'YOUTUBE',
] as const;
export type SocialNetwork = (typeof SOCIAL_NETWORKS)[number];

/** Имена сетей — названия марок, не переводятся. */
export const SOCIAL_NAMES: Record<SocialNetwork, string> = {
    TIKTOK: 'TikTok',
    INSTAGRAM: 'Instagram',
    FACEBOOK: 'Facebook',
    YOUTUBE: 'YouTube',
};

/** Одна ссылка на сеть — значит, не больше четырёх. */
export const SOCIAL_LINK_LIMIT = SOCIAL_NETWORKS.length;
/** Разумная длина адреса: у настоящих публикаций — до полутора сотен. */
export const SOCIAL_URL_LIMIT = 500;

/** Строка шага: сеть и ссылка, как в поле. */
export interface SocialLinkRow {
    network: SocialNetwork;
    url: string;
}

/** Что не так со ссылкой — видно владельцу под полем. */
export type LinkProblem = 'network' | 'channel';
/**
 * Отказ сервера по строке. Кроме видимых — то, чего форма не допускает:
 * повтор сети, пятая строка, неизвестная сеть, слишком длинный адрес.
 */
export type LinkError =
    | LinkProblem
    | 'duplicate'
    | 'tooMany'
    | 'unknown'
    | 'tooLong';

export type LinkCheck =
    | {
          ok: true;
          /** Нормальный адрес — так он пишется в базу. */
          url: string;
          /** Для поля формы: без `https://`. */
          display: string;
          /** Отрезанный хвост для подписи под полем: `?_t=…&_r=1`. */
          removed: string | null;
      }
    | { ok: false; problem: LinkProblem | 'empty' };

export function isSocialNetwork(value: unknown): value is SocialNetwork {
    return (SOCIAL_NETWORKS as readonly unknown[]).includes(value);
}

const HOSTS: Record<SocialNetwork, readonly string[]> = {
    TIKTOK: [
        'tiktok.com',
        'www.tiktok.com',
        'm.tiktok.com',
        'vm.tiktok.com',
        'vt.tiktok.com',
    ],
    INSTAGRAM: ['instagram.com', 'www.instagram.com', 'm.instagram.com'],
    FACEBOOK: [
        'facebook.com',
        'www.facebook.com',
        'm.facebook.com',
        'mobile.facebook.com',
        'fb.watch',
    ],
    YOUTUBE: ['youtube.com', 'www.youtube.com', 'm.youtube.com', 'youtu.be'],
};

/** Короткие адреса: что бы ни стояло после домена — это публикация. */
const SHORT_HOSTS = new Set([
    'vm.tiktok.com',
    'vt.tiktok.com',
    'fb.watch',
    'youtu.be',
]);

/** Хвосты кнопки «Поделиться» (`b41`): по ним сеть узнаёт, кто поделился. */
const TAILS = new Set([
    'igsh',
    // Старое имя `igsh` — ещё встречается в ссылках Instagram.
    'igshid',
    'si',
    '_t',
    '_r',
    'is_from_webapp',
    'sender_device',
]);

/**
 * Хвосты, которые срезаются только с этим значением: `feature=share`
 * YouTube дописывает к Shorts при «Поделиться» (решение владельца
 * 24 декабря). Другие значения `feature` остаются, как вставлены.
 */
const TAIL_VALUES: Record<string, string> = { feature: 'share' };

function isTail(key: string, value: string): boolean {
    return TAILS.has(key) || TAIL_VALUES[key] === value;
}

function networkOfHost(host: string): SocialNetwork | null {
    return (
        SOCIAL_NETWORKS.find(network => HOSTS[network].includes(host)) ?? null
    );
}

/**
 * Публикация, а не канал (таблица `b41` и решение 24 декабря). Сегменты
 * пути — без пустых; ключевые слова сравниваются строчными.
 */
function isPublication(
    network: SocialNetwork,
    host: string,
    segments: string[],
    query: URLSearchParams
): boolean {
    if (SHORT_HOSTS.has(host)) return segments.length > 0;
    const [first = '', second = '', third = ''] = segments.map(segment =>
        segment.toLowerCase()
    );
    const has = (index: number) => (segments[index] ?? '') !== '';

    switch (network) {
        case 'TIKTOK':
            // Короткая с сайта — tiktok.com/t/… (доводка 24 декабря).
            if (first === 't') return has(1);
            // tiktok.com/@имя/video/… и /photo/…; канал — tiktok.com/@имя.
            return (
                first.startsWith('@') &&
                (second === 'video' || second === 'photo') &&
                has(2)
            );
        case 'INSTAGRAM':
            // /p/…, /reel/…, /reels/…, /tv/…; канал — instagram.com/имя.
            if (['p', 'reel', 'reels', 'tv'].includes(first)) return has(1);
            // Новый вид «Поделиться»: /имя/reel/… и /имя/p/… (доводка).
            return (second === 'reel' || second === 'p') && has(2);
        case 'FACEBOOK': {
            if (first === 'reel') return has(1);
            if (first === 'share')
                return ['r', 'v', 'p'].includes(second) && third !== '';
            if (first === 'watch') return (query.get('v') ?? '') !== '';
            // /videos/…, /posts/… — сразу после домена или после страницы.
            const at = [first, second].findIndex(
                segment => segment === 'videos' || segment === 'posts'
            );
            return at >= 0 && has(at + 1);
        }
        case 'YOUTUBE':
            if (first === 'watch') return (query.get('v') ?? '') !== '';
            return (first === 'shorts' || first === 'live') && has(1);
    }
}

/** Показ хвоста: длинное значение — многоточием, как на `b41`. */
function tailLabel(parts: string[]): string {
    return (
        '?' +
        parts
            .map(part => {
                const [key = '', ...rest] = part.split('=');
                const value = rest.join('=');
                if (value === '') return key;
                return value.length <= 3 ? `${key}=${value}` : `${key}=…`;
            })
            .join('&')
    );
}

function decoded(value: string): string {
    try {
        return decodeURIComponent(value);
    } catch {
        return value;
    }
}

/**
 * Разбор вставленного: пробелы по краям, адрес без `https://`, ссылка
 * внутри текста «Поделиться» («Смотри мой ролик! https://…»).
 */
function toUrl(raw: string): URL | null {
    const trimmed = raw.trim();
    const inText = trimmed.match(/https?:\/\/\S+/i);
    let candidate = inText ? inText[0] : trimmed.replace(/\s+/g, '');
    if (!/^https?:\/\//i.test(candidate)) {
        // Чужая схема (`ftp:`, `javascript:`) — не ссылка на сеть. Порт
        // (`tiktok.com:443`) схемой не считается.
        if (/^[a-z][a-z0-9+.-]*:(?!\d)/i.test(candidate)) return null;
        candidate = `https://${candidate}`;
    }
    try {
        return new URL(candidate);
    } catch {
        return null;
    }
}

/**
 * Проверка одной ссылки для строки сети `network`: нормальный адрес — или
 * что не так. Пустое поле — `empty`: это не ошибка, строка просто пуста.
 */
export function checkSocialLink(
    network: SocialNetwork,
    raw: string
): LinkCheck {
    if (raw.trim() === '') return { ok: false, problem: 'empty' };

    const url = toUrl(raw);
    if (!url || url.username !== '' || url.password !== '') {
        return { ok: false, problem: 'network' };
    }
    const host = url.hostname.toLowerCase().replace(/\.$/, '');
    if (networkOfHost(host) !== network) {
        return { ok: false, problem: 'network' };
    }

    const segments = url.pathname.split('/').filter(Boolean).map(decoded);
    if (!isPublication(network, host, segments, url.searchParams)) {
        return { ok: false, problem: 'channel' };
    }

    // Параметры — строкой, как вставлены: перекодирование изменило бы
    // оставшиеся (`=` в значении стал бы `%3D`).
    const kept: string[] = [];
    const removed: string[] = [];
    for (const part of url.search.slice(1).split('&')) {
        if (part === '') continue;
        const [rawKey = '', ...rest] = part.split('=');
        const tail = isTail(decoded(rawKey), decoded(rest.join('=')));
        (tail ? removed : kept).push(part);
    }
    const search = kept.length > 0 ? `?${kept.join('&')}` : '';
    const normal = `https://${host}${url.pathname}${search}${url.hash}`;

    return {
        ok: true,
        url: normal,
        display: displayUrl(normal),
        removed: removed.length > 0 ? tailLabel(removed) : null,
    };
}

/** Адрес для поля формы — без `https://` (решение владельца 24 декабря). */
export function displayUrl(url: string): string {
    return url.replace(/^https?:\/\//i, '');
}

const rawRows = z.array(z.object({ network: z.string(), url: z.string() }));

/**
 * Набор ссылок к публикации (п. 4, сценарий 6): каждая проверена той же
 * функцией, что в форме, хвосты срезаны, порядок — как в форме. Пустая
 * строка без ссылки убирается: шаг необязательный, а строку могли
 * добавить и передумать (решение окна задачи 38). Любая ошибка — отказ
 * со списком ошибок по строкам; поля нет (старый клиент) — ссылок нет.
 */
export function parseSocialLinks(
    input: unknown
):
    | { ok: true; links: SocialLinkRow[] }
    | { ok: false; errors: (LinkError | null)[] } {
    if (input === undefined || input === null) return { ok: true, links: [] };
    const parsed = rawRows.safeParse(input);
    if (!parsed.success) return { ok: false, errors: [] };

    const rows = parsed.data;
    const errors: (LinkError | null)[] = [];
    const links: SocialLinkRow[] = [];
    const seen = new Set<string>();

    rows.forEach((row, index) => {
        const error = ((): LinkError | null => {
            if (index >= SOCIAL_LINK_LIMIT) return 'tooMany';
            if (!isSocialNetwork(row.network)) return 'unknown';
            if (seen.has(row.network)) return 'duplicate';
            seen.add(row.network);
            if (row.url.trim() === '') return null;
            if (row.url.length > SOCIAL_URL_LIMIT) return 'tooLong';
            const check = checkSocialLink(row.network, row.url);
            if (!check.ok)
                return check.problem === 'empty' ? null : check.problem;
            links.push({ network: row.network, url: check.url });
            return null;
        })();
        errors.push(error);
    });

    if (errors.some(error => error !== null)) return { ok: false, errors };
    return { ok: true, links };
}

const draftRows = z
    .array(
        z.object({
            network: z.enum(SOCIAL_NETWORKS),
            url: z.string().max(SOCIAL_URL_LIMIT),
        })
    )
    .max(SOCIAL_LINK_LIMIT)
    .refine(rows => new Set(rows.map(row => row.network)).size === rows.length);

/**
 * Ссылки черновика (п. 4): адрес не проверяется (решение 5 декабря) —
 * черновик хранит и неверную ссылку, как её ввели. Ограничен только
 * размер: не больше четырёх строк, сеть одна из четырёх и не дважды,
 * разумная длина адреса.
 */
export function parseDraftLinks(
    input: unknown
): { ok: true; links: SocialLinkRow[] } | { ok: false } {
    if (input === undefined || input === null) return { ok: true, links: [] };
    const parsed = draftRows.safeParse(input);
    return parsed.success ? { ok: true, links: parsed.data } : { ok: false };
}

/**
 * Первая неверная ссылка — для строки у кнопок (`b41`): «Ссылка в строке
 * TikTok — на канал…». Пустые строки не в счёт.
 */
export function firstLinkProblem(
    rows: readonly SocialLinkRow[]
): { network: SocialNetwork; problem: LinkProblem } | null {
    for (const row of rows) {
        const check = checkSocialLink(row.network, row.url);
        if (!check.ok && check.problem !== 'empty') {
            return { network: row.network, problem: check.problem };
        }
    }
    return null;
}
