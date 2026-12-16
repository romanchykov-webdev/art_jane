'use client';

// Адрес без языка: `/checkout`, а не `/ru/checkout`
import { usePathname } from '@/i18n/navigation';

/** Оформление заказа и всё под ним: `/checkout`, `/checkout/success`. */
export function isCheckoutPath(pathname: string) {
    return pathname === '/checkout' || pathname.startsWith('/checkout/');
}

/**
 * Не показывает содержимое на оформлении заказа. Так скрыт футер (задача
 * 28): на самом оформлении в К3 встанет короткая строка, а успех и отмену
 * оплаты К3 решит вместе с ней (решение владельца 14 декабря). Серверный
 * футер приходит сюда готовой разметкой — обёртка его только прячет.
 */
export function HideOnCheckout({ children }: { children: React.ReactNode }) {
    const pathname = usePathname();
    if (isCheckoutPath(pathname)) return null;
    return children;
}
