-- Дата выхода вещи (задача 36, шаг К7): вещь видна покупателю, только
-- когда `publishedAt <= now()`. Отложенная вещь для покупателя не
-- существует — её страница «Страницы нет», в списках, корзине и
-- избранном её не видно, оформить её нельзя.
--
-- Существующие вещи вышли тогда же, когда были заведены: `publishedAt`
-- = `createdAt`, поэтому порядок витрины (теперь по `publishedAt`) не
-- меняется.
--
-- Поле только добавляется: код на `main` и `dev` его не читает, ему
-- миграция не мешает (база одна на все окружения).

-- AlterTable
ALTER TABLE "Product" ADD COLUMN "publishedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- Backfill
UPDATE "Product" SET "publishedAt" = "createdAt";
