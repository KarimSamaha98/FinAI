import { z } from "zod";
import { CurrencyCodeSchema } from "./currency.js";

export const ProfileSchema = z.object({
  id: z.string().uuid(),
  displayName: z.string().nullable(),
  /** Unique handle other users find you by (with your email). */
  username: z.string(),
  homeCurrencyCode: CurrencyCodeSchema,
  /** ISO 3166-1 alpha-2, chosen at sign-up. */
  countryCode: z.string().regex(/^[A-Z]{2}$/).nullable(),
  /** Short-lived signed URL for the profile photo; null when none was uploaded. */
  avatarUrl: z.string().url().nullable(),
  createdAt: z.string().datetime(),
});
export type Profile = z.infer<typeof ProfileSchema>;

/** 3–20 of a–z, 0–9, _ and . (stored lowercase). */
export const UsernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9_.]{3,20}$/, "Use 3–20 letters, numbers, _ or .");

export const UpdateProfileInputSchema = z.object({
  displayName: z.string().min(1).max(80).nullable().optional(),
  username: UsernameSchema.optional(),
  homeCurrencyCode: CurrencyCodeSchema.optional(),
  countryCode: z.string().regex(/^[A-Z]{2}$/).nullable().optional(),
});
export type UpdateProfileInput = z.infer<typeof UpdateProfileInputSchema>;
