import { PrismaPg } from '@prisma/adapter-pg';
import 'dotenv/config';

import { PrismaClient } from '../src/generated/prisma';
import {
    accountReport,
    checkedGrantAdmin,
    revokeAdmin,
} from '../src/lib/admin-role';

/**
 * Выдача и снятие роли владельца (задача 34):
 *
 *     npm run admin:grant -- <почта> [--password-is-mine]
 *     npm run admin:revoke -- <почта>
 *
 * Учётная запись должна уже существовать: человек сначала регистрируется
 * на сайте, потом получает роль. База — `DATABASE_URL` из `.env`, та же,
 * что у сайта: скрипт меняет настоящие учётные записи, запускать его
 * только по слову владельца.
 *
 * Выдача сначала печатает, как в учётную запись входят (пароль, Google) и
 * когда она заведена (задача 35). Только Google с подтверждённой почтой —
 * роль выдаётся сразу. Есть пароль — отказ без `--password-is-mine`:
 * владелец подтверждает, что пароль заводил сам и входит с ним. Иначе чужой,
 * заранее заведший учётную запись на почту владельца, получил бы роль.
 */

const REFUSALS = {
    password:
        'У учётной записи есть пароль. Если его заводили вы и входите с ним, ' +
        'повторите с флагом --password-is-mine. Если не вы — роль не выдавайте.',
    unverified:
        'Почта учётной записи не подтверждена — роль не выдана. ' +
        'Войдите на сайт через Google и повторите.',
    noMethod: 'У учётной записи нет ни одного способа входа — роль не выдана.',
} as const;

async function main() {
    const args = process.argv.slice(2);
    const passwordIsMine = args.includes('--password-is-mine');
    const [action, email] = args.filter(arg => !arg.startsWith('--'));

    if ((action !== 'grant' && action !== 'revoke') || !email) {
        console.error(
            'Как: npm run admin:grant -- <почта> [--password-is-mine] (или admin:revoke)'
        );
        process.exitCode = 1;
        return;
    }

    const prisma = new PrismaClient({
        adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
    });

    try {
        if (action === 'revoke') {
            const role = await revokeAdmin(prisma, email);
            console.log(`${email.trim().toLowerCase()}: роль ${role}`);
            return;
        }

        const result = await checkedGrantAdmin(prisma, email, {
            passwordIsMine,
        });
        console.log(accountReport(result.summary));
        if (result.granted) {
            console.log(`${result.summary.email}: роль ADMIN`);
        } else {
            console.error(REFUSALS[result.reason]);
            process.exitCode = 1;
        }
    } catch (error) {
        console.error(error instanceof Error ? error.message : error);
        process.exitCode = 1;
    } finally {
        await prisma.$disconnect();
    }
}

void main();
