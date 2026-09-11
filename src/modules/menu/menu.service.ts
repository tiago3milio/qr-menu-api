import { MenuRepository } from "./menu.repository.js";
import { CreateCategoryInput, CreateMenuItemInput } from "./menu.schema.js";

export class MenuService {
  constructor(private menuRepository: MenuRepository) {}

  async createCategory(data: CreateCategoryInput) {
    const existingCategory =
      await this.menuRepository.findCategoryByNameAndRestaurant(
        data.restaurantId,
        data.name,
      );

    if (existingCategory) {
      throw new Error("CATEGORY_NAME_ALREADY_EXISTS");
    }

    return this.menuRepository.createCategory(data);
  }

  async createMenuItem(data: CreateMenuItemInput) {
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

    return this.menuRepository.createMenuItem(data);
  }

  async getMenuByRestaurantId(restaurantId: string) {
    return this.menuRepository.getFullMenuByRestaurantId(restaurantId);
  }
}
