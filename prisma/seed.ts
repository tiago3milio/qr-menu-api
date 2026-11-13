import "dotenv/config";
import bcrypt from "bcryptjs";
import { prisma } from "../src/lib/prisma.js";

const DEMO_SLUG = "casa-da-praca";
const DEMO_OWNER = {
  name: "Dono Demo",
  email: "owner@casa-da-praca.local",
  password: "owner123",
};
const DEMO_STAFF = {
  name: "Sala Demo",
  email: "staff@casa-da-praca.local",
  password: "staff123",
};

async function seedSuperAdmin() {
  const email = process.env.SUPER_ADMIN_EMAIL?.trim();
  const password = process.env.SUPER_ADMIN_PASSWORD;
  const name = process.env.SUPER_ADMIN_NAME?.trim() || "Super Admin";

  if (!email || !password) {
    console.log("SUPER_ADMIN ignorado. Defina SUPER_ADMIN_EMAIL e SUPER_ADMIN_PASSWORD para o criar.");
    return;
  }

  if (password.length < 10 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    throw new Error("SUPER_ADMIN_PASSWORD deve ter pelo menos 10 caracteres, com letra e número.");
  }

  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    console.log("SUPER_ADMIN já existe. Nada foi alterado.");
    return;
  }

  await prisma.user.create({
    data: {
      name,
      email,
      passwordHash: await bcrypt.hash(password, 10),
      role: "SUPER_ADMIN",
    },
  });
  console.log("SUPER_ADMIN criado.");
}

async function seedDemo() {
  const existing = await prisma.restaurant.findUnique({ where: { slug: DEMO_SLUG } });
  if (existing) {
    console.log("Restaurante demo já existe. Nada foi alterado.");
    return;
  }

  const [ownerHash, staffHash] = await Promise.all([
    bcrypt.hash(DEMO_OWNER.password, 10),
    bcrypt.hash(DEMO_STAFF.password, 10),
  ]);

  await prisma.$transaction(async (tx) => {
    const restaurant = await tx.restaurant.create({
      data: {
        name: "Casa da Praça",
        slug: DEMO_SLUG,
        primaryColor: "#1f3d32",
        accentColor: "#c4552a",
        openingHours: "12:00–23:00",
        suspended: false,
        subscriptionStatus: "ACTIVE",
        users: {
          create: [
            {
              name: DEMO_OWNER.name,
              email: DEMO_OWNER.email,
              passwordHash: ownerHash,
              role: "ADMIN",
            },
            {
              name: DEMO_STAFF.name,
              email: DEMO_STAFF.email,
              passwordHash: staffHash,
              role: "KITCHEN",
            },
          ],
        },
        tables: {
          create: [1, 2, 3, 4].map((number) => ({ number, active: true })),
        },
        categories: {
          create: [
            { name: "Entradas", sortOrder: 0 },
            { name: "Pratos", sortOrder: 1 },
          ],
        },
      },
      include: { categories: true },
    });

    const categoryId = (name: string) => {
      const category = restaurant.categories.find((entry) => entry.name === name);
      if (!category) throw new Error(`Categoria ${name} em falta no seed.`);
      return category.id;
    };

    await tx.menuItem.createMany({
      data: [
        {
          restaurantId: restaurant.id,
          categoryId: categoryId("Entradas"),
          name: "Pão e azeitonas",
          description: "Pão torrado e azeitonas da casa.",
          price: 3.5,
          sortOrder: 0,
        },
        {
          restaurantId: restaurant.id,
          categoryId: categoryId("Entradas"),
          name: "Salada da horta",
          description: "Folhas, pepino e azeite.",
          price: 6,
          isVegan: true,
          isGlutenFree: true,
          sortOrder: 1,
        },
        {
          restaurantId: restaurant.id,
          categoryId: categoryId("Pratos"),
          name: "Arroz de marisco",
          description: "Arroz caldoso com marisco.",
          price: 18,
          sortOrder: 0,
        },
        {
          restaurantId: restaurant.id,
          categoryId: categoryId("Pratos"),
          name: "Francesinha",
          description: "Esgotada hoje. Continua visível na ementa.",
          price: 14,
          soldOut: true,
          sortOrder: 1,
        },
      ],
    });
  });

  console.log("Restaurante demo criado: /m/casa-da-praca");
  console.log(`ADMIN ${DEMO_OWNER.email}`);
  console.log(`KITCHEN ${DEMO_STAFF.email}`);
}

await seedSuperAdmin();
await seedDemo();
await prisma.$disconnect();
