import { describe, expect, it, vi } from 'vitest';

import {
    accountReport,
    checkedGrantAdmin,
    grantDecision,
    type AccountSummary,
} from './admin-role';

/**
 * Защита `npm run admin:grant` (задача 35, п. 14, сценарий 9; находка
 * проверки безопасности 22 декабря). Почта при регистрации не
 * подтверждается: чужой мог заранее завести учётную запись на почту
 * владельца со своим паролем, а вход через Google потом склеился бы с ней.
 *
 * - Только Google с подтверждённой почтой — роль выдаётся.
 * - Есть пароль (один или вместе с Google) — отказ без
 *   `--password-is-mine`; с флагом — выдаётся.
 * - Печать называет способы входа и дату заведения.
 */
const CREATED = new Date('2026-12-01T09:05:00Z');

function summary(over: Partial<AccountSummary>): AccountSummary {
    return {
        email: 'jane@example.test',
        createdAt: CREATED,
        emailVerified: true,
        methods: ['google'],
        ...over,
    };
}

describe('grantDecision', () => {
    it('только Google с подтверждённой почтой — роль выдаётся', () => {
        expect(grantDecision(summary({}), { passwordIsMine: false })).toEqual({
            ok: true,
        });
    });

    it('только пароль — отказ без флага', () => {
        expect(
            grantDecision(summary({ methods: ['password'] }), {
                passwordIsMine: false,
            })
        ).toEqual({ ok: false, reason: 'password' });
    });

    it('пароль вместе с Google — тоже отказ без флага', () => {
        expect(
            grantDecision(summary({ methods: ['google', 'password'] }), {
                passwordIsMine: false,
            })
        ).toEqual({ ok: false, reason: 'password' });
    });

    it('с флагом --password-is-mine — выдаётся', () => {
        expect(
            grantDecision(summary({ methods: ['password'] }), {
                passwordIsMine: true,
            })
        ).toEqual({ ok: true });
        expect(
            grantDecision(
                summary({
                    methods: ['google', 'password'],
                    emailVerified: false,
                }),
                { passwordIsMine: true }
            )
        ).toEqual({ ok: true });
    });

    it('Google без подтверждённой почты — отказ', () => {
        expect(
            grantDecision(summary({ emailVerified: false }), {
                passwordIsMine: false,
            })
        ).toEqual({ ok: false, reason: 'unverified' });
    });

    it('ни одного способа входа — отказ', () => {
        expect(
            grantDecision(summary({ methods: [] }), { passwordIsMine: true })
        ).toEqual({ ok: false, reason: 'noMethod' });
    });
});

describe('accountReport', () => {
    it('называет способы входа и дату заведения (по Риму)', () => {
        const text = accountReport(
            summary({ methods: ['google', 'password'] })
        );
        expect(text).toContain('jane@example.test');
        expect(text).toContain('пароль');
        expect(text).toContain('Google');
        expect(text).toContain('01.12.2026, 10:05');
        expect(text).toContain('почта подтверждена');
    });

    it('без способов входа так и говорит', () => {
        expect(accountReport(summary({ methods: [] }))).toContain('нет');
    });
});

describe('checkedGrantAdmin', () => {
    /** База-заглушка: учётная запись с заданными способами входа. */
    function fakeDb(providers: string[], emailVerified = true) {
        const updateMany = vi.fn(async () => ({ count: 1 }));
        const findUnique = vi.fn(async () => ({
            email: 'jane@example.test',
            createdAt: CREATED,
            emailVerified,
            accounts: providers.map(providerId => ({ providerId })),
        }));
        return {
            db: { user: { findUnique, updateMany } },
            updateMany,
        };
    }

    it('Google с подтверждённой почтой — роль записана', async () => {
        const { db, updateMany } = fakeDb(['google']);
        const result = await checkedGrantAdmin(db, ' Jane@Example.test ', {
            passwordIsMine: false,
        });
        expect(result.granted).toBe(true);
        expect(result.summary.methods).toEqual(['google']);
        expect(updateMany).toHaveBeenCalledWith({
            where: { email: 'jane@example.test' },
            data: { role: 'ADMIN' },
        });
    });

    it('пароль без флага — роль не тронута', async () => {
        const { db, updateMany } = fakeDb(['credential', 'google']);
        const result = await checkedGrantAdmin(db, 'jane@example.test', {
            passwordIsMine: false,
        });
        expect(result).toMatchObject({ granted: false, reason: 'password' });
        expect(result.summary.methods).toEqual(['google', 'password']);
        expect(updateMany).not.toHaveBeenCalled();
    });

    it('пароль с флагом — роль записана', async () => {
        const { db, updateMany } = fakeDb(['credential']);
        const result = await checkedGrantAdmin(db, 'jane@example.test', {
            passwordIsMine: true,
        });
        expect(result.granted).toBe(true);
        expect(updateMany).toHaveBeenCalledTimes(1);
    });

    it('нет учётной записи — ошибка «нет учётной записи»', async () => {
        const db = {
            user: { findUnique: vi.fn(async () => null), updateMany: vi.fn() },
        };
        await expect(
            checkedGrantAdmin(db, 'nobody@example.test', {
                passwordIsMine: true,
            })
        ).rejects.toThrow(/нет учётной записи/);
    });
});
