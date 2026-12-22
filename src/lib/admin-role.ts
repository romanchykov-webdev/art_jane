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
    db: Db,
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
