import { PrismaPg } from '@prisma/adapter-pg';
import 'dotenv/config';
import { Prisma, PrismaClient, ProductStatus } from '../src/generated/prisma';
import { CATEGORIES, PHOTOS, PRODUCTS, type SeedProduct } from './seed-data';

const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL! });
const prisma = new PrismaClient({ adapter });

// Longsleeve «Il Mio Mondo» → longsleeve-il-mio-mondo
function toSlug(title: string): string {
    return title
        .normalize('NFD')
        .replace(/[̀-ͯ]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '');
}

// Проверка до очистки — над тем, что реально уходит в базу: опечатка в
// данных не должна оставить базу пустой.
function assertSeedData(products: SeedProduct[]): void {
    const categorySlugs = new Set<string>();
    const categoryNames = new Set<string>();
    for (const { slug, name } of CATEGORIES) {
        if (categorySlugs.has(slug))
            throw new Error(`Адрес категории повторяется: ${slug}`);
        if (categoryNames.has(name))
            throw new Error(`Имя категории повторяется: ${name}`);
        categorySlugs.add(slug);
        categoryNames.add(name);
    }

    const names = new Map<string, string>();
    const slugs = new Map<string, string>();
    for (const { title } of products) {
        const name = title.match(/«(.+)»/)?.[1];
        if (!name) throw new Error(`Нет имени в ёлочках: ${title}`);
        const sameName = names.get(name);
        if (sameName)
            throw new Error(
                `Имя повторяется: ${name} — ${sameName} и ${title}`
            );
        names.set(name, title);

        const slug = toSlug(title);
        if (!slug) throw new Error(`Пустой адрес у вещи: ${title}`);
        const sameSlug = slugs.get(slug);
        if (sameSlug)
            throw new Error(
                `Адрес повторяется: ${slug} — ${sameSlug} и ${title}`
            );
        slugs.set(slug, title);
    }
}

async function main() {
    assertSeedData(Object.values(PRODUCTS).flat());

    // Очистка и запись — одна транзакция: сбой посередине откатывает всё, и
    // база остаётся какой была. Срок с запасом — база удалённая.
    await prisma.$transaction(seed, { maxWait: 20_000, timeout: 60_000 });
}

async function seed(tx: Prisma.TransactionClient): Promise<void> {
    // Строка заказа держит вещь без каскада, поэтому заказы — до вещей.
    // Пользователей, сессии и учётные записи не трогаем.
    console.log('Cleaning up catalog and orders... 🗑️');
    await tx.cartItem.deleteMany();
    await tx.favorite.deleteMany();
    await tx.order.deleteMany();
    // Заказов нет — и счётчик номеров с нуля: иначе первый заказ дня после
    // сида получил бы не `001`.
    await tx.orderNumberCounter.deleteMany();
    await tx.product.deleteMany();
    await tx.category.deleteMany();

    console.log('Seeding categories and products... 🎨');
    // Витрина сортирует по дате создания, от новых. Даты идут шагом в минуту
    // по кругу категорий: внутри категории порядок как в списке, а в общем
    // каталоге категории перемешаны.
    const now = Date.now();
    const minute = 60 * 1000;
    let productCount = 0;

    for (const [categoryIndex, category] of CATEGORIES.entries()) {
        const { id: categoryId } = await tx.category.create({
            data: category,
        });

        const { count } = await tx.product.createMany({
            data: PRODUCTS[category.slug].map(
                ({ photos, ...product }, position) => ({
                    ...product,
                    slug: toSlug(product.title),
                    status: ProductStatus.AVAILABLE,
                    thumbnailFront: PHOTOS[photos].front,
                    thumbnailBack: PHOTOS[photos].back,
                    gallery: [PHOTOS[photos].front, PHOTOS[photos].back],
                    sequenceFolder: 'sequence',
                    sequenceFrameCount: 174,
                    categoryId,
                    createdAt: new Date(
                        now -
                            (position * CATEGORIES.length + categoryIndex) *
                                minute
                    ),
                })
            ),
        });
        productCount += count;
    }

    console.log(
        `Seeded ${CATEGORIES.length} categories, ${productCount} products 🚀`
    );

    console.log('Seeding site settings...');
    await tx.siteSettings.upsert({
        where: { id: 'global' },
        update: {},
        create: {
            id: 'global',
            heroSequenceFolder: 'sequence',
            heroSequenceFrameCount: 174,
        },
    });
    console.log('Site settings seeded.');
}

main()
    .catch(e => {
        console.error(e);
        process.exit(1);
    })
    .finally(async () => {
        await prisma.$disconnect();
    });
