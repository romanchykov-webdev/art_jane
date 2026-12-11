import { Toaster } from '@/components/ui/sonner';
import type { Metadata } from 'next';
import { hasLocale, NextIntlClientProvider } from 'next-intl';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import '../globals.css';

// fonts
import { MobileFabs } from '@/components/shared/mobile-fabs';
import { interFont, janeFont } from '@/lib/fonts';

// Импорты для Hydration Pipeline
import { getShopState } from '@/actions/shop-actions';
import { GuestSyncBridge } from '@/components/shared/guest-sync-bridge';
import { ShopStoreProvider } from '@/components/shop-store-provider';
import { routing } from '@/i18n/routing';

type Props = Readonly<{
    children: React.ReactNode;
    params: Promise<{ locale: string }>;
}>;

export async function generateMetadata({
    params,
}: Pick<Props, 'params'>): Promise<Metadata> {
    const { locale } = await params;
    if (!hasLocale(routing.locales, locale)) return {};

    const t = await getTranslations({ locale, namespace: 'common.metadata' });

    return {
        title: t('title'),
        description: t('description'),
    };
}

export default async function LocaleLayout({ children, params }: Props) {
    // Незнакомый язык в адресе (`/xx/…`, если запрос миновал proxy) — 404.
    const { locale } = await params;
    if (!hasLocale(routing.locales, locale)) {
        notFound();
    }
    setRequestLocale(locale);

    // Чтение корзины и избранного из БД на стороне сервера
    const { cart, favorites } = await getShopState();
    return (
        <html lang={locale} className="scroll-smooth">
            <body
                className={`${interFont.variable} ${janeFont.variable} font-sans antialiased bg-background text-foreground min-h-screen flex flex-col`}
            >
                {/* Язык и словарь для клиентских компонентов: без провайдера
                    не работают `Link` и `useRouter` из `@/i18n/navigation`. */}
                <NextIntlClientProvider>
                    <ShopStoreProvider initialState={{ cart, favorites }}>
                        {/* ДОБАВЛЕНО: Глобальный слушатель слияния */}
                        <GuestSyncBridge />
                        {/* Header (Navbar) */}
                        <main className="grow flex flex-col">{children}</main>
                        {/* Footer */}
                        <Toaster />
                        <MobileFabs />
                    </ShopStoreProvider>
                </NextIntlClientProvider>
            </body>
        </html>
    );
}
