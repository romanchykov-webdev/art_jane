import { Toaster } from '@/components/ui/sonner';
import type { Metadata } from 'next';
import { hasLocale, NextIntlClientProvider } from 'next-intl';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import '../globals.css';

// fonts
import { HideOnCheckout } from '@/components/shared/hide-on-checkout';
import { MobileFabs } from '@/components/shared/mobile-fabs';
import { MotionProvider } from '@/components/shared/motion-provider';
import { SiteFooter } from '@/components/shared/site-footer';
import { fontVariables } from '@/lib/fonts';

// Импорты для Hydration Pipeline
import { getShopState } from '@/actions/shop-actions';
import { GuestSyncBridge } from '@/components/shared/guest-sync-bridge';
import { ShopStoreProvider } from '@/components/shop-store-provider';
import { requireLocale } from '@/i18n/locale';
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
    const locale = requireLocale((await params).locale);
    setRequestLocale(locale);

    // Чтение корзины и избранного из БД на стороне сервера
    const { cart, favorites } = await getShopState();
    return (
        <html lang={locale} className={`${fontVariables} scroll-smooth`}>
            <body className="font-sans antialiased bg-background text-foreground min-h-screen flex flex-col">
                {/* Язык и словарь для клиентских компонентов: без провайдера
                    не работают `Link` и `useRouter` из `@/i18n/navigation`. */}
                <NextIntlClientProvider>
                    <MotionProvider>
                        <ShopStoreProvider initialState={{ cart, favorites }}>
                            {/* ДОБАВЛЕНО: Глобальный слушатель слияния */}
                            <GuestSyncBridge />
                            {/* Header (Navbar) */}
                            <main className="grow flex flex-col">
                                {children}
                            </main>
                            {/* Футер (b51): после main — на коротких
                                экранах (404) прижат к низу окна. На
                                оформлении его нет: там короткая строка К3. */}
                            {/* `data-site-chrome` — витрина: в панели
                                владельца футера и плавающих кнопок нет
                                (задача 34, `globals.css`). */}
                            <div data-site-chrome className="contents">
                                <HideOnCheckout>
                                    <SiteFooter />
                                </HideOnCheckout>
                            </div>
                            <Toaster />
                            <div data-site-chrome className="contents">
                                <MobileFabs />
                            </div>
                        </ShopStoreProvider>
                    </MotionProvider>
                </NextIntlClientProvider>
            </body>
        </html>
    );
}
