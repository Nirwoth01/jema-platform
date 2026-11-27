import { IsBoolean, IsIn } from 'class-validator';

export const inAppNotificationTypes = ['new_message', 'seller_review', 'listing_review', 'report_update'] as const;
export type InAppNotificationType = typeof inAppNotificationTypes[number];

export class UpdateNotificationPreferenceDto {
  @IsIn(inAppNotificationTypes)
  notificationType!: InAppNotificationType;

  @IsBoolean()
  isEnabled!: boolean;
}
