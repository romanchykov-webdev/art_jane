import { notFound } from 'next/navigation';

/**
 * Ловит все адреса с языком, для которых нет страницы (`/ru/unknown`), и
 * отдаёт 404 в дизайне сайта — `[locale]/not-found.tsx`. Без неё Next
 * показал бы свою безликую страницу 404.
 */
export default function CatchAllPage() {
    notFound();
}
