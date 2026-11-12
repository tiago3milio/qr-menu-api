import { prisma } from "../../lib/prisma.js";
import { availabilityOf } from "../../lib/schedule.js";
import { socketManager } from "../../lib/websocket.js";
import { CartOp } from "./cart.schema.js";

type CartLineRow = {
  quantity: number;
  notes: string | null;
  menuItem: {
    id: string;
    restaurantId: string;
    name: string;
    price: { toString(): string };
    soldOut: boolean;
    stockCount: number | null;
    category: { soldOut: boolean };
  };
};

export async function readCart(restaurantId: string, tableId: string) {
  const cart = await prisma.tableCart.findUnique({
    where: { restaurantId_tableId: { restaurantId, tableId } },
    include: {
      lines: {
        orderBy: { id: "asc" },
        include: {
          menuItem: {
            select: {
              id: true,
              restaurantId: true,
              name: true,
              price: true,
              soldOut: true,
              stockCount: true,
              category: { select: { soldOut: true } },
            },
          },
        },
      },
    },
  });

  return present(restaurantId, cart?.lines ?? []);
}

export async function applyCartOp(input: CartOp & { restaurantId: string; tableId: string }) {
  const item = await prisma.menuItem.findFirst({
    where: { id: input.menuItemId, restaurantId: input.restaurantId },
    select: {
      id: true,
      active: true,
      soldOut: true,
      stockCount: true,
      category: { select: { active: true, soldOut: true, restaurantId: true } },
    },
  });

  if (!item || item.category.restaurantId !== input.restaurantId) {
    throw new Error("ITEM_UNAVAILABLE");
  }

  const delta = input.delta ?? 0;
  const adding = input.op === "add" && delta > 0;
  if (adding && (!item.active || !item.category.active || item.soldOut || item.category.soldOut || item.stockCount === 0)) {
    throw new Error("ITEM_UNAVAILABLE");
  }

  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      await writeCartLine(input, item.stockCount);
      break;
    } catch (error) {
      if (!isUniqueConflict(error) || attempt === 2) throw error;
    }
  }

  const snapshot = await readCart(input.restaurantId, input.tableId);
  socketManager.notifyCart(input.restaurantId, input.tableId, { ...snapshot, opId: input.opId ?? null });
  return snapshot;
}

async function writeCartLine(
  input: CartOp & { restaurantId: string; tableId: string },
  stockCount: number | null,
) {
  const delta = input.delta ?? 0;
  await prisma.$transaction(async (tx) => {
    const cart = await tx.tableCart.upsert({
      where: { restaurantId_tableId: { restaurantId: input.restaurantId, tableId: input.tableId } },
      create: { restaurantId: input.restaurantId, tableId: input.tableId },
      update: {},
    });
    await tx.$queryRaw`SELECT id FROM table_carts WHERE id = ${cart.id} FOR UPDATE`;

    const existing = await tx.tableCartLine.findUnique({
      where: { cartId_menuItemId: { cartId: cart.id, menuItemId: input.menuItemId } },
    });

    if (input.op === "note") {
      if (!existing) return;
      await tx.tableCartLine.update({
        where: { id: existing.id },
        data: { notes: cleanNotes(input.notes) },
      });
      return;
    }

    if (delta > 0 && stockCount != null && (existing?.quantity ?? 0) + delta > stockCount) {
      throw new Error("ITEM_UNAVAILABLE");
    }

    if (!existing) {
      if (delta > 0) {
        await tx.tableCartLine.create({
          data: {
            cartId: cart.id,
            menuItemId: input.menuItemId,
            quantity: delta,
            notes: cleanNotes(input.notes),
          },
        });
      }
      return;
    }

    const next = existing.quantity + delta;
    if (next <= 0) {
      await tx.tableCartLine.delete({ where: { id: existing.id } });
      return;
    }

    await tx.tableCartLine.update({
      where: { id: existing.id },
      data: {
        quantity: next,
        ...(input.notes !== undefined ? { notes: cleanNotes(input.notes) } : {}),
      },
    });
  });
}

function isUniqueConflict(error: unknown) {
  return typeof error === "object" && error !== null && "code" in error && error.code === "P2002";
}

function present(restaurantId: string, lines: CartLineRow[]) {
  return {
    lines: lines
      .filter((line) => line.menuItem.restaurantId === restaurantId)
      .map((line) => ({
        menuItemId: line.menuItem.id,
        name: line.menuItem.name,
        price: line.menuItem.price.toString(),
        quantity: line.quantity,
        notes: line.notes,
        soldOut: line.menuItem.soldOut || line.menuItem.category.soldOut || line.menuItem.stockCount === 0,
        availability: availabilityOf(line.menuItem, line.menuItem.category.soldOut),
      })),
  };
}

function cleanNotes(notes: string | undefined) {
  const value = notes?.trim();
  return value ? value : null;
}
