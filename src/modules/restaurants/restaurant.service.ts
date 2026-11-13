import bcrypt from 'bcryptjs';
import { randomBytes } from 'node:crypto';
import { restaurantClosed } from '../../lib/availability.js';
import { removeStoredImage } from '../../lib/images.js';
import { assertSubscriptionOpen } from '../../lib/subscription.js';
import { platformSettings } from '../../lib/platform-settings.js';
import { assertMailConfigured, sendInviteEmail, sendRestaurantLinkedEmail } from '../../lib/mail.js';
import { newResetCode, resetCodeExpiry, resetCodeHash } from '../../lib/reset-code.js';
import { AuthRepository } from '../auth/auth.repository.js';
import { stripeClient } from '../billing/stripe.js';
import { RestaurantsRepository } from './restaurant.repository.js';
import { CreateRestaurantInput, CreateTablesCommand, TenantIdentityInput, TenantAdminInput, UpdateRestaurantInput } from './restaurant.schema.js';

export class RestaurantsService {
  constructor(private restaurantsRepository: RestaurantsRepository) {}
  async createRestaurant(data: CreateRestaurantInput) {
    const existingRestaurant = await this.restaurantsRepository.findBySlug(data.slug);

    if (existingRestaurant) {
      throw new Error('SLUG_ALREADY_EXISTS');
    }

    const settings = await platformSettings();
    return this.restaurantsRepository.create(data, settings.defaultTimezone);
  }

  async createRestaurantForAdmin(userId: string, data: CreateRestaurantInput) {
    const user = await this.restaurantsRepository.findUserById(userId);

    if (!user) {
      throw new Error('USER_NOT_FOUND');
    }

    if (user.restaurantId) {
      throw new Error('ALREADY_HAS_RESTAURANT');
    }

    const existingRestaurant = await this.restaurantsRepository.findBySlug(data.slug);

    if (existingRestaurant) {
      throw new Error('SLUG_ALREADY_EXISTS');
    }

    const settings = await platformSettings();
    return this.restaurantsRepository.createAndAttachAdmin(userId, data, settings.defaultTimezone);
  }

  async attachAdmin(restaurantId: string, input: TenantAdminInput) {
    assertMailConfigured();
    const restaurant = await this.restaurantsRepository.findById(restaurantId);
    if (!restaurant) {
      throw new Error('RESTAURANT_NOT_FOUND');
    }

    const accounts = new AuthRepository();
    const existing = await accounts.findByEmail(input.email);
    if (existing) {
      if (existing.role !== 'ADMIN' || existing.restaurantId) {
        throw new Error('ACCOUNT_UNAVAILABLE');
      }
      await accounts.setRestaurant(existing.id, restaurantId);
      try {
        await sendRestaurantLinkedEmail({
          to: existing.email,
          name: existing.name,
          restaurant: restaurant.name,
        });
      } catch (error) {
        await accounts.setRestaurant(existing.id, null);
        throw error;
      }
      return { id: existing.id, name: existing.name, email: existing.email };
    }

    const passwordHash = await bcrypt.hash(randomBytes(24).toString('base64url'), 10);
    const user = await accounts.createUser({
      restaurantId,
      name: input.name.trim(),
      email: input.email.trim(),
      passwordHash,
      role: 'ADMIN',
    });
    const code = newResetCode();
    await accounts.replaceResetToken(user.id, resetCodeHash(user.id, code), resetCodeExpiry());
    try {
      await sendInviteEmail({
        to: user.email,
        name: user.name,
        restaurant: restaurant.name,
        role: 'gestor',
        code,
      });
    } catch (error) {
      await accounts.deleteUser(user.id);
      throw error;
    }
    return user;
  }

  async createTables(data: CreateTablesCommand) {
    const restaurant = await this.restaurantsRepository.findById(data.restaurantId);
    if (!restaurant) {
      throw new Error('RESTAURANT_NOT_FOUND');
    }
    if (restaurant.maxTables != null) {
      const active = await this.restaurantsRepository.countActiveTables(data.restaurantId);
      if (active + data.count > restaurant.maxTables) {
        throw new Error('TABLE_LIMIT');
      }
    }

    const lastTable = await this.restaurantsRepository.findLastTableByRestaurantId(data.restaurantId);
    const startNumber = lastTable ? lastTable.number + 1 : 1;

    const tablesToCreate = Array.from({ length: data.count }, (_, index) => ({
      restaurantId: data.restaurantId,
      number: startNumber + index,
    }));

    await this.restaurantsRepository.createManyTables(tablesToCreate);

    return this.restaurantsRepository.findTablesByRestaurantId(data.restaurantId);
  }

  async getRestaurant(restaurantId: string) {
    const restaurant = await this.restaurantsRepository.findById(restaurantId);

    if (!restaurant) {
      throw new Error('RESTAURANT_NOT_FOUND');
    }

    return restaurant;
  }

  async updateRestaurant(restaurantId: string, data: UpdateRestaurantInput) {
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

    const updated = await this.restaurantsRepository.update(restaurantId, data);
    if (data.logoUrl !== undefined && data.logoUrl !== restaurant.logoUrl) {
      await removeStoredImage(restaurant.logoUrl);
    }
    return updated;
  }

  async setSuspended(restaurantId: string, suspended: boolean) {
    const restaurant = await this.restaurantsRepository.findById(restaurantId);

    if (!restaurant) {
      throw new Error('RESTAURANT_NOT_FOUND');
    }

    return this.restaurantsRepository.setSuspended(restaurantId, suspended);
  }

  async setArchived(restaurantId: string, archived: boolean) {
    const restaurant = await this.restaurantsRepository.findById(restaurantId);

    if (!restaurant) {
      throw new Error('RESTAURANT_NOT_FOUND');
    }

    return this.restaurantsRepository.setArchived(restaurantId, archived);
  }

  async deleteTenant(restaurantId: string) {
    const restaurant = await this.restaurantsRepository.findById(restaurantId);

    if (!restaurant) {
      throw new Error('RESTAURANT_NOT_FOUND');
    }

    if (restaurant.stripeSubscriptionId) {
      try {
        const stripe = stripeClient();
        await stripe.subscriptions.cancel(restaurant.stripeSubscriptionId);
      } catch {
        // Sem chave Stripe, ou a subscrição já não existe. O tenant é apagado na mesma.
      }
    }

    await this.restaurantsRepository.deleteTenant(restaurantId);
  }

  async updateTenant(restaurantId: string, data: TenantIdentityInput) {
    return this.updateRestaurant(restaurantId, data);
  }

  async listTables(restaurantId: string) {
    return this.restaurantsRepository.findTablesByRestaurantId(restaurantId);
  }

  async setTableActive(restaurantId: string, tableId: string, active: boolean) {
    const table = await this.restaurantsRepository.findTableInRestaurant(tableId, restaurantId);

    if (!table) {
      throw new Error('TABLE_NOT_FOUND');
    }

    if (active && !table.active) {
      const restaurant = await this.restaurantsRepository.findById(restaurantId);
      if (restaurant?.maxTables != null) {
        const activeCount = await this.restaurantsRepository.countActiveTables(restaurantId);
        if (activeCount >= restaurant.maxTables) {
          throw new Error('TABLE_LIMIT');
        }
      }
    }

    return this.restaurantsRepository.setTableActive(tableId, active);
  }

  async getTableByQrToken(qrToken: string) {
    const table = await this.restaurantsRepository.findTableByQrToken(qrToken);

    if (!table || restaurantClosed(table.restaurant)) {
      throw new Error('TABLE_NOT_FOUND');
    }

    await assertSubscriptionOpen(table.restaurant);

    const {
      suspended: _suspended,
      archivedAt: _archivedAt,
      subscriptionStatus: _subscriptionStatus,
      pastDueAt: _pastDueAt,
      ...restaurant
    } = table.restaurant;
    return { ...table, restaurant };
  }
}