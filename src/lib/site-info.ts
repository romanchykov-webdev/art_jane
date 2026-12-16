/**
 * Сведения о продавце и соцсети — для футера (лист `b51`, задача 28).
 *
 * Единственное место в коде, где они живут. В К7 их начнут править в
 * «Настройках» панели (`b57`, задача 17), и этот модуль заменится чтением
 * из базы. Пока настоящих сведений нет — заглушки борда; на сайте ничего
 * не выдумывать. Почта на `.example`: домен зарезервирован и никому не
 * принадлежит, письма покупателей не уйдут к чужому человеку. Настоящие
 * сведения — в чек-листе запуска (К12).
 */

export interface Seller {
    /** Имя или название продавца. */
    name: string;
    /** Номер Partita IVA. */
    vat: string;
    email: string;
}

export const SELLER: Seller = {
    name: 'Имя или название',
    vat: 'номер',
    email: 'hello@janeart.example',
};

export interface SocialLink {
    /** Имя сети — оно же подпись ссылки: «TikTok», «Instagram». */
    name: string;
    href: string;
}

/** В порядке добавления; в футер встаёт каждая. */
export const SOCIAL_LINKS: readonly SocialLink[] = [
    { name: 'TikTok', href: 'https://www.tiktok.com/@jane.art24' },
];
