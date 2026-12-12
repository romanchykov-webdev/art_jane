import { auth } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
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
    const userData = await prisma.user.findUnique({
        where: { id: session.user.id },
        include: {
            favorites: { include: { product: true } },
            cartItems: { include: { product: true } },
            orders: {
                include: {
                    items: {
                        include: { product: true },
                    },
                },
                orderBy: { createdAt: 'desc' },
            },
        },
    });

    if (!userData) return redirect({ href: '/', locale });

    const orders = userData.orders;

    return (
        <main className="min-h-screen pt-32 pb-20 px-4 md:px-8">
            <div className="max-w-5xl mx-auto">
                {/* Go tu home and logo */}
                <LogoGoHome
                    classNameWrapper="mb-12"
                    classNameLogo="items-center justify-center flex-1"
                />

                {/* Profile data header */}
                <ProfileHeader user={userData} />

                {/* tabs sections and content */}
                <ProfileTabs orders={orders} />
            </div>
        </main>
    );
}
