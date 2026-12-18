export const onboardingKey = (userId: string) => `fawz_onboarded_${userId}`;

export const needsOnboarding = (
  userId: string | null | undefined,
  _profile: { full_name_ar?: string | null; full_name_en?: string | null } | null,
) => {
  if (!userId) return false;
  return localStorage.getItem(onboardingKey(userId)) !== '1';
};
