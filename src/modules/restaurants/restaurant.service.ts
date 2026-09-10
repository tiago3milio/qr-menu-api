import { RestaurantsRepository } from './restaurant.repository.js';
import { CreateRestaurantInput, CreateTablesInput } from './restaurant.schema.js';

export class RestaurantsService {
  constructor(private restaurantsRepository: RestaurantsRepository) {}
  async createRestaurant(data: CreateRestaurantInput) {
    const existingRestaurant = await this.restaurantsRepository.findBySlug(data.slug);

    if (existingRestaurant) {
      throw new Error('SLUG_ALREADY_EXISTS');
    }

    return this.restaurantsRepository.create(data);
  }

  async createTables(data: CreateTablesInput) {
    const lastTable = await this.restaurantsRepository.findLastTableByRestaurantId(data.restaurantId);
    const startNumber = lastTable ? lastTable.number + 1 : 1;

    const tablesToCreate = Array.from({ length: data.count }, (_, index) => ({
      restaurantId: data.restaurantId,
      number: startNumber + index,
    }));

    await this.restaurantsRepository.createManyTables(tablesToCreate);

    return this.restaurantsRepository.findTablesByRestaurantId(data.restaurantId);
  }

  async getTableByQrToken(qrToken: string) {
    const table = await this.restaurantsRepository.findTableByQrToken(qrToken);

    if (!table) {
      throw new Error('TABLE_NOT_FOUND');
    }

    return table;
  }
}