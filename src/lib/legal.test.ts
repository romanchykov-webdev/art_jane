import { describe, expect, it } from 'vitest';

import {
    LEGAL_SECTIONS,
    LEGAL_VERSION,
    legalVersionDate,
    sectionFromHash,
} from './legal';

/**
 * «Документы» (задача 33, сценарии 1 и 2): редакция и якоря разделов.
 * Как раздел открывается и подсвечивается — в `e2e/about-legal.spec.ts`.
 */

describe('LEGAL_VERSION', () => {
    it('редакция от 15 ноября 2026', () => {
        expect(LEGAL_VERSION).toBe('2026-11-15');
    });

    it('дата редакции — 15 ноября 2026 в любом поясе', () => {
        const date = legalVersionDate();
        const ru = (options: Intl.DateTimeFormatOptions) =>
            new Intl.DateTimeFormat('ru', {
                ...options,
                timeZone: 'UTC',
            }).format(date);

        expect(ru({ day: 'numeric', month: 'long' })).toBe('15 ноября');
        expect(ru({ year: 'numeric' })).toBe('2026');
    });
});

describe('LEGAL_SECTIONS', () => {
    it('восемь разделов в порядке листа b50', () => {
        expect(LEGAL_SECTIONS).toEqual([
            'seller',
            'payment',
            'delivery',
            'returns',
            'custom',
            'reviews',
            'data',
            'contact',
        ]);
    });
});

describe('sectionFromHash', () => {
    it('якорь раздела — его имя', () => {
        expect(sectionFromHash('#returns')).toBe('returns');
        expect(sectionFromHash('#contact')).toBe('contact');
        expect(sectionFromHash('#seller')).toBe('seller');
    });

    it('без решётки — тоже', () => {
        expect(sectionFromHash('data')).toBe('data');
    });

    it('пустой и чужой якорь — не раздел', () => {
        expect(sectionFromHash('')).toBeNull();
        expect(sectionFromHash('#')).toBeNull();
        expect(sectionFromHash('#nope')).toBeNull();
        // Якоря борда (`lg-4`) в коде не живут.
        expect(sectionFromHash('#lg-4')).toBeNull();
        // Прототип объекта — не раздел.
        expect(sectionFromHash('#constructor')).toBeNull();
    });

    it('регистр и закодированные знаки — как в адресе', () => {
        expect(sectionFromHash('#Returns')).toBeNull();
        expect(sectionFromHash('#returns%20')).toBeNull();
    });
});
