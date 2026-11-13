import { removeStoredImage } from "../../lib/images.js";
import { MenuRepository } from "./menu.repository.js";
import { restaurantClosed } from "../../lib/availability.js";
import { subscriptionOpen } from "../../lib/subscription.js";
import { availabilityOf, categoryIsOpen } from "../../lib/schedule.js";
import { socketManager } from "../../lib/websocket.js";
import {
  CreateCategoryCommand,
  CreateMenuItemCommand,
  UpdateCategoryInput,
  UpdateMenuItemInput,
} from "./menu.schema.js";

export class MenuService {
  constructor(private menuRepository: MenuRepository) {}

  async createCategory(data: CreateCategoryCommand) {
    const existingCategory =
      await this.menuRepository.findCategoryByNameAndRestaurant(
        data.restaurantId,
        data.name,
      );

    if (existingCategory) {
      throw new Error("CATEGORY_NAME_ALREADY_EXISTS");
    }

    const category = await this.menuRepository.createCategory(data);
    socketManager.notifyMenuUpdated(data.restaurantId);
    return category;
  }

  async createMenuItem(data: CreateMenuItemCommand) {
    // Regra de negócio: Verificar se a categoria pertence ao restaurante
    const category = await this.menuRepository.findCategoryById(
      data.categoryId,
    );

    if (!category) {
      throw new Error("CATEGORY_NOT_FOUND");
    }

    if (category.restaurantId !== data.restaurantId) {
      throw new Error("CATEGORY_RESTAURANT_MISMATCH");
    }

    const existingItem = await this.menuRepository.findMenuItemByName(
      data.restaurantId,
      data.categoryId,
      data.name,
    );

    if (existingItem) {
      throw new Error("MENU_ITEM_ALREADY_EXISTS");
    }

    const suggestions = dedupeSuggestions(data.suggestions);
    await this.assertSuggestions(data.restaurantId, null, suggestions);

    const item = await this.menuRepository.createMenuItem({ ...data, suggestions });
    socketManager.notifyMenuUpdated(data.restaurantId);
    return item;
  }

  async updateCategory(
    restaurantId: string,
    categoryId: string,
    data: UpdateCategoryInput,
  ) {
    const category = await this.menuRepository.findCategoryById(categoryId);

    if (!category || category.restaurantId !== restaurantId) {
      throw new Error("CATEGORY_NOT_FOUND");
    }

    if (data.name) {
      const conflict = await this.menuRepository.findCategoryNameConflict(
        restaurantId,
        data.name,
        categoryId,
      );

      if (conflict) {
        throw new Error("CATEGORY_NAME_ALREADY_EXISTS");
      }
    }

    const updated = await this.menuRepository.updateCategory(categoryId, data);
    socketManager.notifyMenuUpdated(restaurantId);
    return updated;
  }

  async updateMenuItem(
    restaurantId: string,
    itemId: string,
    data: UpdateMenuItemInput,
  ) {
    const item = await this.menuRepository.findMenuItemInRestaurant(
      itemId,
      restaurantId,
    );

    if (!item) {
      throw new Error("MENU_ITEM_NOT_FOUND");
    }

    const categoryId = data.categoryId ?? item.categoryId;

    if (data.categoryId) {
      const category = await this.menuRepository.findCategoryById(data.categoryId);

      if (!category || category.restaurantId !== restaurantId) {
        throw new Error("CATEGORY_NOT_FOUND");
      }
    }

    if (data.name || data.categoryId) {
      const conflict = await this.menuRepository.findMenuItemNameConflict(
        restaurantId,
        categoryId,
        data.name ?? item.name,
        itemId,
      );

      if (conflict) {
        throw new Error("MENU_ITEM_ALREADY_EXISTS");
      }
    }

    const suggestions = data.suggestions ? dedupeSuggestions(data.suggestions) : undefined;
    await this.assertSuggestions(restaurantId, itemId, suggestions);

    const updated = await this.menuRepository.updateMenuItem(itemId, restaurantId, {
      ...data,
      suggestions,
    });
    if (data.imageUrl !== undefined && data.imageUrl !== item.imageUrl) {
      await removeStoredImage(item.imageUrl);
    }
    socketManager.notifyMenuUpdated(restaurantId);
    return updated;
  }

  async setCategorySoldOut(
    restaurantId: string,
    categoryId: string,
    soldOut: boolean,
  ) {
    const category = await this.menuRepository.findCategoryById(categoryId);

    if (!category || category.restaurantId !== restaurantId) {
      throw new Error("CATEGORY_NOT_FOUND");
    }

    const updated = await this.menuRepository.setCategorySoldOut(categoryId, soldOut);
    socketManager.notifyMenuUpdated(restaurantId);
    return updated;
  }

  async setMenuItemSoldOut(
    restaurantId: string,
    itemId: string,
    soldOut: boolean,
  ) {
    const item = await this.menuRepository.findMenuItemInRestaurant(
      itemId,
      restaurantId,
    );

    if (!item) {
      throw new Error("MENU_ITEM_NOT_FOUND");
    }

    const updated = await this.menuRepository.setMenuItemSoldOut(itemId, soldOut);
    socketManager.notifyMenuUpdated(restaurantId);
    return updated;
  }

  async getMenuBySlug(slug: string) {
    const restaurant = await this.menuRepository.findRestaurantBySlug(slug);

    if (!restaurant || restaurantClosed(restaurant)) {
      throw new Error("RESTAURANT_UNAVAILABLE");
    }

    const ordering = await subscriptionOpen(restaurant);

    const {
      suspended: _suspended,
      archivedAt: _archivedAt,
      subscriptionStatus: _subscriptionStatus,
      pastDueAt: _pastDueAt,
      ...profile
    } = restaurant;
    const categories = await this.menuRepository.getFullMenuByRestaurantId(restaurant.id);

    return {
      restaurant: profile,
      ordering,
      categories: presentPublicCategories(
        categories,
        restaurant.id,
        restaurant.timezone,
        restaurant.smartCategoriesEnabled,
        restaurant.smartCategoriesEnabled,
      ),
    };
  }

  async getEditableMenu(restaurantId: string) {
    return { categories: await this.menuRepository.getEditableMenu(restaurantId) };
  }

  async getMenuByRestaurantId(restaurantId: string) {
    const restaurant = await this.menuRepository.findRestaurantById(restaurantId);

    if (!restaurant || restaurantClosed(restaurant)) {
      throw new Error("RESTAURANT_UNAVAILABLE");
    }

    await subscriptionOpen(restaurant);

    const categories = await this.menuRepository.getFullMenuByRestaurantId(restaurantId);
    return presentPublicCategories(categories, restaurantId, restaurant.timezone, false);
  }

  private async assertSuggestions(
    restaurantId: string,
    itemId: string | null,
    suggestions: CreateMenuItemCommand["suggestions"],
  ) {
    if (!suggestions?.length) return;
    if (itemId && suggestions.some((entry) => entry.suggestedItemId === itemId)) {
      throw new Error("SUGGESTION_INVALID");
    }
    const ids = [...new Set(suggestions.map((entry) => entry.suggestedItemId))];
    const found = await this.menuRepository.findMenuItemsByIds(restaurantId, ids);
    if (found.length !== ids.length) throw new Error("SUGGESTION_INVALID");
  }
}

function dedupeSuggestions(suggestions: CreateMenuItemCommand["suggestions"]) {
  if (!suggestions) return suggestions;
  const seen = new Set<string>();
  return suggestions.filter((entry) => {
    const key = `${entry.kind}:${entry.suggestedItemId}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

type PublicCategory = Awaited<ReturnType<MenuRepository["getFullMenuByRestaurantId"]>>[number];

function presentPublicCategories(
  categories: PublicCategory[],
  restaurantId: string,
  timeZone: string,
  filterByTime: boolean,
  includeSuggestions = true,
) {
  const now = new Date();
  return categories
    .filter((category) => !filterByTime || categoryIsOpen(category.availableFrom, category.availableUntil, now, timeZone))
    .map((category) => ({
      id: category.id,
      name: category.name,
      soldOut: category.soldOut,
      availableFrom: category.availableFrom,
      availableUntil: category.availableUntil,
      items: category.items.map((item) => ({
        id: item.id,
        name: item.name,
        description: item.description,
        price: item.price,
        imageUrl: item.imageUrl,
        soldOut: item.soldOut || item.stockCount === 0,
        stockCount: item.stockCount,
        availability: availabilityOf(item, category.soldOut),
        isVegan: item.isVegan,
        isGlutenFree: item.isGlutenFree,
        suggestions: includeSuggestions
          ? item.suggestions
              .filter((entry) => entry.suggested.active && entry.suggested.restaurantId === restaurantId)
              .map((entry) => ({
                kind: entry.kind,
                itemId: entry.suggested.id,
                name: entry.suggested.name,
                price: entry.suggested.price,
                soldOut: entry.suggested.soldOut,
              }))
          : [],
      })),
    }));
}
