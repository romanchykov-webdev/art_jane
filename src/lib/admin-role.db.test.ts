import 'dotenv/config';

import { randomUUID } from 'node:crypto';

import { PrismaPg } from '@prisma/adapter-pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { PrismaClient } from '@/generated/prisma';

import { grantAdmin, isAdmin, revokeAdmin } from './admin-role';

/**
 * Роль владельца (задача 34, сценарии 2–4) — на настоящей базе: выдача и
 * снятие по почте, проверка по `id` из сессии. Роль читается из базы на
 * каждый вызов, поэтому снятая действует сразу. Что панель при этом
 * отвечает 404, — `e2e/panel.spec.ts`.
 *
 * Пользователь — свой, `e2e-…@example.test`, удаляется за собой.
 */
const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
});

const email = `e2e-${randomUUID()}@example.test`;
let userId = '';

beforeAll(async () => {
    const user = await prisma.user.create({
        data: { email, name: 'E2E Role' },
    });
    userId = user.id;
});

afterAll(async () => {
    await prisma.user.deleteMany({ where: { email } });
    await prisma.$disconnect();
});

describe('роль владельца', () => {
    it('новый пользователь — покупатель, не владелец', async () => {
        const user = await prisma.user.findUniqueOrThrow({
            where: { id: userId },
        });
        expect(user.role).toBe('CUSTOMER');
        expect(await isAdmin(prisma, userId)).toBe(false);
    });

    it('выдача по почте — владелец', async () => {
        await expect(grantAdmin(prisma, email)).resolves.toBe('ADMIN');
        expect(await isAdmin(prisma, userId)).toBe(true);
    });

    it('сценарий 4: снятая роль действует сразу', async () => {
        await expect(revokeAdmin(prisma, email)).resolves.toBe('CUSTOMER');
        expect(await isAdmin(prisma, userId)).toBe(false);
    });

    it('почта без учётной записи — ошибка, а не тишина', async () => {
        await expect(
            grantAdmin(prisma, `e2e-${randomUUID()}@example.test`)
        ).rejects.toThrow(/нет учётной записи/);
    });

    it('почта без учёта регистра и пробелов по краям', async () => {
        await expect(
            grantAdmin(prisma, `  ${email.toUpperCase()} `)
        ).resolves.toBe('ADMIN');
        await revokeAdmin(prisma, email);
    });

    it('нет сессии или пользователя — не владелец', async () => {
        expect(await isAdmin(prisma, null)).toBe(false);
        expect(await isAdmin(prisma, randomUUID())).toBe(false);
    });
});
