import { PrismaPg } from '@prisma/adapter-pg';
import 'dotenv/config';
import { PrismaClient } from '../src/generated/prisma';

import { EMAIL_DOMAIN, EMAIL_PREFIX } from './buyer-user';

/**
 * Работа с базой для setup и teardown проекта `buyer`. Отдельно от
 * `buyer-user.ts`, чтобы конфиг Playwright, которому нужен только путь к
 * состоянию входа, не тянул клиент Prisma. Адрес базы — `DATABASE_URL`:
 * локально из `.env`, в CI — из окружения workflow.
 */

const testUsers = {
    email: { startsWith: EMAIL_PREFIX, endsWith: EMAIL_DOMAIN },
};

export async function withPrisma<T>(fn: (prisma: PrismaClient) => Promise<T>) {
    const adapter = new PrismaPg({
        connectionString: process.env.DATABASE_URL!,
    });
    const prisma = new PrismaClient({ adapter });
    try {
        return await fn(prisma);
    } finally {
        await prisma.$disconnect();
    }
}

/**
 * Удаляет всех тестовых покупателей — и до регистрации, и после прогона:
 * прерванный прогон хвостов не оставляет. Каскад в схеме уносит сессии,
 * учётные записи, корзину, избранное и блокировку оформления.
 */
export function deleteTestUsers(): Promise<number> {
    return withPrisma(async prisma => {
        const { count } = await prisma.user.deleteMany({ where: testUsers });
        return count;
    });
}

export function countTestUsers(): Promise<number> {
    return withPrisma(prisma => prisma.user.count({ where: testUsers }));
}

/**
 * Удаляет пользователей по точным адресам — для спеков, которые заводят
 * своих (задача 29). Только тестовые адреса: всё, что не
 * `e2e-…@example.test`, отбрасывается, даже если передано по ошибке.
 */
export function deleteUsersByEmail(emails: readonly string[]): Promise<number> {
    const own = emails.filter(
        email => email.startsWith(EMAIL_PREFIX) && email.endsWith(EMAIL_DOMAIN)
    );
    if (own.length === 0) return Promise.resolve(0);
    return withPrisma(async prisma => {
        const { count } = await prisma.user.deleteMany({
            where: { email: { in: own } },
        });
        return count;
    });
}
