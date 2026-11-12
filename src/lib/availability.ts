export function restaurantClosed(restaurant: { suspended: boolean; archivedAt?: Date | null }) {
  return restaurant.suspended || restaurant.archivedAt != null;
}
