import 'dotenv/config';

import { randomBytes } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

/**
 * Миграция номера заказа (задача 31, сценарий 3): после неё у всех прежних
 * заказов есть номер, номера не повторяются, счётчик продолжает с того,
 * на чём остановились старые заказы.
 *
 * Миграция исполняется как есть — текстом файла — во временной схеме, где
 * лежит таблица `Order` с заказами «до». Временная схема, а не `public`:
 * живые заказы тест не трогает, а схема убирается за собой. Из таблицы
 * заказов миграция читает только `id` и `createdAt` — их и хватает.
 *
 * Соединение — `DIRECT_URL`: `SET search_path` живёт в сессии, а через
 * пулер в режиме транзакций (`DATABASE_URL`) сессия не своя.
 */
const MIGRATIONS = join(process.cwd(), 'prisma', 'migrations');
const schema = `t31_${randomBytes(4).toString('hex')}`;
const client = new Client({ connectionString: process.env.DIRECT_URL });

// Вставляются вперемешку: номер обязан идти по времени создания, а не по
// порядку строк. `d1` и `d2` созданы в одно мгновение — тогда по `id`.
const ORDERS: [id: string, createdAt: string][] = [
    ['e', '2026-09-30T10:00:00Z'],
    ['d2', '2026-09-29T08:00:00Z'],
    ['b', '2026-09-28T22:30:00Z'], // 00:30 по Риму — уже 29-е
    ['f', '2026-12-31T23:30:00Z'], // зимой Рим = UTC+1 — уже 2027-й
    ['a', '2026-09-28T21:59:00Z'], // 23:59 по Риму — ещё 28-е
    ['d1', '2026-09-29T08:00:00Z'],
];

beforeAll(async () => {
    await client.connect();
    await client.query(`CREATE SCHEMA "${schema}"`);
    await client.query(`SET search_path TO "${schema}"`);
    await client.query(`
        CREATE TABLE "Order" (
            "id" TEXT NOT NULL PRIMARY KEY,
            "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
        )
    `);
    for (const [id, createdAt] of ORDERS) {
        // Время в базе — UTC без пояса, как пишет Prisma.
        await client.query(
            `INSERT INTO "Order" ("id", "createdAt")
             VALUES ($1, ($2::timestamptz AT TIME ZONE 'UTC'))`,
            [id, createdAt]
        );
    }

    const dir = readdirSync(MIGRATIONS).find(name =>
        name.endsWith('_add_order_number')
    );
    if (!dir) throw new Error('миграции `…_add_order_number` нет');
    await client.query(
        readFileSync(join(MIGRATIONS, dir, 'migration.sql'), 'utf8')
    );
});

afterAll(async () => {
    await client.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    await client.end();
});

describe('миграция номера заказа', () => {
    it('прежние заказы получают номера по дате создания по Риму', async () => {
        const { rows } = await client.query<{ id: string; number: string }>(
            `SELECT "id", "number" FROM "Order" ORDER BY "id"`
        );
        expect(Object.fromEntries(rows.map(r => [r.id, r.number]))).toEqual({
            a: 'JA-260928-001',
            b: 'JA-260929-001',
            d1: 'JA-260929-002',
            d2: 'JA-260929-003',
            e: 'JA-260930-001',
            f: 'JA-270101-001',
        });
    });

    it('номер обязателен и уникален', async () => {
        const { rows } = await client.query<{ is_nullable: string }>(
            `SELECT "is_nullable" FROM information_schema.columns
             WHERE table_schema = $1 AND table_name = 'Order'
               AND column_name = 'number'`,
            [schema]
        );
        expect(rows).toEqual([{ is_nullable: 'NO' }]);

        await expect(
            client.query(
                `INSERT INTO "Order" ("id", "number") VALUES ('dup', 'JA-260929-001')`
            )
        ).rejects.toThrow(/unique|duplicate/i);
    });

    it('счётчик продолжает с последнего номера каждого дня', async () => {
        const { rows } = await client.query<{ day: string; last: number }>(
            `SELECT to_char("day", 'YYYY-MM-DD') AS "day", "last"
             FROM "OrderNumberCounter" ORDER BY "day"`
        );
        expect(rows).toEqual([
            { day: '2026-09-28', last: 1 },
            { day: '2026-09-29', last: 3 },
            { day: '2026-09-30', last: 1 },
            { day: '2027-01-01', last: 1 },
        ]);
    });
});
