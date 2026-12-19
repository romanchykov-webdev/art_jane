import 'dotenv/config';

import { PrismaPg } from '@prisma/adapter-pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { PrismaClient } from '@/generated/prisma';

import { nextOrderNumber } from './order-number';

/**
 * Выдача номера заказа (задача 31, сценарий 2) — на настоящей базе:
 * атомарность `INSERT … ON CONFLICT … RETURNING` проверяется только ею.
 * Локально — общая база разработки (правило «База» этапа кода), в CI —
 * Postgres из `vitest.yml`.
 *
 * Дни — в 1999 году, где настоящих заказов не бывает; строки счётчика за
 * эти дни тест убирает до и после себя.
 */
const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
});

const DAY_1 = new Date('1999-03-01T09:00:00Z');
const DAY_1_LATER = new Date('1999-03-01T18:00:00Z');
const DAY_2 = new Date('1999-03-02T09:00:00Z');
const DAY_RACE = new Date('1999-03-03T09:00:00Z');
const DAY_BURST = new Date('1999-03-04T09:00:00Z');
const TEST_DAYS = ['1999-03-01', '1999-03-02', '1999-03-03', '1999-03-04'];

async function clearTestDays() {
    await prisma.$executeRaw`
        DELETE FROM "OrderNumberCounter"
        WHERE "day" = ANY(${TEST_DAYS}::date[])
    `;
}

function issue(createdAt: Date) {
    return prisma.$transaction(tx => nextOrderNumber(tx, createdAt));
}

beforeAll(clearTestDays);

afterAll(async () => {
    await clearTestDays();
    await prisma.$disconnect();
});

describe('nextOrderNumber', () => {
    it('заказы одного дня получают номера подряд', async () => {
        expect(await issue(DAY_1)).toBe('JA-990301-001');
        expect(await issue(DAY_1_LATER)).toBe('JA-990301-002');
        expect(await issue(DAY_1)).toBe('JA-990301-003');
    });

    it('следующий день начинается с 001', async () => {
        expect(await issue(DAY_2)).toBe('JA-990302-001');
        expect(await issue(DAY_2)).toBe('JA-990302-002');
    });

    it('откат транзакции не съедает номер', async () => {
        await expect(
            prisma.$transaction(async tx => {
                await nextOrderNumber(tx, DAY_2);
                throw new Error('откат');
            })
        ).rejects.toThrow('откат');
        expect(await issue(DAY_2)).toBe('JA-990302-003');
    });

    it('два заказа одновременно — разные номера, второй ждёт первого', async () => {
        // Первая транзакция берёт номер и держит строку счётчика, пока не
        // закончится; вторая стартует, когда первая уже внутри. Это и есть
        // гонка за первый номер дня: строки счётчика ещё нет ни у кого.
        let release!: () => void;
        const held = new Promise<void>(resolve => (release = resolve));
        let firstIssued!: () => void;
        const issuedFirst = new Promise<void>(
            resolve => (firstIssued = resolve)
        );

        const first = prisma.$transaction(
            async tx => {
                const number = await nextOrderNumber(tx, DAY_RACE);
                firstIssued();
                await held;
                return number;
            },
            { timeout: 20_000 }
        );

        await issuedFirst;
        const second = prisma.$transaction(
            tx => nextOrderNumber(tx, DAY_RACE),
            { timeout: 20_000, maxWait: 10_000 }
        );
        setTimeout(release, 500);

        expect(await Promise.all([first, second])).toEqual([
            'JA-990303-001',
            'JA-990303-002',
        ]);
    });

    it('пять заказов разом — пять разных номеров подряд', async () => {
        const numbers = await Promise.all(
            Array.from({ length: 5 }, () => issue(DAY_BURST))
        );
        expect([...numbers].sort()).toEqual([
            'JA-990304-001',
            'JA-990304-002',
            'JA-990304-003',
            'JA-990304-004',
            'JA-990304-005',
        ]);
    });
});
