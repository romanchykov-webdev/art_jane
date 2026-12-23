import type { PrismaClient, UserRole } from '@/generated/prisma';

/**
 * Роль владельца (задача 34): выдача, снятие и проверка. Клиент базы
 * передаётся снаружи — функции общие у панели (`src/lib/admin.ts`), у
 * скрипта `npm run admin:grant` / `admin:revoke` и у тестов.
 */

type Db = Pick<PrismaClient, 'user'>;

/** better-auth хранит почту в нижнем регистре. */
function normalize(email: string): string {
    return email.trim().toLowerCase();
}

async function setRole(
    db: Pick<AccountDb, 'user'> | Db,
    email: string,
    role: UserRole
): Promise<UserRole> {
    const address = normalize(email);
    const { count } = await db.user.updateMany({
        where: { email: address },
        data: { role },
    });
    if (count === 0) {
        throw new Error(`У почты ${address} нет учётной записи`);
    }
    return role;
}

/** Делает учётную запись владельцем. Почты нет в базе — ошибка. */
export function grantAdmin(db: Db, email: string): Promise<UserRole> {
    return setRole(db, email, 'ADMIN');
}

/** Возвращает учётной записи роль покупателя. Действует сразу. */
export function revokeAdmin(db: Db, email: string): Promise<UserRole> {
    return setRole(db, email, 'CUSTOMER');
}

/**
 * Владелец ли пользователь — по базе, а не по сессии: в сессии роли нет,
 * и снятая роль должна действовать на следующем же запросе.
 */
export async function isAdmin(
    db: Db,
    userId: string | null | undefined
): Promise<boolean> {
    if (!userId) return false;
    const user = await db.user.findUnique({
        where: { id: userId },
        select: { role: true },
    });
    return user?.role === 'ADMIN';
}

/*
 * Защита выдачи роли (задача 35, п. 14; находка проверки безопасности
 * 22 декабря). Почта при регистрации не подтверждается: чужой мог заранее
 * завести учётную запись на почту владельца со своим паролем, а вход через
 * Google потом склеился бы с ней — и роль владельца досталась бы учётной
 * записи, от которой у чужого есть пароль. Поэтому скрипт сначала
 * показывает, как в учётную запись входят, и только Google с
 * подтверждённой почтой проходит без вопросов.
 */

/** Способ входа: `credential` better-auth — это пароль. */
export type SignInMethod = 'password' | 'google' | (string & {});

export interface AccountSummary {
    email: string;
    createdAt: Date;
    emailVerified: boolean;
    /** По алфавиту, без повторов. */
    methods: SignInMethod[];
}

export type GrantRefusal = 'password' | 'unverified' | 'noMethod';
export type GrantDecision = { ok: true } | { ok: false; reason: GrantRefusal };

type AccountDb = {
    user: {
        findUnique(args: {
            where: { email: string };
            select: {
                email: true;
                createdAt: true;
                emailVerified: true;
                accounts: { select: { providerId: true } };
            };
        }): Promise<{
            email: string;
            createdAt: Date;
            emailVerified: boolean;
            accounts: { providerId: string }[];
        } | null>;
        updateMany(args: {
            where: { email: string };
            data: { role: UserRole };
        }): PromiseLike<{ count: number }>;
    };
};

/** Как входят в учётную запись. Почты нет в базе — ошибка. */
export async function describeAccount(
    db: Pick<AccountDb, 'user'>,
    email: string
): Promise<AccountSummary> {
    const address = normalize(email);
    const user = await db.user.findUnique({
        where: { email: address },
        select: {
            email: true,
            createdAt: true,
            emailVerified: true,
            accounts: { select: { providerId: true } },
        },
    });
    if (!user) throw new Error(`У почты ${address} нет учётной записи`);

    const methods = [
        ...new Set(
            user.accounts.map(({ providerId }) =>
                providerId === 'credential' ? 'password' : providerId
            )
        ),
    ].sort();
    return {
        email: user.email,
        createdAt: user.createdAt,
        emailVerified: user.emailVerified,
        methods,
    };
}

/**
 * Можно ли выдать роль. Есть пароль — только с `--password-is-mine`:
 * владелец подтверждает, что пароль заводил сам и входит с ним. Без
 * пароля — только Google с подтверждённой почтой.
 */
export function grantDecision(
    summary: AccountSummary,
    { passwordIsMine }: { passwordIsMine: boolean }
): GrantDecision {
    if (summary.methods.length === 0) return { ok: false, reason: 'noMethod' };
    if (summary.methods.includes('password')) {
        return passwordIsMine
            ? { ok: true }
            : { ok: false, reason: 'password' };
    }
    if (summary.methods.includes('google') && summary.emailVerified) {
        return { ok: true };
    }
    return { ok: false, reason: 'unverified' };
}

const METHOD_NAMES: Record<string, string> = {
    password: 'пароль',
    google: 'Google',
};

const CREATED_FORMAT = new Intl.DateTimeFormat('ru-RU', {
    timeZone: 'Europe/Rome',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
});

/** Что печатает скрипт перед решением: почта, способы входа, дата. */
export function accountReport(summary: AccountSummary): string {
    const methods = summary.methods.length
        ? summary.methods.map(m => METHOD_NAMES[m] ?? m).join(', ')
        : 'нет';
    return [
        `Учётная запись: ${summary.email}`,
        `Способы входа: ${methods}`,
        `Заведена: ${CREATED_FORMAT.format(summary.createdAt)} (по Риму)`,
        `Почта: ${summary.emailVerified ? 'почта подтверждена' : 'почта не подтверждена'}`,
    ].join('\n');
}

/**
 * Выдача роли с проверкой — то, что делает `npm run admin:grant`. Роль
 * пишется, только если `grantDecision` разрешил.
 */
export async function checkedGrantAdmin(
    db: Pick<AccountDb, 'user'>,
    email: string,
    options: { passwordIsMine: boolean }
): Promise<
    | { summary: AccountSummary; granted: true }
    | { summary: AccountSummary; granted: false; reason: GrantRefusal }
> {
    const summary = await describeAccount(db, email);
    const decision = grantDecision(summary, options);
    if (!decision.ok) {
        return { summary, granted: false, reason: decision.reason };
    }
    await setRole(db, email, 'ADMIN');
    return { summary, granted: true };
}
