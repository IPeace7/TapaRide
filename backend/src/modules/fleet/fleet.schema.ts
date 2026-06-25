import { z } from 'zod';

/**
 * The kinds of operational changes a fleet operator can announce on a journey.
 * Mirrored on the frontend so the two stay in sync.
 */
export const journeyChangeTypes = [
  'VEHICLE_CHANGE',
  'DELAY',
  'RESCHEDULE',
  'CANCELLATION',
  'OTHER',
] as const;

export const announceChangeSchema = z.object({
  changeType: z.enum(journeyChangeTypes),
  message: z.string().min(5).max(500),
  /** Optional alternative journeys to offer affected travellers. */
  suggestedJourneyIds: z.array(z.string().uuid()).max(5).optional(),
});

export const reassignVehicleSchema = z.object({
  vehicleId: z.string().uuid(),
  /** Optional note appended to the change notification sent to travellers. */
  message: z.string().max(500).optional(),
});

export type AnnounceChangeDto = z.infer<typeof announceChangeSchema>;
export type ReassignVehicleDto = z.infer<typeof reassignVehicleSchema>;
