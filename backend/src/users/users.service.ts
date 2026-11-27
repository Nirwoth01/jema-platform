import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { PoolClient } from 'pg';
import { DatabaseService } from '../database/database.service.js';
import type { AuthenticatedUser } from '../common/security/authenticated-user.js';
import type { UpdateProfileDto } from './dto/update-profile.dto.js';
import type { AddressDto } from './dto/address.dto.js';

type AddressRow = {
  id: string;
  label: string;
  recipientName: string;
  phoneE164: string;
  locationId: string | null;
  locationName: string | null;
  addressLine: string;
  additionalDetails: string | null;
  isDefault: boolean;
  createdAt: Date;
  updatedAt: Date;
};

const addressSelect = `
  SELECT address.id, address.label, address.recipient_name AS "recipientName",
         address.phone_e164 AS "phoneE164", address.location_id AS "locationId",
         location.name AS "locationName", address.address_line AS "addressLine",
         address.additional_details AS "additionalDetails", address.is_default AS "isDefault",
         address.created_at AS "createdAt", address.updated_at AS "updatedAt"
  FROM user_addresses address
  LEFT JOIN locations location ON location.id = address.location_id
`;

@Injectable()
export class UsersService {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService) {}

  async listAddresses(userId: string) {
    const result = await this.database.query<AddressRow>(
      `${addressSelect} WHERE address.user_id = $1 ORDER BY address.is_default DESC, address.created_at ASC, address.id`,
      [userId],
    );
    return result.rows.map((address) => this.mapAddress(address));
  }

  async createAddress(userId: string, dto: AddressDto) {
    const fields = this.addressFields(dto);
    if (!fields.label || !fields.recipientName || !fields.phoneE164 || !fields.addressLine) {
      throw new BadRequestException('Indiquez un libellé, le destinataire, un numéro de téléphone et l’adresse.');
    }
    return this.database.transaction(async (client) => {
      await this.lockUser(client, userId);
      if (fields.locationId) await this.assertActiveLocation(client, fields.locationId);
      const existing = await client.query<{ hasDefault: boolean; addressCount: number }>(
        `SELECT EXISTS (SELECT 1 FROM user_addresses WHERE user_id = $1 AND is_default) AS "hasDefault",
                count(*)::int AS "addressCount" FROM user_addresses WHERE user_id = $1`,
        [userId],
      );
      if ((existing.rows[0]?.addressCount ?? 0) >= 20) {
        throw new BadRequestException('Un compte peut enregistrer jusqu’à 20 adresses.');
      }
      const isDefault = !existing.rows[0]?.hasDefault || dto.isDefault === true;
      if (isDefault) await client.query('UPDATE user_addresses SET is_default = false WHERE user_id = $1 AND is_default', [userId]);
      const inserted = await client.query<{ id: string }>(
        `INSERT INTO user_addresses (
           user_id, label, recipient_name, phone_e164, location_id,
           address_line, additional_details, is_default
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
        [userId, fields.label, fields.recipientName, fields.phoneE164, fields.locationId,
          fields.addressLine, fields.additionalDetails, isDefault],
      );
      const id = inserted.rows[0]?.id;
      if (!id) throw new Error('L’adresse n’a pas été créée.');
      return this.loadAddress(client, userId, id);
    });
  }

  async updateAddress(userId: string, addressId: string, dto: AddressDto) {
    if (!Object.keys(dto).length) throw new BadRequestException('Fournissez au moins un champ à modifier.');
    return this.database.transaction(async (client) => {
      await this.lockUser(client, userId);
      const existingResult = await client.query<AddressRow>(
        `${addressSelect} WHERE address.user_id = $1 AND address.id = $2 LIMIT 1 FOR UPDATE OF address`,
        [userId, addressId],
      );
      const current = existingResult.rows[0];
      if (!current) throw new NotFoundException('Adresse introuvable.');
      const fields = {
        label: dto.label ?? current.label,
        recipientName: dto.recipientName ?? current.recipientName,
        phoneE164: dto.phoneE164 ?? current.phoneE164,
        locationId: dto.locationId === undefined ? current.locationId : dto.locationId,
        addressLine: dto.addressLine ?? current.addressLine,
        additionalDetails: dto.additionalDetails === undefined ? current.additionalDetails : dto.additionalDetails || null,
        isDefault: dto.isDefault ?? current.isDefault,
      };
      if (!fields.label || !fields.recipientName || !fields.phoneE164 || !fields.addressLine) {
        throw new BadRequestException('L’adresse doit contenir un libellé, un destinataire, un téléphone et une adresse.');
      }
      if (fields.locationId) await this.assertActiveLocation(client, fields.locationId);
      let promotedAddressId: string | null = null;
      if (current.isDefault && dto.isDefault === false) {
        const nextDefault = await client.query<{ id: string }>(
          `SELECT id FROM user_addresses
           WHERE user_id = $1 AND id <> $2 ORDER BY created_at ASC, id LIMIT 1 FOR UPDATE`,
          [userId, addressId],
        );
        promotedAddressId = nextDefault.rows[0]?.id ?? null;
        if (!promotedAddressId) fields.isDefault = true;
      }
      if (fields.isDefault) {
        await client.query('UPDATE user_addresses SET is_default = false WHERE user_id = $1 AND is_default AND id <> $2', [userId, addressId]);
      }
      await client.query(
        `UPDATE user_addresses
         SET label = $3, recipient_name = $4, phone_e164 = $5, location_id = $6,
             address_line = $7, additional_details = $8, is_default = $9, updated_at = now()
         WHERE user_id = $1 AND id = $2`,
        [userId, addressId, fields.label, fields.recipientName, fields.phoneE164, fields.locationId,
          fields.addressLine, fields.additionalDetails, fields.isDefault],
      );
      if (promotedAddressId) {
        await client.query('UPDATE user_addresses SET is_default = true WHERE user_id = $1 AND id = $2', [userId, promotedAddressId]);
      }
      return this.loadAddress(client, userId, addressId);
    });
  }

  async deleteAddress(userId: string, addressId: string) {
    return this.database.transaction(async (client) => {
      await this.lockUser(client, userId);
      const found = await client.query<{ isDefault: boolean }>(
        'SELECT is_default AS "isDefault" FROM user_addresses WHERE id = $1 AND user_id = $2 FOR UPDATE',
        [addressId, userId],
      );
      const address = found.rows[0];
      if (!address) throw new NotFoundException('Adresse introuvable.');
      await client.query('DELETE FROM user_addresses WHERE id = $1 AND user_id = $2', [addressId, userId]);
      if (address.isDefault) {
        const next = await client.query<{ id: string }>(
          'SELECT id FROM user_addresses WHERE user_id = $1 ORDER BY created_at ASC, id LIMIT 1 FOR UPDATE',
          [userId],
        );
        if (next.rows[0]) {
          await client.query('UPDATE user_addresses SET is_default = true WHERE user_id = $1 AND id = $2', [userId, next.rows[0].id]);
        }
      }
      return { id: addressId, deleted: true };
    });
  }

  private addressFields(dto: AddressDto) {
    return {
      label: dto.label,
      recipientName: dto.recipientName,
      phoneE164: dto.phoneE164,
      locationId: dto.locationId ?? null,
      addressLine: dto.addressLine,
      additionalDetails: dto.additionalDetails || null,
    };
  }

  private async lockUser(client: PoolClient, userId: string) {
    const result = await client.query<{ id: string }>(
      `SELECT id FROM users WHERE id = $1 AND deleted_at IS NULL AND account_status = 'active' FOR UPDATE`,
      [userId],
    );
    if (!result.rows[0]) throw new NotFoundException('Compte introuvable.');
  }

  private async assertActiveLocation(client: PoolClient, locationId: string) {
    const result = await client.query<{ id: string }>(
      'SELECT id FROM locations WHERE id = $1 AND is_active LIMIT 1 FOR SHARE', [locationId],
    );
    if (!result.rows[0]) throw new BadRequestException('Cette zone de livraison n’est pas disponible.');
  }

  private async loadAddress(client: PoolClient, userId: string, addressId: string) {
    const result = await client.query<AddressRow>(
      `${addressSelect} WHERE address.user_id = $1 AND address.id = $2 LIMIT 1`, [userId, addressId],
    );
    const address = result.rows[0];
    if (!address) throw new NotFoundException('Adresse introuvable.');
    return this.mapAddress(address);
  }

  private mapAddress(address: AddressRow) {
    return { ...address, createdAt: address.createdAt.toISOString(), updatedAt: address.updatedAt.toISOString() };
  }

  async updateProfile(userId: string, dto: UpdateProfileDto): Promise<AuthenticatedUser> {
    const values: unknown[] = [userId];
    const assignments: string[] = [];

    if (dto.firstName !== undefined) {
      values.push(dto.firstName);
      assignments.push(`first_name = $${values.length}`);
    }
    if (dto.lastName !== undefined) {
      values.push(dto.lastName || null);
      assignments.push(`last_name = $${values.length}`);
    }
    if (dto.preferredLanguageCode !== undefined) {
      values.push(dto.preferredLanguageCode);
      assignments.push(`preferred_language_code = $${values.length}`);
    }
    if (assignments.length === 0) throw new BadRequestException('Fournissez au moins un champ à modifier.');

    const result = await this.database.query<{ id: string }>(
      `UPDATE users SET ${assignments.join(', ')}, updated_at = now()
       WHERE id = $1 AND deleted_at IS NULL AND account_status = 'active'
       RETURNING id`,
      values,
    );
    const updatedUser = result.rows[0];
    if (!updatedUser) throw new NotFoundException('Compte introuvable.');

    const userResult = await this.database.query<AuthenticatedUser>(
      `SELECT
         u.id,
         u.first_name AS "firstName",
         u.last_name AS "lastName",
         u.email,
         u.phone_e164 AS "phoneE164",
         u.preferred_language_code AS "preferredLanguageCode",
         u.account_status AS "accountStatus",
         u.email_verified_at AS "emailVerifiedAt",
         u.phone_verified_at AS "phoneVerifiedAt",
         u.created_at AS "createdAt",
         COALESCE(
           (SELECT array_agg(r.code ORDER BY r.code)
            FROM user_roles ur JOIN roles r ON r.id = ur.role_id
            WHERE ur.user_id = u.id),
           ARRAY[]::text[]
         ) AS roles
       FROM users u
       WHERE u.id = $1 AND u.deleted_at IS NULL AND u.account_status = 'active'
       LIMIT 1`,
      [userId],
    );
    const user = userResult.rows[0];
    if (!user) throw new NotFoundException('Compte introuvable.');
    return user;
  }
}
