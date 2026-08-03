/**
 * Registration policy constants.
 *
 * Single named constant: the minimum age (in years) a user must be to register.
 * Set to 18 (adult). Change this one constant to alter the gate everywhere —
 * MIN_AGE_MESSAGE below derives its number from it.
 */
export const MINIMUM_REGISTRATION_AGE = 18;

/** Human-readable message shown when a registrant is below the minimum age. */
export const MIN_AGE_MESSAGE =
  `You must be at least ${MINIMUM_REGISTRATION_AGE} years old to register`;

/**
 * Compute a person's age (in whole years) on today's date from their date of birth.
 */
export function computeAge(dateOfBirth: Date): number {
  const now = new Date();
  let age = now.getFullYear() - dateOfBirth.getFullYear();
  const monthDiff = now.getMonth() - dateOfBirth.getMonth();
  if (monthDiff < 0 || (monthDiff === 0 && now.getDate() < dateOfBirth.getDate())) {
    age -= 1;
  }
  return age;
}