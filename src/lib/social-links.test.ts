import { describe, expect, it } from 'vitest';

import {
    checkSocialLink,
    displayUrl,
    firstLinkProblem,
    parseDraftLinks,
    parseSocialLinks,
    type SocialNetwork,
} from './social-links';

/**
 * Правила ссылок на публикации (задача 38, сценарий 5) — без браузера и
 * без базы. Таблица `b41` («Что считается публикацией, а что каналом») и
 * решение владельца 24 декабря: принимаются и частые варианты адресов —
 * мобильные (`m.`, `mobile.`, `www.`), Instagram `/reels/` и `/tv/`,
 * Facebook `watch?v=…`, YouTube `/live/…`.
 */

function accepted(network: SocialNetwork, raw: string) {
    const result = checkSocialLink(network, raw);
    if (!result.ok) {
        throw new Error(`${raw} не принята: ${result.problem}`);
    }
    return result;
}

const PUBLICATIONS: [SocialNetwork, string][] = [
    // TikTok — таблица `b41`
    ['TIKTOK', 'https://www.tiktok.com/@jane.art24/video/7312345678901234567'],
    ['TIKTOK', 'tiktok.com/@jane.art24/photo/7312345678901234567'],
    ['TIKTOK', 'https://vm.tiktok.com/ZNd8Jw2aQ/'],
    ['TIKTOK', 'vt.tiktok.com/ZSabc123'],
    // TikTok — мобильный адрес (24 декабря)
    ['TIKTOK', 'https://m.tiktok.com/@jane.art24/video/7312345678901234567'],
    // Instagram — `b41`
    ['INSTAGRAM', 'https://www.instagram.com/p/C9xK2LmN4pQ/'],
    ['INSTAGRAM', 'instagram.com/reel/C9xK2LmN4pQ'],
    // Instagram — 24 декабря
    ['INSTAGRAM', 'https://www.instagram.com/reels/C9xK2LmN4pQ/'],
    ['INSTAGRAM', 'instagram.com/tv/C9xK2LmN4pQ'],
    ['INSTAGRAM', 'https://m.instagram.com/p/C9xK2LmN4pQ/'],
    // Facebook — `b41`
    ['FACEBOOK', 'https://www.facebook.com/reel/1234567890123456'],
    ['FACEBOOK', 'facebook.com/janeart/videos/1234567890123456/'],
    ['FACEBOOK', 'https://www.facebook.com/videos/1234567890123456'],
    ['FACEBOOK', 'https://www.facebook.com/janeart/posts/pfbid02xYz'],
    ['FACEBOOK', 'fb.watch/s9Kp2LmQ1x/'],
    ['FACEBOOK', 'https://www.facebook.com/share/r/1AbCdEfGh/'],
    ['FACEBOOK', 'https://www.facebook.com/share/v/1AbCdEfGh/'],
    ['FACEBOOK', 'https://www.facebook.com/share/p/1AbCdEfGh/'],
    // Facebook — 24 декабря
    ['FACEBOOK', 'https://www.facebook.com/watch?v=1234567890123456'],
    ['FACEBOOK', 'https://www.facebook.com/watch/?v=1234567890123456'],
    ['FACEBOOK', 'https://m.facebook.com/reel/1234567890123456'],
    ['FACEBOOK', 'https://mobile.facebook.com/janeart/videos/123456'],
    // YouTube — `b41`
    ['YOUTUBE', 'https://www.youtube.com/watch?v=aB3dE5fG7hI'],
    ['YOUTUBE', 'youtu.be/aB3dE5fG7hI'],
    ['YOUTUBE', 'https://youtube.com/shorts/aB3dE5fG7hI'],
    // YouTube — 24 декабря
    ['YOUTUBE', 'https://m.youtube.com/watch?v=aB3dE5fG7hI'],
    ['YOUTUBE', 'https://www.youtube.com/live/aB3dE5fG7hI'],
];

/** Частые адреса — доводка по проверке, решение владельца 24 декабря. */
const FREQUENT: [SocialNetwork, string][] = [
    ['TIKTOK', 'https://www.tiktok.com/t/ZT8abcDEf/'],
    ['TIKTOK', 'tiktok.com/t/ZT8abcDEf'],
    ['INSTAGRAM', 'https://www.instagram.com/jane.art24/reel/C9xK2LmN4pQ/'],
    ['INSTAGRAM', 'instagram.com/jane.art24/p/C9xK2LmN4pQ'],
];

/** Каналы рядом с частыми адресами — по-прежнему ошибка «канал». */
const FREQUENT_CHANNELS: [SocialNetwork, string][] = [
    ['INSTAGRAM', 'https://www.instagram.com/jane.art24/'],
    ['INSTAGRAM', 'instagram.com/jane.art24/reel/'],
    ['INSTAGRAM', 'instagram.com/jane.art24/p/'],
    ['INSTAGRAM', 'https://www.instagram.com/jane.art24/tagged/'],
    ['TIKTOK', 'https://www.tiktok.com/t/'],
];

const CHANNELS: [SocialNetwork, string][] = [
    ['TIKTOK', 'tiktok.com/@jane.art24'],
    ['TIKTOK', 'https://www.tiktok.com/@jane.art24?lang=ru'],
    ['TIKTOK', 'https://www.tiktok.com/'],
    ['INSTAGRAM', 'instagram.com/jane.art24'],
    ['INSTAGRAM', 'https://www.instagram.com/jane.art24/'],
    ['INSTAGRAM', 'https://www.instagram.com/p/'],
    ['FACEBOOK', 'facebook.com/janeart'],
    ['FACEBOOK', 'https://www.facebook.com/watch'],
    ['FACEBOOK', 'https://www.facebook.com/profile.php?id=100000'],
    ['YOUTUBE', 'https://www.youtube.com/@jane.art24'],
    ['YOUTUBE', 'youtube.com/channel/UCabcdefghijklmnop'],
    ['YOUTUBE', 'https://www.youtube.com/watch'],
    ['YOUTUBE', 'https://www.youtube.com/watch?v='],
    ['YOUTUBE', 'https://www.youtube.com/'],
];

describe('сценарий 5: публикации принимаются', () => {
    it.each(PUBLICATIONS)('%s — %s', (network, raw) => {
        expect(checkSocialLink(network, raw)).toMatchObject({ ok: true });
    });
});

describe('доводка: частые адреса — публикации', () => {
    it.each(FREQUENT)('%s — %s', (network, raw) => {
        expect(checkSocialLink(network, raw)).toMatchObject({ ok: true });
    });
});

describe('доводка: канал рядом с частым адресом — ошибка «канал»', () => {
    it.each(FREQUENT_CHANNELS)('%s — %s', (network, raw) => {
        expect(checkSocialLink(network, raw)).toEqual({
            ok: false,
            problem: 'channel',
        });
    });
});

describe('сценарий 5: каналы и страницы — ошибка «канал»', () => {
    it.each(CHANNELS)('%s — %s', (network, raw) => {
        expect(checkSocialLink(network, raw)).toEqual({
            ok: false,
            problem: 'channel',
        });
    });
});

describe('сценарий 5: чужой адрес — ошибка «не та сеть»', () => {
    it.each([
        ['INSTAGRAM', 'https://youtube.com/shorts/aB3dE5fG7hI'],
        ['TIKTOK', 'https://www.instagram.com/reel/C9xK2LmN4pQ/'],
        ['YOUTUBE', 'https://vm.tiktok.com/ZNd8Jw2aQ/'],
        ['FACEBOOK', 'youtu.be/aB3dE5fG7hI'],
        ['YOUTUBE', 'https://example.com/watch?v=aB3dE5fG7hI'],
        ['YOUTUBE', 'https://notyoutube.com/watch?v=aB3dE5fG7hI'],
        ['YOUTUBE', 'https://youtube.com.evil.example/watch?v=aB3dE5fG7hI'],
        ['TIKTOK', 'просто текст'],
        ['TIKTOK', 'ftp://vm.tiktok.com/ZNd8Jw2aQ/'],
        ['TIKTOK', 'javascript:alert(1)'],
    ] as [SocialNetwork, string][])('%s — %s', (network, raw) => {
        expect(checkSocialLink(network, raw)).toEqual({
            ok: false,
            problem: 'network',
        });
    });

    it('пустое поле — «пусто», а не ошибка сети', () => {
        expect(checkSocialLink('TIKTOK', '   ')).toEqual({
            ok: false,
            problem: 'empty',
        });
    });
});

describe('разбор вставленного', () => {
    it('пробелы по краям и адрес без https:// — нормальный адрес', () => {
        expect(accepted('TIKTOK', '  vm.tiktok.com/ZNd8Jw2aQ  ').url).toBe(
            'https://vm.tiktok.com/ZNd8Jw2aQ'
        );
    });

    it('http:// становится https://, домен — строчными', () => {
        expect(
            accepted('YOUTUBE', 'HTTP://WWW.YouTube.com/watch?v=aB3dE5fG7hI')
                .url
        ).toBe('https://www.youtube.com/watch?v=aB3dE5fG7hI');
    });

    it('ссылка внутри текста «Поделиться» — берётся сама ссылка', () => {
        expect(
            accepted(
                'TIKTOK',
                'Смотри мой ролик! https://vm.tiktok.com/ZNd8Jw2aQ/'
            ).url
        ).toBe('https://vm.tiktok.com/ZNd8Jw2aQ/');
    });

    it('в поле — адрес без https:// (решение владельца 24 декабря)', () => {
        expect(
            accepted('TIKTOK', 'https://vm.tiktok.com/ZNd8Jw2aQ').display
        ).toBe('vm.tiktok.com/ZNd8Jw2aQ');
        expect(displayUrl('https://www.instagram.com/reel/C9x/')).toBe(
            'www.instagram.com/reel/C9x/'
        );
    });
});

describe('сценарий 5: хвосты «Поделиться» отрезаются', () => {
    it('TikTok `_t` и `_r` — как на `b41`', () => {
        const result = accepted(
            'TIKTOK',
            'https://vm.tiktok.com/ZNd8Jw2aQ/?_t=ZN-8sXyzAbC&_r=1'
        );
        expect(result.url).toBe('https://vm.tiktok.com/ZNd8Jw2aQ/');
        expect(result.removed).toBe('?_t=…&_r=1');
    });

    it('TikTok `is_from_webapp` и `sender_device`', () => {
        const result = accepted(
            'TIKTOK',
            'https://www.tiktok.com/@jane/video/731?is_from_webapp=1&sender_device=pc'
        );
        expect(result.url).toBe('https://www.tiktok.com/@jane/video/731');
        expect(result.removed).toBe('?is_from_webapp=1&sender_device=pc');
    });

    it('Instagram `igsh`', () => {
        const result = accepted(
            'INSTAGRAM',
            'https://www.instagram.com/reel/C9xK2LmN4pQ/?igsh=MWQ1ZGUxMzBkMA=='
        );
        expect(result.url).toBe('https://www.instagram.com/reel/C9xK2LmN4pQ/');
        expect(result.removed).toBe('?igsh=…');
    });

    it('YouTube `si` уходит, `v` и остальные параметры остаются', () => {
        expect(
            accepted('YOUTUBE', 'https://youtu.be/aB3dE5fG7hI?si=Xy12AbCdEf')
                .url
        ).toBe('https://youtu.be/aB3dE5fG7hI');
        const watch = accepted(
            'YOUTUBE',
            'https://www.youtube.com/watch?v=aB3dE5fG7hI&si=Xy12AbCdEf&t=42'
        );
        expect(watch.url).toBe(
            'https://www.youtube.com/watch?v=aB3dE5fG7hI&t=42'
        );
        expect(watch.removed).toBe('?si=…');
    });

    it('Instagram `igshid` — старое имя `igsh` (доводка)', () => {
        const result = accepted(
            'INSTAGRAM',
            'https://www.instagram.com/jane.art24/p/C9xK2LmN4pQ/?igshid=MzRlODBiNWFlZA=='
        );
        expect(result.url).toBe(
            'https://www.instagram.com/jane.art24/p/C9xK2LmN4pQ/'
        );
        expect(result.removed).toBe('?igshid=…');
    });

    it('YouTube `feature=share` у Shorts (доводка)', () => {
        const result = accepted(
            'YOUTUBE',
            'https://youtube.com/shorts/aB3dE5fG7hI?feature=share'
        );
        expect(result.url).toBe('https://youtube.com/shorts/aB3dE5fG7hI');
        expect(result.removed).toBe('?feature=…');
    });

    it('`feature` с другим значением остаётся, как вставлен', () => {
        const result = accepted(
            'YOUTUBE',
            'https://www.youtube.com/watch?v=aB3dE5fG7hI&feature=youtu.be'
        );
        expect(result.url).toBe(
            'https://www.youtube.com/watch?v=aB3dE5fG7hI&feature=youtu.be'
        );
        expect(result.removed).toBeNull();
    });

    it('TikTok `/t/…` с хвостом — хвост срезан (доводка)', () => {
        const result = accepted(
            'TIKTOK',
            'https://www.tiktok.com/t/ZT8abcDEf/?_t=ZN-8sXyzAbC&_r=1'
        );
        expect(result.url).toBe('https://www.tiktok.com/t/ZT8abcDEf/');
    });

    it('без хвоста — `removed` пуст, адрес не меняется', () => {
        const result = accepted('FACEBOOK', 'https://fb.watch/s9Kp2LmQ1x/');
        expect(result.url).toBe('https://fb.watch/s9Kp2LmQ1x/');
        expect(result.removed).toBeNull();
    });
});

describe('набор ссылок к публикации (сервер, сценарий 6)', () => {
    it('порядок — как в форме, адреса нормальные, хвосты срезаны', () => {
        expect(
            parseSocialLinks([
                { network: 'INSTAGRAM', url: 'instagram.com/reel/C9x' },
                {
                    network: 'TIKTOK',
                    url: 'https://vm.tiktok.com/ZNd8Jw2aQ/?_t=abc&_r=1',
                },
            ])
        ).toEqual({
            ok: true,
            links: [
                { network: 'INSTAGRAM', url: 'https://instagram.com/reel/C9x' },
                { network: 'TIKTOK', url: 'https://vm.tiktok.com/ZNd8Jw2aQ/' },
            ],
        });
    });

    it('пустая строка без ссылки при публикации убирается', () => {
        expect(
            parseSocialLinks([
                { network: 'TIKTOK', url: '' },
                { network: 'YOUTUBE', url: 'youtu.be/aB3' },
            ])
        ).toEqual({
            ok: true,
            links: [{ network: 'YOUTUBE', url: 'https://youtu.be/aB3' }],
        });
    });

    it('нет ссылок — пустой набор', () => {
        expect(parseSocialLinks([])).toEqual({ ok: true, links: [] });
        expect(parseSocialLinks(undefined)).toEqual({ ok: true, links: [] });
    });

    it('неверная ссылка — отказ с ошибкой у её строки', () => {
        expect(
            parseSocialLinks([
                { network: 'TIKTOK', url: 'vm.tiktok.com/ZNd8Jw2aQ' },
                { network: 'INSTAGRAM', url: 'youtube.com/shorts/aB3' },
                { network: 'YOUTUBE', url: 'youtube.com/@jane' },
            ])
        ).toEqual({ ok: false, errors: [null, 'network', 'channel'] });
    });

    it('две строки одной сети — отказ', () => {
        expect(
            parseSocialLinks([
                { network: 'TIKTOK', url: 'vm.tiktok.com/a' },
                { network: 'TIKTOK', url: 'vm.tiktok.com/b' },
            ])
        ).toEqual({ ok: false, errors: [null, 'duplicate'] });
    });

    it('пять строк — отказ', () => {
        const five = [
            { network: 'TIKTOK', url: 'vm.tiktok.com/a' },
            { network: 'INSTAGRAM', url: 'instagram.com/p/a' },
            { network: 'FACEBOOK', url: 'fb.watch/a' },
            { network: 'YOUTUBE', url: 'youtu.be/a' },
            { network: 'YOUTUBE', url: 'youtu.be/b' },
        ];
        expect(parseSocialLinks(five)).toMatchObject({ ok: false });
    });

    it('неизвестная сеть — отказ', () => {
        expect(
            parseSocialLinks([{ network: 'VK', url: 'vk.com/video1_2' }])
        ).toEqual({ ok: false, errors: ['unknown'] });
    });

    it('не список, не строки — отказ', () => {
        expect(parseSocialLinks('vm.tiktok.com/a')).toMatchObject({
            ok: false,
        });
        expect(
            parseSocialLinks([{ network: 'TIKTOK', url: 42 }])
        ).toMatchObject({ ok: false });
    });

    it('слишком длинный адрес — отказ', () => {
        expect(
            parseSocialLinks([
                {
                    network: 'TIKTOK',
                    url: `vm.tiktok.com/${'a'.repeat(600)}`,
                },
            ])
        ).toEqual({ ok: false, errors: ['tooLong'] });
    });
});

describe('ссылки черновика — без проверки адреса (решение 5 декабря)', () => {
    it('неверная ссылка хранится, как её ввели', () => {
        expect(
            parseDraftLinks([
                { network: 'TIKTOK', url: 'tiktok.com/@jane.art24' },
                { network: 'INSTAGRAM', url: '' },
            ])
        ).toEqual({
            ok: true,
            links: [
                { network: 'TIKTOK', url: 'tiktok.com/@jane.art24' },
                { network: 'INSTAGRAM', url: '' },
            ],
        });
    });

    it('размер ограничен: не больше четырёх строк, разумная длина', () => {
        const row = (network: string) => ({ network, url: 'x' });
        expect(
            parseDraftLinks([
                row('TIKTOK'),
                row('INSTAGRAM'),
                row('FACEBOOK'),
                row('YOUTUBE'),
                row('TIKTOK'),
            ])
        ).toEqual({ ok: false });
        expect(
            parseDraftLinks([{ network: 'TIKTOK', url: 'a'.repeat(600) }])
        ).toEqual({ ok: false });
    });

    it('сеть — одна из четырёх и не дважды', () => {
        expect(parseDraftLinks([{ network: 'VK', url: '' }])).toEqual({
            ok: false,
        });
        expect(
            parseDraftLinks([
                { network: 'TIKTOK', url: '' },
                { network: 'TIKTOK', url: '' },
            ])
        ).toEqual({ ok: false });
    });

    it('нет поля — пустой набор', () => {
        expect(parseDraftLinks(undefined)).toEqual({ ok: true, links: [] });
    });
});

describe('строка у кнопок (`b41`): первая неверная ссылка', () => {
    it('называет сеть строки и что не так', () => {
        expect(
            firstLinkProblem([
                { network: 'TIKTOK', url: 'vm.tiktok.com/ZNd8Jw2aQ' },
                { network: 'INSTAGRAM', url: 'youtube.com/shorts/aB3' },
                { network: 'YOUTUBE', url: 'youtube.com/@jane' },
            ])
        ).toEqual({ network: 'INSTAGRAM', problem: 'network' });
    });

    it('пустые строки и верные ссылки — ничего', () => {
        expect(
            firstLinkProblem([
                { network: 'TIKTOK', url: '' },
                { network: 'YOUTUBE', url: 'youtu.be/aB3' },
            ])
        ).toBeNull();
    });
});
