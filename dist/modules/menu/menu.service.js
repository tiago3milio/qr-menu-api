export class MenuService {
    menuRepository;
    constructor(menuRepository) {
        this.menuRepository = menuRepository;
    }
    async createCategory(data) {
        const existingCategory = await this.menuRepository.findCategoryByNameAndRestaurant(data.restaurantId, data.name);
        if (existingCategory) {
            throw new Error("CATEGORY_NAME_ALREADY_EXISTS");
        }
        return this.menuRepository.createCategory(data);
    }
    async createMenuItem(data) {
        // Regra de negócio: Verificar se a categoria pertence ao restaurante
        const category = await this.menuRepository.findCategoryById(data.categoryId);
        if (!category) {
            throw new Error("CATEGORY_NOT_FOUND");
        }
        if (category.restaurantId !== data.restaurantId) {
            throw new Error("CATEGORY_RESTAURANT_MISMATCH");
        }
        const existingItem = await this.menuRepository.findMenuItemByName(data.restaurantId, data.categoryId, data.name);
        if (existingItem) {
            throw new Error("MENU_ITEM_ALREADY_EXISTS");
        }
        return this.menuRepository.createMenuItem(data);
    }
    async updateCategory(restaurantId, categoryId, data) {
        const category = await this.menuRepository.findCategoryById(categoryId);
        if (!category || category.restaurantId !== restaurantId) {
            throw new Error("CATEGORY_NOT_FOUND");
        }
        if (data.name) {
            const conflict = await this.menuRepository.findCategoryNameConflict(restaurantId, data.name, categoryId);
            if (conflict) {
                throw new Error("CATEGORY_NAME_ALREADY_EXISTS");
            }
        }
        return this.menuRepository.updateCategory(categoryId, data);
    }
    async updateMenuItem(restaurantId, itemId, data) {
        const item = await this.menuRepository.findMenuItemInRestaurant(itemId, restaurantId);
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
            const conflict = await this.menuRepository.findMenuItemNameConflict(restaurantId, categoryId, data.name ?? item.name, itemId);
            if (conflict) {
                throw new Error("MENU_ITEM_ALREADY_EXISTS");
            }
        }
        return this.menuRepository.updateMenuItem(itemId, data);
    }
    async setCategorySoldOut(restaurantId, categoryId, soldOut) {
        const category = await this.menuRepository.findCategoryById(categoryId);
        if (!category || category.restaurantId !== restaurantId) {
            throw new Error("CATEGORY_NOT_FOUND");
        }
        return this.menuRepository.setCategorySoldOut(categoryId, soldOut);
    }
    async setMenuItemSoldOut(restaurantId, itemId, soldOut) {
        const item = await this.menuRepository.findMenuItemInRestaurant(itemId, restaurantId);
        if (!item) {
            throw new Error("MENU_ITEM_NOT_FOUND");
        }
        return this.menuRepository.setMenuItemSoldOut(itemId, soldOut);
    }
    async getMenuBySlug(slug) {
        const restaurant = await this.menuRepository.findRestaurantBySlug(slug);
        if (!restaurant || restaurant.suspended) {
            throw new Error("RESTAURANT_UNAVAILABLE");
        }
        const { suspended: _suspended, ...profile } = restaurant;
        const categories = await this.menuRepository.getFullMenuByRestaurantId(restaurant.id);
        return { restaurant: profile, categories };
    }
    async getMenuByRestaurantId(restaurantId) {
        const restaurant = await this.menuRepository.findRestaurantById(restaurantId);
        if (!restaurant || restaurant.suspended) {
            throw new Error("RESTAURANT_UNAVAILABLE");
        }
        return this.menuRepository.getFullMenuByRestaurantId(restaurantId);
    }
}
