'use client';

import { Package, ShoppingCart } from 'lucide-react';
import { useFormatter, useTranslations } from 'next-intl';

import { useShopStore } from '@/components/shop-store-provider';
import { Button, buttonVariants } from '@/components/ui/button';
import {
    Sheet,
    SheetClose,
    SheetContent,
    SheetTrigger,
} from '@/components/ui/sheet';
import { useShopToasts } from '@/hooks/use-shop-toasts';
import { Link } from '@/i18n/navigation';
import { useSession } from '@/lib/auth-client';
import { cartTotal } from '@/lib/cart-total';
import { AuthDialog } from '../auth/auth-dialog';
import { CheckoutLinkLabel } from './checkout-button';
import { SheetEmpty, SheetHead } from './sheet-parts';
import { SheetItemCard } from './sheet-item-card';

interface CartSheetProps {
    /** Кнопка, открывающая шторку: в шапке или на телефоне. */
    children: React.ReactNode;
}

/**
 * Шторка корзины (лист `b26`, задача 27) — последний кадр перед
 * оформлением. Три состояния: вошёл — «Перейти к оплате»; гость — «Войти
 * и оформить» и строка о том, что вещи сохранятся; пусто — фраза и
 * «Продолжить покупки». Счётчик и строки — из стора, одного источника.
 */
export function CartSheet({ children }: CartSheetProps) {
    const t = useTranslations('cart');
    const format = useFormatter();
    const toasts = useShopToasts();

    const cart = useShopStore(state => state.cart);
    const removeFromCart = useShopStore(state => state.removeFromCart);
    const total = cartTotal(cart);

    const { data: session } = useSession();
    const isAuthenticated = !!session?.user;

    return (
        <Sheet>
            <SheetTrigger asChild>{children}</SheetTrigger>

            <SheetContent className="flex flex-col gap-0 max-sm:p-4.5">
                <SheetHead
                    icon={<ShoppingCart strokeWidth={1.9} />}
                    title={t('title')}
                    count={cart.length}
                />

                {cart.length === 0 ? (
                    <SheetEmpty
                        icon={<Package strokeWidth={1.6} />}
                        text={t('empty')}
                        action={
                            <SheetClose asChild>
                                <Button
                                    variant="outline"
                                    className="px-6 font-jane"
                                >
                                    {t('continue')}
                                </Button>
                            </SheetClose>
                        }
                    />
                ) : (
                    <>
                        <ul className="-mr-2 flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto py-5 pr-2">
                            {cart.map(item => (
                                <SheetItemCard
                                    as="li"
                                    key={item.id}
                                    item={item}
                                    removeLabel={t('remove')}
                                    onRemove={() => {
                                        removeFromCart(item.id).catch(() => {});
                                        toasts.cartToggled(false, item.title);
                                    }}
                                />
                            ))}
                        </ul>

                        <div className="flex flex-col gap-3.5 border-t border-well-line pt-4.5">
                            <div className="flex items-center justify-between text-xl font-bold text-t-1">
                                <span>{t('total')}</span>
                                <span className="num">
                                    {format.number(total / 100, {
                                        style: 'currency',
                                        currency: 'EUR',
                                        minimumFractionDigits: 0,
                                        maximumFractionDigits: 2,
                                    })}
                                </span>
                            </div>

                            {isAuthenticated ? (
                                <Link
                                    href="/checkout"
                                    className={buttonVariants({ size: 'cta' })}
                                >
                                    <CheckoutLinkLabel label={t('checkout')} />
                                </Link>
                            ) : (
                                <>
                                    <AuthDialog>
                                        <Button size="cta">
                                            {t('signIn')}
                                        </Button>
                                    </AuthDialog>
                                    <p className="text-center text-[12.5px] text-t-3">
                                        {t('guestNote')}
                                    </p>
                                </>
                            )}
                        </div>
                    </>
                )}
            </SheetContent>
        </Sheet>
    );
}
