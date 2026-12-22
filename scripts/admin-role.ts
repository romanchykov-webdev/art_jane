import { PrismaPg } from '@prisma/adapter-pg';
import 'dotenv/config';

import { PrismaClient } from '../src/generated/prisma';
import { grantAdmin, revokeAdmin } from '../src/lib/admin-role';

/**
 * Выдача и снятие роли владельца (задача 34):
 *
 *     npm run admin:grant -- <почта>
 *     npm run admin:revoke -- <почта>
 *
 * Учётная запись должна уже существовать: человек сначала регистрируется
 * на сайте, потом получает роль. База — `DATABASE_URL` из `.env`, та же,
 * что у сайта: скрипт меняет настоящие учётные записи, запускать его
 * только по слову владельца.
 */

async function main() {
    const [action, email] = process.argv.slice(2);

    if ((action !== 'grant' && action !== 'revoke') || !email) {
        console.error('Как: npm run admin:grant -- <почта> (или admin:revoke)');
        process.exitCode = 1;
        return;
    }

    const prisma = new PrismaClient({
        adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
    });

    try {
        const role =
            action === 'grant'
                ? await grantAdmin(prisma, email)
                : await revokeAdmin(prisma, email);
        console.log(`${email.trim().toLowerCase()}: роль ${role}`);
    } catch (error) {
        console.error(error instanceof Error ? error.message : error);
        process.exitCode = 1;
    } finally {
        await prisma.$disconnect();
    }
}

void main();
