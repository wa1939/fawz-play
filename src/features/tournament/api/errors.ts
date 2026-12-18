export type TournamentErrorCode =
  | "UNAUTHENTICATED" | "FORBIDDEN" | "NOT_FOUND" | "STALE_VERSION"
  | "INVALID_TRANSITION" | "SCHEDULE_REQUIRED" | "VENUE_REQUIRED"
  | "VALIDATION_FAILED" | "RULES_NOT_CONFIGURED" | "LINEUP_LOCKED"
  | "DEPENDENT_MATCH_STARTED" | "FINAL_NOT_READY" | "TIE_REQUIRES_RESOLUTION"
  | "REGISTRATION_CLOSED" | "DEADLINE_PASSED" | "ROSTER_LOCKED"
  | "MODE_NOT_ALLOWED" | "TOURNAMENT_FULL" | "TEAM_FULL" | "NOT_ELIGIBLE"
  | "PLAYER_ALREADY_CLAIMED" | "CAPTAIN_REQUIRED"
  | "GENDER_REQUIRED" | "DIVISION_MISMATCH" | "DIVISION_NOT_SUPPORTED" | "SPORT_PROFILE_REQUIRED"
  | "LINEUP_ROLE_NOT_PLAYING" | "LINEUP_STARTER_COUNT"
  | "TOURNAMENT_CLASSIFICATION_LOCKED" | "RELEASE_MAINTENANCE"
  | "GENDER_CHANGE_CONFLICT"
  | "FOOTBALL_ROSTER_INCOMPLETE" | "FOOTBALL_ROSTER_OVER_CAP"
  | "FOOTBALL_GOALKEEPER_REQUIRED" | "FOOTBALL_POSITION_REQUIRED" | "FOOTBALL_POSITION_INVALID"
  | "DUPLICATE_ATHLETE" | "ATHLETE_ALREADY_REGISTERED" | "ATHLETE_ALREADY_RESERVED"
  | "OWNER_OR_MANAGER_REQUIRED" | "ACTIVATION_LINK_CONFLICT" | "COMPLETE_ROSTER_REQUIRED"
  | "CONFLICT" | "UNKNOWN";

const knownCodes = new Set<TournamentErrorCode>([
  "UNAUTHENTICATED", "FORBIDDEN", "NOT_FOUND", "STALE_VERSION",
  "INVALID_TRANSITION", "SCHEDULE_REQUIRED", "VENUE_REQUIRED",
  "VALIDATION_FAILED", "RULES_NOT_CONFIGURED", "LINEUP_LOCKED",
  "DEPENDENT_MATCH_STARTED", "FINAL_NOT_READY", "TIE_REQUIRES_RESOLUTION",
  "REGISTRATION_CLOSED", "DEADLINE_PASSED", "ROSTER_LOCKED",
  "MODE_NOT_ALLOWED", "TOURNAMENT_FULL", "TEAM_FULL", "NOT_ELIGIBLE",
  "PLAYER_ALREADY_CLAIMED", "CAPTAIN_REQUIRED",
  "GENDER_REQUIRED", "DIVISION_MISMATCH", "DIVISION_NOT_SUPPORTED", "SPORT_PROFILE_REQUIRED",
  "LINEUP_ROLE_NOT_PLAYING", "LINEUP_STARTER_COUNT",
  "TOURNAMENT_CLASSIFICATION_LOCKED", "RELEASE_MAINTENANCE",
  "GENDER_CHANGE_CONFLICT",
  "FOOTBALL_ROSTER_INCOMPLETE", "FOOTBALL_ROSTER_OVER_CAP",
  "FOOTBALL_GOALKEEPER_REQUIRED", "FOOTBALL_POSITION_REQUIRED", "FOOTBALL_POSITION_INVALID",
  "DUPLICATE_ATHLETE", "ATHLETE_ALREADY_REGISTERED", "ATHLETE_ALREADY_RESERVED",
  "OWNER_OR_MANAGER_REQUIRED", "ACTIVATION_LINK_CONFLICT", "COMPLETE_ROSTER_REQUIRED",
  "CONFLICT", "UNKNOWN",
]);

type TournamentLanguage = "ar" | "en";
type LocalizedMessage = Record<TournamentLanguage, string>;

const errorMessages: Record<TournamentErrorCode, LocalizedMessage> = {
  UNAUTHENTICATED: { ar: "سجّل الدخول للمتابعة.", en: "Sign in to continue." },
  FORBIDDEN: { ar: "لا تملك صلاحية تنفيذ هذا الإجراء.", en: "You don’t have permission to perform this action." },
  NOT_FOUND: { ar: "لم نجد بيانات البطولة المطلوبة.", en: "We couldn’t find the requested tournament data." },
  STALE_VERSION: { ar: "تغيّرت بيانات البطولة. حدّث الصفحة وحاول مرة أخرى.", en: "The tournament changed. Refresh and try again." },
  INVALID_TRANSITION: { ar: "لا يمكن تغيير الحالة بهذه الطريقة.", en: "This status change isn’t available." },
  SCHEDULE_REQUIRED: { ar: "أضف موعد المباراة أولاً.", en: "Add the match time first." },
  VENUE_REQUIRED: { ar: "أضف موقع المباراة أولاً.", en: "Add the match venue first." },
  VALIDATION_FAILED: { ar: "راجع البيانات المدخلة وحاول مرة أخرى.", en: "Review the entered information and try again." },
  RULES_NOT_CONFIGURED: { ar: "أكمل إعداد قواعد البطولة أولاً.", en: "Configure the tournament rules first." },
  LINEUP_LOCKED: { ar: "قائمة المباراة مقفلة الآن.", en: "The match lineup is locked." },
  DEPENDENT_MATCH_STARTED: { ar: "بدأت مباراة مرتبطة، لذلك لا يمكن إجراء هذا التغيير.", en: "A dependent match has started, so this change isn’t available." },
  FINAL_NOT_READY: { ar: "النهائي غير جاهز بعد.", en: "The final isn’t ready yet." },
  TIE_REQUIRES_RESOLUTION: { ar: "احسم التعادل قبل المتابعة.", en: "Resolve the tie before continuing." },
  REGISTRATION_CLOSED: { ar: "التسجيل مغلق حالياً.", en: "Registration is currently closed." },
  DEADLINE_PASSED: { ar: "انتهت فترة التسجيل.", en: "The registration deadline has passed." },
  ROSTER_LOCKED: { ar: "قائمة الفريق مقفلة الآن.", en: "The team roster is locked." },
  MODE_NOT_ALLOWED: { ar: "طريقة التسجيل هذه غير متاحة للبطولة.", en: "This registration option isn’t available for the tournament." },
  TOURNAMENT_FULL: { ar: "اكتمل عدد المشاركين في البطولة.", en: "The tournament has reached capacity." },
  TEAM_FULL: { ar: "اكتمل عدد أعضاء الفريق.", en: "The team has reached capacity." },
  NOT_ELIGIBLE: { ar: "لا يمكنك التسجيل في هذه البطولة. تحقق من شروط المشاركة.", en: "You can’t register for this tournament. Review the eligibility requirements." },
  PLAYER_ALREADY_CLAIMED: { ar: "انضم اللاعب إلى فريق آخر بالفعل.", en: "This player has already joined another team." },
  CAPTAIN_REQUIRED: { ar: "هذا الإجراء متاح لقائد الفريق فقط.", en: "Only the team captain can perform this action." },
  GENDER_REQUIRED: { ar: "لم تختر فئتك (رجال أو سيدات). اختر فئتك من أعلى الصفحة أو من ملفك الشخصي ثم أعد التسجيل.", en: "Your division (Men or Women) is not set. Choose it at the top of this page or in your profile, then register again." },
  DIVISION_MISMATCH: { ar: "التسجيل متاح في بطولة فئتك فقط.", en: "Registration is available only in your division." },
  DIVISION_NOT_SUPPORTED: { ar: "هذه الرياضة غير متاحة لهذه الفئة.", en: "This sport is not available for this division." },
  SPORT_PROFILE_REQUIRED: { ar: "أكمل ملفك الرياضي لكرة القدم قبل التسجيل.", en: "Complete your football sport profile before registering." },
  LINEUP_ROLE_NOT_PLAYING: { ar: "لا يمكن إضافة المدرب أو المدير إلى تشكيلة اللاعبين.", en: "Coaches and managers cannot be added to the playing lineup." },
  LINEUP_STARTER_COUNT: { ar: "يجب أن تضم التشكيلة الأساسية العدد المطلوب من اللاعبين.", en: "The starting lineup must include the required number of players." },
  TOURNAMENT_CLASSIFICATION_LOCKED: { ar: "لا يمكن تغيير فئة البطولة أو سياسة التسجيل بعد بدء المشاركة.", en: "Division and registration policy cannot change after entries exist." },
  RELEASE_MAINTENANCE: { ar: "التسجيل متوقف مؤقتاً لإجراء تحديث. حاول بعد قليل.", en: "Registration is temporarily paused for an update. Try again shortly." },
  GENDER_CHANGE_CONFLICT: { ar: "لا يمكن تغيير الفئة بعد وجود سجل مشاركة.", en: "Division cannot change after tournament participation exists." },
  FOOTBALL_ROSTER_INCOMPLETE: { ar: "أكمل 14 لاعبًا ومدربًا ومديرًا قبل المتابعة.", en: "Complete all 14 player, coach, and manager places before continuing." },
  FOOTBALL_ROSTER_OVER_CAP: { ar: "تجاوزت قائمة كرة القدم العدد المسموح.", en: "The Football roster exceeds its allowed places." },
  FOOTBALL_GOALKEEPER_REQUIRED: { ar: "أضف حارس مرمى واحدًا على الأقل إلى قائمة كرة القدم.", en: "Add at least one goalkeeper to the Football roster." },
  FOOTBALL_POSITION_REQUIRED: { ar: "حدد مركزًا لكل لاعب كرة قدم.", en: "Choose a position for every Football player." },
  FOOTBALL_POSITION_INVALID: { ar: "أحد مراكز اللاعبين غير معتمد.", en: "One of the player positions is not supported." },
  DUPLICATE_ATHLETE: { ar: "لا يمكن اختيار اللاعب نفسه أكثر من مرة.", en: "The same athlete cannot be selected more than once." },
  ATHLETE_ALREADY_REGISTERED: { ar: "اللاعب مسجل بالفعل في هذه البطولة.", en: "This athlete is already registered in the tournament." },
  ATHLETE_ALREADY_RESERVED: { ar: "لللاعب مكان محجوز بالفعل في هذه البطولة.", en: "This athlete already has a reserved place in the tournament." },
  OWNER_OR_MANAGER_REQUIRED: { ar: "هذا الإجراء متاح لمالك الفريق أو المدير النشط فقط.", en: "Only the team owner or active manager can perform this action." },
  ACTIVATION_LINK_CONFLICT: { ar: "مكان هذا اللاعب المحجوز يحتاج إلى مراجعة مسؤول البطولة.", en: "This athlete’s reserved place needs administrator review." },
  COMPLETE_ROSTER_REQUIRED: { ar: "سجّل قائمة كرة القدم كاملة من خلال نموذج الفريق.", en: "Register a complete Football roster through the team form." },
  CONFLICT: { ar: "تغيّرت البيانات أثناء العملية. حدّث الصفحة وحاول مرة أخرى.", en: "The data changed during the operation. Refresh and try again." },
  UNKNOWN: { ar: "تعذّر إكمال العملية. حاول مرة أخرى.", en: "We couldn’t complete the operation. Try again." },
};

export class TournamentError extends Error {
  constructor(
    public readonly code: TournamentErrorCode,
    public readonly messageKey: string,
    public readonly retryable: boolean,
  ) {
    super(messageKey);
    this.name = "TournamentError";
  }
}
export function toTournamentError(error: unknown): TournamentError {
  if (error instanceof TournamentError) return error;
  const message = typeof error === "object" && error && "message" in error
    ? String((error as { message?: unknown }).message ?? "")
    : "";
  const match = message.match(/(?:^|\s)FAWZ_([A-Z_]+)/);
  const candidate = match?.[1] as TournamentErrorCode | undefined;
  const code = candidate && knownCodes.has(candidate) ? candidate : "UNKNOWN";
  return new TournamentError(
    code,
    `tournament.errors.${code.toLowerCase()}`,
    code === "STALE_VERSION" || code === "CONFLICT",
  );
}

export function getTournamentErrorMessage(error: unknown, lang: TournamentLanguage): string {
  return errorMessages[toTournamentError(error).code][lang];
}

export function getTournamentErrorMessageByCode(code: TournamentErrorCode, lang: TournamentLanguage): string {
  return errorMessages[code][lang];
}
