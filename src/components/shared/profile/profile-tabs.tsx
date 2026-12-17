'use client';

import { Prisma } from '@/generated/prisma';
import { Heart, Package, ShoppingCart } from 'lucide-react';
import { useTranslations } from 'next-intl';

import { AnimatedProfileList } from '@/components/shared/profile/animated-profile-list';
import { EmptyTabState } from '@/components/shared/profile/empty-tab-state';
import { OrderCard } from '@/components/shared/profile/order-card';
import { TabTriggerItem } from '@/components/shared/profile/tab-trigger-item';
import { useShopStore } from '@/components/shop-store-provider';
import { Tabs, TabsContent, TabsList } from '@/components/ui/tabs';

type ProfileOrder = Prisma.OrderGetPayload<{
    include: { items: { include: { product: true } } };
}>;

interface ProfileTabsProps {
    orders: ProfileOrder[];
}

/**
 * Вкладки профиля (листы `b35`, `b36`): «Избранное», «Корзина», «Заказы»
 * со счётчиками. Избранное и корзина — из стора, одного источника со
 * шторками: убрал вещь — число, строка и итог меняются сразу (сценарий 3).
 *
 * Полоса — ниша `ui/tabs`; на телефоне вкладки столбиком в три строки
 * (подтверждено на `b35`). Скругление полосы в столбик — 32 (выступ 28 +
 * отступ 4): таблетка высотой в три вкладки срезала бы углы крайних.
 */
export function ProfileTabs({ orders }: ProfileTabsProps) {
    const t = useTranslations('profile');
    const favorites = useShopStore(state => state.favorites);
    const cart = useShopStore(state => state.cart);

    const iconProps = { strokeWidth: 1.6 } as const;

    return (
        <Tabs defaultValue="favorites" className="w-full">
            <TabsList
                aria-label={t('tabs.label')}
                className="mb-8 grid grid-cols-1 max-md:rounded-[32px] md:grid-cols-3"
            >
                <TabTriggerItem
                    value="favorites"
                    label={t('tabs.favorites')}
                    count={favorites.length}
                />
                <TabTriggerItem
                    value="cart"
                    label={t('tabs.cart')}
                    count={cart.length}
                />
                <TabTriggerItem
                    value="orders"
                    label={t('tabs.orders')}
                    count={orders.length}
                />
            </TabsList>

            <TabsContent value="favorites">
                {favorites.length > 0 ? (
                    <AnimatedProfileList type="favorite" items={favorites} />
                ) : (
                    <EmptyTabState
                        icon={<Heart {...iconProps} />}
                        text={t('empty.favorites')}
                    />
                )}
            </TabsContent>

            <TabsContent value="cart">
                {cart.length > 0 ? (
                    <AnimatedProfileList type="cart" items={cart} />
                ) : (
                    <EmptyTabState
                        icon={<ShoppingCart {...iconProps} />}
                        text={t('empty.cart')}
                    />
                )}
            </TabsContent>

            <TabsContent value="orders">
                {/* Карточка заказа и номер `JA-…` — задача 31. */}
                {orders.length > 0 ? (
                    <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                        {orders.map(order => (
                            <OrderCard key={order.id} order={order} />
                        ))}
                    </div>
                ) : (
                    <EmptyTabState
                        icon={<Package {...iconProps} />}
                        text={t('empty.orders')}
                    />
                )}
            </TabsContent>
        </Tabs>
    );
}
