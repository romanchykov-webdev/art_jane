'use server';

import { revalidatePath } from 'next/cache';
import { headers } from 'next/headers';

import { auth } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { getSafeErrorData } from '@/lib/safe-error';
import {
    SECTION_FIELDS,
    detailsErrors,
    detailsSchemas,
    isBlankSection,
    type DetailsErrors,
    type DetailsSection,
    type StoredDetails,
} from '@/lib/validations/profile-details';

export type SaveDetailsResult =
    | { ok: true; details: Partial<StoredDetails> }
    | { ok: false; code: 'UNAUTHORIZED' }
    | { ok: false; code: 'INVALID'; errors: DetailsErrors }
    | { ok: false; code: 'INTERNAL' };

/**
 * Запись раздела «Моих данных» (задача 32, лист `b39`) — **единственное
 * место, которое пишет восемь полей доставки `User`**. Отсюда их берёт
 * форма оформления (`checkout/page.tsx`): до этой задачи их не писал никто,
 * и подстановка была мёртвым кодом.
 *
 * - Только для вошедшего и только его строка: `id` — из сессии, не из
 *   запроса.
 * - Раздел за раз — частичное обновление: «Получатель» пишет имя, фамилию
 *   и телефон, «Адрес доставки» — пять полей адреса; другой раздел не
 *   меняется.
 * - Проверка — та же схема, что в форме (`profile-details.ts`). Лишнее
 *   схема отбрасывает: почту, имя учётной записи и прочее не тронет, даже
 *   если их прислали.
 * - Пустой регион пишется `null`: человек его стёр — значит, стереть.
 * - Раздел, очищенный целиком, стирается: все его поля `null`, другой
 *   раздел цел (решение владельца 20 декабря). Это проверяется **до**
 *   схемы — она пустое не пропустит. Частично стереть обязательное
 *   по-прежнему нельзя: такой раздел идёт в схему и получает ошибку.
 *
 * Отвечает результатом, а не исключением: плашка показывает тост своего
 * раздела или ошибки под полями.
 */
export async function saveProfileDetails(
    section: DetailsSection,
    input: unknown
): Promise<SaveDetailsResult> {
    const session = await auth.api.getSession({ headers: await headers() });
    if (!session?.user) return { ok: false, code: 'UNAUTHORIZED' };

    // Аргументы экшена приходят от клиента: раздел тоже проверяется.
    if (!Object.hasOwn(detailsSchemas, section)) {
        return { ok: false, code: 'INVALID', errors: {} };
    }

    let data: Partial<StoredDetails>;
    if (isBlankSection(section, input)) {
        data = Object.fromEntries(
            SECTION_FIELDS[section].map(field => [field, null])
        );
    } else {
        const parsed = detailsSchemas[section].safeParse(input);
        if (!parsed.success) {
            return {
                ok: false,
                code: 'INVALID',
                errors: detailsErrors(parsed.error),
            };
        }
        data =
            'street' in parsed.data
                ? { ...parsed.data, state: parsed.data.state || null }
                : parsed.data;
    }

    try {
        await prisma.user.update({
            where: { id: session.user.id },
            data,
            select: { id: true },
        });
    } catch (error) {
        // Без личных данных: ошибка проверки Prisma перечисляет аргументы
        // вызова — имя, телефон и адрес.
        console.error('[SAVE_PROFILE_DETAILS_ERROR]', getSafeErrorData(error));
        return { ok: false, code: 'INTERNAL' };
    }

    // Путь по структуре файлов: голый '/profile' молча ничего не обновит.
    revalidatePath('/[locale]/profile', 'page');
    return { ok: true, details: data };
}
