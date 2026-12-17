import { describe, expect, it } from 'vitest';

import { validateLogin, validateRegister } from '@/lib/validations/auth';

/**
 * Сценарий 4 задачи 29: пустое поле, неверный адрес, пароль короче 8,
 * пароли не совпадают — ошибка под полем, запроса на сервер нет. Здесь —
 * сама проверка; что запрос не уходит, проверяет `e2e/auth-dialog.spec.ts`.
 */
const validRegister = {
    name: 'Женя',
    email: 'jane@example.com',
    password: 'correct-horse',
    confirm: 'correct-horse',
};

describe('validateLogin', () => {
    it('верные данные — ошибок нет', () => {
        expect(
            validateLogin({ email: 'jane@example.com', password: '12345678' })
        ).toEqual({});
    });

    it('пустые поля', () => {
        expect(validateLogin({ email: '', password: '' })).toEqual({
            email: 'emailRequired',
            password: 'passwordRequired',
        });
    });

    it('пробелы — тоже пустое поле', () => {
        expect(validateLogin({ email: '   ', password: '12345678' })).toEqual({
            email: 'emailRequired',
        });
    });

    it('неверный адрес', () => {
        for (const email of ['jane@example', 'jane', 'jane@', '@example.com']) {
            expect(
                validateLogin({ email, password: '12345678' }),
                email
            ).toEqual({ email: 'emailInvalid' });
        }
    });

    it('адрес с пробелами по краям — верный: при отправке они срезаются', () => {
        expect(
            validateLogin({ email: ' jane@example.com ', password: '12345678' })
        ).toEqual({});
    });

    it('пароль короче восьми — и на входе: сервер короче не принимал никогда', () => {
        expect(
            validateLogin({ email: 'jane@example.com', password: '1234567' })
        ).toEqual({ password: 'passwordTooShort' });
    });
});

describe('validateRegister', () => {
    it('верные данные — ошибок нет', () => {
        expect(validateRegister(validRegister)).toEqual({});
    });

    it('пустые поля', () => {
        expect(
            validateRegister({ name: '', email: '', password: '', confirm: '' })
        ).toEqual({
            name: 'nameRequired',
            email: 'emailRequired',
            password: 'passwordRequired',
            confirm: 'confirmRequired',
        });
    });

    it('имя из одних пробелов — пустое', () => {
        expect(validateRegister({ ...validRegister, name: '  ' })).toEqual({
            name: 'nameRequired',
        });
    });

    it('неверный адрес', () => {
        expect(
            validateRegister({ ...validRegister, email: 'jane@example' })
        ).toEqual({ email: 'emailInvalid' });
    });

    it('пароль короче восьми', () => {
        expect(
            validateRegister({
                ...validRegister,
                password: '1234567',
                confirm: '1234567',
            })
        ).toEqual({ password: 'passwordTooShort' });
    });

    it('пароли не совпадают — ошибка под повтором', () => {
        expect(
            validateRegister({ ...validRegister, confirm: 'correct-horsE' })
        ).toEqual({ confirm: 'confirmMismatch' });
    });

    it('сразу несколько ошибок — у каждого поля своя', () => {
        expect(
            validateRegister({
                name: 'Женя',
                email: 'jane@example',
                password: 'correct-horse',
                confirm: 'correct-hors',
            })
        ).toEqual({ email: 'emailInvalid', confirm: 'confirmMismatch' });
    });
});
