import { createNavigation } from 'next-intl/navigation';
import { routing } from './routing';

/**
 * Обёртки над навигацией Next, которые сами подставляют язык в адрес.
 *
 * Внутренние ссылки и переходы — только отсюда, не из `next/link` и
 * `next/navigation`: `<Link href="/checkout">` ведёт на `/ru/checkout`, а
 * `usePathname()` возвращает адрес без языка (`/checkout`).
 * `getPathname` — для адресов, которые уходят наружу (например, в Stripe).
 */
export const { Link, redirect, usePathname, useRouter, getPathname } =
    createNavigation(routing);
