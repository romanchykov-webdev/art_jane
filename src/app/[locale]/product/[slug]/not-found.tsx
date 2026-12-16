import { NotFoundView } from '@/components/shared/not-found-view';

/**
 * Вещи по этому адресу нет в базе — второе состояние `b48`, «Вещи больше
 * нет». Сюда же придут старые ссылки после переименования вещи: адрес
 * пересобирается из названия (задача 13).
 */
export default function ProductNotFound() {
    return <NotFoundView variant="item" />;
}
