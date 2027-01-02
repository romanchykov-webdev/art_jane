import { auth } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { releasedWhere } from '@/lib/released';
import { redirect } from '@/i18n/navigation';
import { requireLocale } from '@/i18n/locale';
import { headers as getHeaders } from 'next/headers';

import { LogoGoHome } from '@/components/shared/logo-go-home';
import { ProfileHeader } from '@/components/shared/profile/profile-header';
import { ProfileTabs } from '@/components/shared/profile/profile-tabs';

export default async function ProfilePage({
    params,
}: {
    params: Promise<{ locale: string }>;
}) {
    // Язык идёт в `redirect` — сначала проверка: незнакомый получает 404.
    const locale = requireLocale((await params).locale);

    // 1. Проверка сессии на сервере
    const session = await auth.api.getSession({
        headers: await getHeaders(),
    });

    if (!session?.user) {
        return redirect({ href: '/', locale });
    }

    // 2. Запрашиваем пользователя + достаем orders
    const { userData, now } = await loadProfile(session.user.id);
    if (!userData) return redirect({ href: '/', locale });

    const orders = userData.orders;

    // `<main>` — у раскладки (`[locale]/layout.tsx`): второй внутри него
    // был лишним ориентиром для чтения с экрана (задача 30, сценарий 8).
    return (
        <div className="px-4 pt-32 pb-20 md:px-8">
            <div className="mx-auto max-w-5xl">
                <LogoGoHome
                    classNameWrapper="mb-8 md:mb-12"
                    classNameLogo="flex-1 items-center justify-center [&>span]:tracking-[0.14em] max-md:[&>span]:text-2xl"
                />

                <ProfileHeader
                    user={userData}
                    details={{
                        firstName: userData.firstName,
                        lastName: userData.lastName,
                        phone: userData.phone,
                        street: userData.street,
                        city: userData.city,
                        state: userData.state,
                        country: userData.country,
                        postalCode: userData.postalCode,
                    }}
                />

                <ProfileTabs orders={orders} now={now} />
            </div>
        </div>
    );
}

/**
 * Пользователь со всем, что показывает профиль, и время запроса — от него
 * считается таймер брони на карточках заказов (задача 31). Время берётся
 * здесь, а не в теле страницы: рендер обязан быть чистым.
 */
async function loadProfile(userId: string) {
    const now = Date.now();
    // Избранное и корзина — только вышедшие вещи (задача 36); заказы — все:
    // купленное остаётся купленным, даже если вещь потом отложили.
    const released = { product: releasedWhere(new Date(now)) };
    const userData = await prisma.user.findUnique({
        where: { id: userId },
        include: {
            favorites: { where: released, include: { product: true } },
            cartItems: { where: released, include: { product: true } },
            // Карточке заказа (`b37`) — номер, статус, снимок доставки и
            // суммы, позиции со снимком цены и названия; от вещи — только
            // адрес и фото.
            orders: {
                select: {
                    id: true,
                    number: true,
                    status: true,
                    createdAt: true,
                    updatedAt: true,
                    totalAmount: true,
                    customerName: true,
                    customerPhone: true,
                    shippingStreet: true,
                    shippingPostalCode: true,
                    shippingCity: true,
                    shippingState: true,
                    shippingCountry: true,
                    items: {
                        select: {
                            id: true,
                            priceAtOrder: true,
                            titleAtOrder: true,
                            product: {
                                select: { slug: true, thumbnailFront: true },
                            },
                        },
                        orderBy: { createdAt: 'asc' },
                    },
                },
                orderBy: { createdAt: 'desc' },
            },
        },
    });

    return { userData, now };
}
