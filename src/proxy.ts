import createMiddleware from 'next-intl/middleware';
import type { NextRequest } from 'next/server';
import { routing } from './i18n/routing';

const handleI18nRouting = createMiddleware(routing);

export function proxy(request: NextRequest) {
    // 1. Сначала маршрутизация по языку: `/` → `/ru`, `/shop?…` → `/ru/shop?…`.
    //    Ответ — либо перенаправление, либо пропуск запроса дальше к странице.
    const response = handleI18nRouting(request);

    // 2. Гостевой бейджик (кука) ставится на тот же ответ — в том числе на
    //    перенаправление: браузер сохранит куку и придёт за `/ru` уже с ней.
    const guestId = request.cookies.get('jane_guest_id')?.value;

    if (!guestId) {
        response.cookies.set({
            name: 'jane_guest_id',
            value: crypto.randomUUID(), // Нативный, сверхбыстрый генератор UUID
            httpOnly: true, // Защита от XSS: JS в браузере не сможет украсть эту куку
            secure: process.env.NODE_ENV === 'production', // Передавать только по HTTPS на проде
            sameSite: 'lax', // Защита от CSRF
            path: '/', // Кука доступна на всех страницах сайта
            maxAge: 60 * 60 * 24 * 30, // Срок годности: 30 дней
        });
    }

    return response;
}

// 3. Где Proxy НЕ работает
export const config = {
    matcher: [
        /*
         * Игнорируем запросы к:
         * - api (наши эндпоинты — они без языка в адресе)
         * - _next (статика и оптимизатор картинок) и _vercel (служебное Vercel)
         * - любые файлы, то есть пути с точкой: favicon.ico, кадры
         *   public/sequence, картинки. Зачем тратить ресурсы сервера на
         *   выдачу куки картинке? :)
         */
        '/((?!api|_next|_vercel|.*\\..*).*)',
    ],
};
