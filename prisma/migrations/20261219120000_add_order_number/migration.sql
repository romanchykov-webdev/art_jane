-- Номер заказа (задача 31, задача 10): `JA-ГГММДД-NNN` — дата создания по
-- Риму и порядковый за этот день с нулями до трёх знаков. Новые номера
-- выдаёт `nextOrderNumber` (`src/lib/order-number.ts`) через счётчик ниже;
-- уже существующие заказы получают номера здесь, по дате создания,
-- порядковые внутри дня.
--
-- Порядок шагов: колонка сначала допускает NULL, номера проставляются,
-- и только потом NOT NULL и уникальность — иначе ALTER упал бы на первой
-- же строке без номера.

-- AlterTable
ALTER TABLE "Order" ADD COLUMN "number" TEXT;

-- CreateTable
CREATE TABLE "OrderNumberCounter" (
    "day" DATE NOT NULL,
    "last" INTEGER NOT NULL,

    CONSTRAINT "OrderNumberCounter_pkey" PRIMARY KEY ("day")
);

-- Номера прежним заказам. `createdAt` хранится в UTC без пояса (так пишет
-- Prisma): сначала объявляем его UTC, потом переводим в римское время.
-- Заказы одного мгновения различаются по `id`, чтобы порядок был твёрдым.
-- Тысячный за день — четыре цифры: `lpad` обрезал бы его до трёх.
WITH numbered AS (
    SELECT
        "id",
        (("createdAt" AT TIME ZONE 'UTC') AT TIME ZONE 'Europe/Rome')::date AS "day",
        ROW_NUMBER() OVER (
            PARTITION BY (("createdAt" AT TIME ZONE 'UTC') AT TIME ZONE 'Europe/Rome')::date
            ORDER BY "createdAt", "id"
        ) AS "seq"
    FROM "Order"
)
UPDATE "Order" AS o
SET "number" = 'JA-' || to_char(n."day", 'YYMMDD') || '-' ||
    CASE WHEN n."seq" < 1000 THEN lpad(n."seq"::text, 3, '0') ELSE n."seq"::text END
FROM numbered AS n
WHERE o."id" = n."id";

-- Счётчик продолжает с последнего номера каждого дня: следующий заказ
-- того же дня (если такой ещё будет) не повторит уже выданный номер.
INSERT INTO "OrderNumberCounter" ("day", "last")
SELECT
    (("createdAt" AT TIME ZONE 'UTC') AT TIME ZONE 'Europe/Rome')::date,
    COUNT(*)
FROM "Order"
GROUP BY 1;

-- AlterTable
ALTER TABLE "Order" ALTER COLUMN "number" SET NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX "Order_number_key" ON "Order"("number");
