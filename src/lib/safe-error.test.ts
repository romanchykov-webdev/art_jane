import { describe, expect, it } from 'vitest';

import { getSafeErrorData } from './safe-error';

describe('getSafeErrorData', () => {
    it('вычёркивает сообщение ошибки проверки Prisma: в нём аргументы вызова', () => {
        const error = new Error(
            'Invalid `prisma.user.update()` invocation: { phone: "+393201234567", street: "Via Roma 12" }'
        );
        error.name = 'PrismaClientValidationError';

        const safe = getSafeErrorData(error);

        expect(safe.message).toBe('[CENSORED_PII]');
        expect(JSON.stringify(safe)).not.toContain('+393201234567');
        expect(JSON.stringify(safe)).not.toContain('Via Roma');
    });

    it('у прочих ошибок оставляет имя, сообщение и код', () => {
        const error = Object.assign(new Error('Connection refused'), {
            code: 'P1001',
        });

        expect(getSafeErrorData(error)).toEqual({
            name: 'Error',
            message: 'Connection refused',
            code: 'P1001',
        });
    });

    it('не-ошибку превращает в строку', () => {
        expect(getSafeErrorData('сбой')).toEqual({
            name: 'UnknownError',
            message: 'сбой',
        });
    });
});
