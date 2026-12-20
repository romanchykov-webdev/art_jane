import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Запись «Моих данных» (задача 32, сценарий 2, лист `b39`): экшен —
 * единственное место, которое пишет восемь полей доставки `User`.
 *
 * - пишет только строку вошедшего;
 * - раздел за раз: «Получатель» — имя, фамилия, телефон; «Адрес доставки»
 *   — пять полей адреса; другой раздел не меняется;
 * - почту, имя учётной записи и прочее не трогает, даже если их прислали:
 *   аргументы экшена приходят от клиента, и верить им нельзя;
 * - гость сохранить не может.
 */

const getSession = vi.fn<() => Promise<{ user: { id: string } } | null>>();

vi.mock('next/headers', () => ({ headers: async () => new Headers() }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@/lib/auth', () => ({ auth: { api: { getSession } } }));

type Update = (args: {
    where: Record<string, unknown>;
    data: Record<string, unknown>;
    select?: unknown;
}) => Promise<Record<string, unknown>>;
const update = vi.fn<Update>(async ({ data }) => data);

vi.mock('@/lib/prisma', () => ({ prisma: { user: { update } } }));

const { saveProfileDetails } = await import('./profile-details');

const USER_ID = 'user-1';

/** То, что мог бы прислать подделанный запрос: все поля сразу. */
const everything = {
    firstName: '  Anna ',
    lastName: 'Rossi',
    phone: '+393201234567',
    street: 'Via Roma 12, App. 4',
    city: 'Milano',
    state: 'Lombardia',
    country: 'Italia',
    postalCode: '20121',
    email: 'hacker@example.com',
    name: 'Чужое имя',
    id: 'user-2',
    emailVerified: true,
    image: 'https://example.com/x.png',
};

beforeEach(() => {
    vi.clearAllMocks();
    getSession.mockResolvedValue({ user: { id: USER_ID } });
});

describe('saveProfileDetails', () => {
    it('«Получатель» пишет только имя, фамилию и телефон своей строки', async () => {
        const result = await saveProfileDetails('recipient', everything);

        expect(result).toEqual({
            ok: true,
            details: {
                firstName: 'Anna',
                lastName: 'Rossi',
                phone: '+393201234567',
            },
        });
        expect(update).toHaveBeenCalledTimes(1);
        const [args] = update.mock.calls[0]!;
        expect(args.where).toEqual({ id: USER_ID });
        expect(args.data).toEqual({
            firstName: 'Anna',
            lastName: 'Rossi',
            phone: '+393201234567',
        });
    });

    it('«Адрес доставки» пишет только пять полей адреса', async () => {
        const result = await saveProfileDetails('address', everything);

        expect(result.ok).toBe(true);
        const [args] = update.mock.calls[0]!;
        expect(args.where).toEqual({ id: USER_ID });
        expect(args.data).toEqual({
            street: 'Via Roma 12, App. 4',
            city: 'Milano',
            state: 'Lombardia',
            country: 'Italia',
            postalCode: '20121',
        });
    });

    it('пустой регион стирается, а не остаётся прежним', async () => {
        await saveProfileDetails('address', { ...everything, state: '  ' });
        const [args] = update.mock.calls[0]!;
        expect(args.data).toHaveProperty('state', null);
    });

    it('гость сохранить не может', async () => {
        getSession.mockResolvedValue(null);

        const result = await saveProfileDetails('recipient', everything);

        expect(result).toEqual({ ok: false, code: 'UNAUTHORIZED' });
        expect(update).not.toHaveBeenCalled();
    });

    it('проверка не пропустила — ничего не пишет, ошибки по полям', async () => {
        const result = await saveProfileDetails('recipient', {
            ...everything,
            phone: '+3932012',
        });

        expect(result).toEqual({
            ok: false,
            code: 'INVALID',
            errors: { phone: 'Введите номер полностью' },
        });
        expect(update).not.toHaveBeenCalled();
    });

    describe('раздел очищен целиком — стирается (решение владельца 20 декабря)', () => {
        it('«Получатель»: три поля — `null`, адрес и почта не тронуты', async () => {
            const result = await saveProfileDetails('recipient', {
                firstName: '',
                lastName: '  ',
                phone: '',
                // Подделанный запрос: чужие поля не должны доехать до базы.
                city: 'Napoli',
                email: 'hacker@example.com',
                name: 'Чужое имя',
            });

            const cleared = { firstName: null, lastName: null, phone: null };
            expect(result).toEqual({ ok: true, details: cleared });
            expect(update).toHaveBeenCalledTimes(1);
            const [args] = update.mock.calls[0]!;
            expect(args.where).toEqual({ id: USER_ID });
            expect(args.data).toEqual(cleared);
        });

        it('«Адрес доставки»: пять полей — `null`', async () => {
            const result = await saveProfileDetails('address', {
                street: '',
                city: '',
                state: '',
                country: '',
                postalCode: '',
                firstName: 'Anna',
            });

            const cleared = {
                street: null,
                city: null,
                state: null,
                country: null,
                postalCode: null,
            };
            expect(result).toEqual({ ok: true, details: cleared });
            const [args] = update.mock.calls[0]!;
            expect(args.data).toEqual(cleared);
        });

        it('гость стереть не может', async () => {
            getSession.mockResolvedValue(null);

            const result = await saveProfileDetails('address', {});

            expect(result).toEqual({ ok: false, code: 'UNAUTHORIZED' });
            expect(update).not.toHaveBeenCalled();
        });

        it('частично стереть обязательное по-прежнему нельзя', async () => {
            const result = await saveProfileDetails('recipient', {
                firstName: '',
                lastName: 'Rossi',
                phone: '',
            });

            expect(result).toMatchObject({ ok: false, code: 'INVALID' });
            expect(update).not.toHaveBeenCalled();
        });
    });

    it('незнакомый раздел — отказ без записи', async () => {
        const result = await saveProfileDetails(
            'account' as 'recipient',
            everything
        );

        expect(result).toEqual({ ok: false, code: 'INVALID', errors: {} });
        expect(update).not.toHaveBeenCalled();
    });

    it('сбой базы — отказ, а не исключение', async () => {
        update.mockRejectedValueOnce(new Error('connection lost'));
        vi.spyOn(console, 'error').mockImplementationOnce(() => {});

        const result = await saveProfileDetails('address', everything);

        expect(result).toEqual({ ok: false, code: 'INTERNAL' });
    });
});
