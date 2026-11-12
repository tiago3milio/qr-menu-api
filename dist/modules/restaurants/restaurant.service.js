export class RestaurantsService {
    restaurantsRepository;
    constructor(restaurantsRepository) {
        this.restaurantsRepository = restaurantsRepository;
    }
    async createRestaurant(data) {
        const existingRestaurant = await this.restaurantsRepository.findBySlug(data.slug);
        if (existingRestaurant) {
            throw new Error('SLUG_ALREADY_EXISTS');
        }
        return this.restaurantsRepository.create(data);
    }
    async createRestaurantForOwner(userId, data) {
        const user = await this.restaurantsRepository.findUserById(userId);
        if (!user) {
            throw new Error('USER_NOT_FOUND');
        }
        if (user.restaurantId) {
            throw new Error('OWNER_ALREADY_HAS_RESTAURANT');
        }
        const existingRestaurant = await this.restaurantsRepository.findBySlug(data.slug);
        if (existingRestaurant) {
            throw new Error('SLUG_ALREADY_EXISTS');
        }
        return this.restaurantsRepository.createAndAttachOwner(userId, data);
    }
    async createTables(data) {
        const lastTable = await this.restaurantsRepository.findLastTableByRestaurantId(data.restaurantId);
        const startNumber = lastTable ? lastTable.number + 1 : 1;
        const tablesToCreate = Array.from({ length: data.count }, (_, index) => ({
            restaurantId: data.restaurantId,
            number: startNumber + index,
        }));
        await this.restaurantsRepository.createManyTables(tablesToCreate);
        return this.restaurantsRepository.findTablesByRestaurantId(data.restaurantId);
    }
    async getRestaurant(restaurantId) {
        const restaurant = await this.restaurantsRepository.findById(restaurantId);
        if (!restaurant) {
            throw new Error('RESTAURANT_NOT_FOUND');
        }
        return restaurant;
    }
    async updateRestaurant(restaurantId, data) {
        const restaurant = await this.restaurantsRepository.findById(restaurantId);
        if (!restaurant) {
            throw new Error('RESTAURANT_NOT_FOUND');
        }
        if (data.slug && data.slug !== restaurant.slug) {
            const existingRestaurant = await this.restaurantsRepository.findBySlug(data.slug);
            if (existingRestaurant) {
                throw new Error('SLUG_ALREADY_EXISTS');
            }
        }
        return this.restaurantsRepository.update(restaurantId, data);
    }
    async setSuspended(restaurantId, suspended) {
        const restaurant = await this.restaurantsRepository.findById(restaurantId);
        if (!restaurant) {
            throw new Error('RESTAURANT_NOT_FOUND');
        }
        return this.restaurantsRepository.setSuspended(restaurantId, suspended);
    }
    async listTables(restaurantId) {
        return this.restaurantsRepository.findTablesByRestaurantId(restaurantId);
    }
    async setTableActive(restaurantId, tableId, active) {
        const table = await this.restaurantsRepository.findTableInRestaurant(tableId, restaurantId);
        if (!table) {
            throw new Error('TABLE_NOT_FOUND');
        }
        return this.restaurantsRepository.setTableActive(tableId, active);
    }
    async getTableByQrToken(qrToken) {
        const table = await this.restaurantsRepository.findTableByQrToken(qrToken);
        if (!table || table.restaurant.suspended) {
            throw new Error('TABLE_NOT_FOUND');
        }
        const { suspended: _suspended, ...restaurant } = table.restaurant;
        return { ...table, restaurant };
    }
}
