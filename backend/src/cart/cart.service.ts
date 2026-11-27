import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DatabaseService } from '../database/database.service.js';

type CartRow = { id: string; currencyCode: 'CDF' | 'USD' | null };
type CartItemRow = {
  id: string;
  listingId: string;
  variantId: string | null;
  slug: string;
  title: string;
  sellerName: string;
  variantLabel: string | null;
  quantity: number;
  price: string;
  currencyCode: 'CDF' | 'USD';
  availableQuantity: number | null;
  isAvailable: boolean;
  stockSufficient: boolean;
};

const cartItemSelect = `
  SELECT ci.id, l.id AS "listingId", ci.variant_id AS "variantId", l.slug,
         COALESCE(translation.title, l.slug) AS title, s.display_name AS "sellerName",
         variant.label AS "variantLabel", ci.quantity,
         COALESCE(variant.price_override, l.base_price)::text AS price,
         COALESCE(variant.currency_code, l.currency_code) AS "currencyCode",
         inventory."availableQuantity",
         COALESCE(inventory."availableQuantity" >= ci.quantity, true) AS "stockSufficient",
         (l.status = 'published' AND c.is_active AND s.profile_status = 'active'
           AND s.verification_status = 'verified' AND l.listing_type = 'product'
           AND l.sale_model IN ('marketplace', 'jema_owned')
           AND ((ci.variant_id IS NULL AND NOT EXISTS (
             SELECT 1 FROM listing_variants active_variant
             WHERE active_variant.listing_id = l.id AND active_variant.is_active
           )) OR (variant.id IS NOT NULL AND variant.is_active))
           AND NOT EXISTS (
             SELECT 1 FROM inventory_balances stock
             WHERE stock.listing_id = l.id AND stock.variant_id IS NOT DISTINCT FROM ci.variant_id
               AND stock.stock_owner_seller_profile_id = s.id
               AND stock.on_hand_quantity <= stock.reserved_quantity
           )) AS "isAvailable"
  FROM cart_items ci
  JOIN listings l ON l.id = ci.listing_id
  JOIN categories c ON c.id = l.category_id
  JOIN seller_profiles s ON s.id = l.seller_profile_id
  LEFT JOIN listing_variants variant ON variant.id = ci.variant_id AND variant.listing_id = l.id
  LEFT JOIN LATERAL (
    SELECT on_hand_quantity - reserved_quantity AS "availableQuantity"
    FROM inventory_balances stock
    WHERE stock.listing_id = l.id AND stock.variant_id IS NOT DISTINCT FROM ci.variant_id
      AND stock.stock_owner_seller_profile_id = s.id
    LIMIT 1
  ) inventory ON true
  LEFT JOIN LATERAL (
    SELECT title FROM listing_translations
    WHERE listing_id = l.id
    ORDER BY CASE language_code WHEN 'fr' THEN 0 WHEN 'en' THEN 1 ELSE 2 END
    LIMIT 1
  ) translation ON true`;

function scaledAmount(value: string): bigint {
  const [whole = '0', fraction = ''] = value.split('.');
  return BigInt(whole) * 10_000n + BigInt(fraction.padEnd(4, '0').slice(0, 4));
}

function amountString(value: bigint): string {
  const fraction = (value % 10_000n).toString().padStart(4, '0');
  return `${value / 10_000n}.${fraction}`;
}

@Injectable()
export class CartService {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService) {}

  async getCart(userId: string) {
    const result = await this.database.query<CartRow>(
      `SELECT id, currency_code AS "currencyCode" FROM carts
       WHERE buyer_user_id = $1 AND status = 'active' LIMIT 1`, [userId],
    );
    const cart = result.rows[0];
    if (!cart) return { id: null, currencyCode: null, items: [], subtotal: '0.0000', itemCount: 0 };
    return this.readCart(cart);
  }

  async addItem(userId: string, listingId: string, variantId: string | undefined, quantity: number) {
    await this.database.transaction(async (client) => {
      const listingResult = await client.query<{
        currencyCode: 'CDF' | 'USD';
        sellerUserId: string | null;
        sellerProfileId: string;
        saleModel: string;
        listingType: string;
      }>(
        `SELECT l.currency_code AS "currencyCode", s.owner_user_id AS "sellerUserId",
                s.id AS "sellerProfileId",
                l.sale_model AS "saleModel", l.listing_type AS "listingType"
         FROM listings l JOIN seller_profiles s ON s.id = l.seller_profile_id
         JOIN categories c ON c.id = l.category_id
         WHERE l.id = $1 AND l.status = 'published' AND c.is_active
           AND s.profile_status = 'active' AND s.verification_status = 'verified'
         LIMIT 1 FOR SHARE OF l, s`,
        [listingId],
      );
      const listing = listingResult.rows[0];
      if (!listing) throw new NotFoundException('Cette annonce n’est pas disponible.');
      if (listing.listingType !== 'product') throw new BadRequestException('Seuls les biens peuvent être ajoutés au panier.');
      if (!['marketplace', 'jema_owned'].includes(listing.saleModel)) {
        throw new BadRequestException('Cette annonce ne peut pas encore être commandée dans le panier.');
      }
      if (listing.sellerUserId === userId) throw new BadRequestException('Vous ne pouvez pas acheter votre propre annonce.');

      const variants = await client.query<{ id: string }>(
        'SELECT id FROM listing_variants WHERE listing_id = $1 AND is_active', [listingId],
      );
      let itemCurrency = listing.currencyCode;
      if (variantId) {
        const selected = await client.query<{ currencyCode: 'CDF' | 'USD' | null }>(
          `SELECT currency_code AS "currencyCode" FROM listing_variants
           WHERE id = $1 AND listing_id = $2 AND is_active LIMIT 1`, [variantId, listingId],
        );
        const variant = selected.rows[0];
        if (!variant) throw new BadRequestException('Cette variante n’est plus disponible.');
        itemCurrency = variant.currencyCode ?? listing.currencyCode;
      } else if (variants.rows.length) {
        throw new BadRequestException('Choisissez une variante de cette annonce avant de l’ajouter.');
      }

      const cartResult = await client.query<CartRow>(
        `INSERT INTO carts (buyer_user_id, status, currency_code)
         VALUES ($1, 'active', $2)
         ON CONFLICT (buyer_user_id) WHERE status = 'active'
         DO UPDATE SET updated_at = now()
         RETURNING id, currency_code AS "currencyCode"`,
        [userId, itemCurrency],
      );
      const cart = cartResult.rows[0];
      if (!cart) throw new Error('Le panier n’a pas pu être ouvert.');
      await client.query('SELECT id FROM carts WHERE id = $1 FOR UPDATE', [cart.id]);

      const itemCount = await client.query<{ count: number }>(
        'SELECT count(*)::int AS count FROM cart_items WHERE cart_id = $1', [cart.id],
      );
      if (itemCount.rows[0]?.count === 0) {
        await client.query('UPDATE carts SET currency_code = $2 WHERE id = $1', [cart.id, itemCurrency]);
      } else if (cart.currencyCode !== itemCurrency) {
        throw new ConflictException(`Votre panier est en ${cart.currencyCode}. Videz-le avant d’ajouter un article en ${itemCurrency}.`);
      }

      const existing = await client.query<{ id: string; quantity: number }>(
        `SELECT id, quantity FROM cart_items
         WHERE cart_id = $1 AND listing_id = $2 AND variant_id IS NOT DISTINCT FROM $3
         LIMIT 1 FOR UPDATE`, [cart.id, listingId, variantId ?? null],
      );
      const current = existing.rows[0];
      const stock = await client.query<{ availableQuantity: number }>(
        `SELECT on_hand_quantity - reserved_quantity AS "availableQuantity"
         FROM inventory_balances
         WHERE listing_id = $1 AND variant_id IS NOT DISTINCT FROM $2
           AND stock_owner_seller_profile_id = $3
         LIMIT 1 FOR SHARE`,
        [listingId, variantId ?? null, listing.sellerProfileId],
      );
      const trackedStock = stock.rows[0];
      if (trackedStock && (current?.quantity ?? 0) + quantity > trackedStock.availableQuantity) {
        throw new BadRequestException(`La quantité disponible est limitée à ${trackedStock.availableQuantity}.`);
      }
      if (current) {
        if (current.quantity + quantity > 100) throw new BadRequestException('La quantité maximale par annonce est de 100.');
        await client.query('UPDATE cart_items SET quantity = $2 WHERE id = $1', [current.id, current.quantity + quantity]);
      } else {
        if ((itemCount.rows[0]?.count ?? 0) >= 50) throw new BadRequestException('Votre panier peut contenir 50 annonces au maximum.');
        await client.query(
          'INSERT INTO cart_items (cart_id, listing_id, variant_id, quantity) VALUES ($1, $2, $3, $4)',
          [cart.id, listingId, variantId ?? null, quantity],
        );
      }
    });
    return this.getCart(userId);
  }

  async updateQuantity(userId: string, itemId: string, quantity: number) {
    await this.database.transaction(async (client) => {
      const result = await client.query<{
        cartId: string;
        listingId: string;
        variantId: string | null;
        sellerProfileId: string;
        isAvailable: boolean;
      }>(
        `SELECT cart.id AS "cartId",
                l.id AS "listingId", item.variant_id AS "variantId", seller.id AS "sellerProfileId",
                (l.status = 'published' AND c.is_active AND seller.profile_status = 'active'
                 AND seller.verification_status = 'verified' AND l.listing_type = 'product'
                 AND l.sale_model IN ('marketplace', 'jema_owned')
                 AND ((item.variant_id IS NULL AND NOT EXISTS (
                   SELECT 1 FROM listing_variants active_variant
                   WHERE active_variant.listing_id = l.id AND active_variant.is_active
                 )) OR (variant.id IS NOT NULL AND variant.is_active))
                 AND NOT EXISTS (
                   SELECT 1 FROM inventory_balances stock
                   WHERE stock.listing_id = l.id AND stock.variant_id IS NOT DISTINCT FROM item.variant_id
                     AND stock.stock_owner_seller_profile_id = seller.id
                     AND stock.on_hand_quantity <= stock.reserved_quantity
                 )) AS "isAvailable"
         FROM carts cart JOIN cart_items item ON item.cart_id = cart.id
         JOIN listings l ON l.id = item.listing_id JOIN categories c ON c.id = l.category_id
         JOIN seller_profiles seller ON seller.id = l.seller_profile_id
         LEFT JOIN listing_variants variant ON variant.id = item.variant_id AND variant.listing_id = l.id
         WHERE cart.buyer_user_id = $1 AND cart.status = 'active' AND item.id = $2
         LIMIT 1 FOR UPDATE OF cart, item`, [userId, itemId],
      );
      const item = result.rows[0];
      if (!item) throw new NotFoundException('Article introuvable dans votre panier.');
      if (!item.isAvailable) throw new BadRequestException('Cette annonce n’est plus disponible; supprimez-la du panier.');
      const stock = await client.query<{ availableQuantity: number }>(
        `SELECT on_hand_quantity - reserved_quantity AS "availableQuantity"
         FROM inventory_balances
         WHERE listing_id = $1 AND variant_id IS NOT DISTINCT FROM $2
           AND stock_owner_seller_profile_id = $3 LIMIT 1 FOR SHARE`,
        [item.listingId, item.variantId, item.sellerProfileId],
      );
      if (stock.rows[0] && quantity > stock.rows[0].availableQuantity) {
        throw new BadRequestException(`La quantité disponible est limitée à ${stock.rows[0].availableQuantity}.`);
      }
      await client.query('UPDATE cart_items SET quantity = $2 WHERE id = $1', [itemId, quantity]);
    });
    return this.getCart(userId);
  }

  async removeItem(userId: string, itemId: string) {
    const result = await this.database.query(
      `DELETE FROM cart_items item USING carts cart
       WHERE item.id = $1 AND item.cart_id = cart.id
         AND cart.buyer_user_id = $2 AND cart.status = 'active'`, [itemId, userId],
    );
    if (result.rowCount !== 1) throw new NotFoundException('Article introuvable dans votre panier.');
    return this.getCart(userId);
  }

  private async readCart(cart: CartRow) {
    const result = await this.database.query<CartItemRow>(
      `${cartItemSelect}
       WHERE ci.cart_id = $1
       ORDER BY ci.added_at, ci.id`, [cart.id],
    );
    const items = result.rows.map((item) => ({
      ...item,
      lineTotal: amountString(scaledAmount(item.price) * BigInt(item.quantity)),
      availableReason: !item.isAvailable
        ? 'Cette annonce n’est plus disponible.'
        : !item.stockSufficient ? `La quantité disponible est limitée à ${item.availableQuantity}.` : null,
    }));
    const subtotal = items.reduce(
      (total, item) => item.isAvailable && item.stockSufficient ? total + scaledAmount(item.lineTotal) : total,
      0n,
    );
    return {
      id: cart.id,
      currencyCode: cart.currencyCode,
      items,
      subtotal: amountString(subtotal),
      itemCount: items.reduce((total, item) => total + item.quantity, 0),
    };
  }
}
