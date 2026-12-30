import type { Dict } from "@/lib/i18n";

export function errorText(t: Dict, code: string) {
  if (code === "not_logged_in") return t.common.sessionExpired;
  if (code === "deactivated") return t.login.deactivated;
  if (code === "already_updated") return t.common.alreadyUpdated;
  if (code === "dispute_closed") return t.matches.disputeClosed;
  if (code === "not_allowed" || code === "not_admin") return t.common.notAllowed;
  if (code === "last_admin") return t.admin.lastAdmin;
  if (code === "email_taken") return t.admin.emailTaken;
  if (code === "both_logins") return t.admin.bothLogins;
  if (code === "email_locked") return t.admin.emailLocked;
  if (code === "phone_required") return t.welcome.phoneRequired;
  if (code === "invalid_phone") return t.welcome.invalidPhone;
  if (code === "invalid_email") return t.login.invalidEmail;
  if (code === "invalid_start_time") return t.admin.clubNight.invalidStartTime;
  if (code === "name_required") return t.welcome.nameRequired;
  if (code === "prize_unavailable") return t.competition.errors.prizeUnavailable;
  if (code === "out_of_stock") return t.competition.errors.outOfStock;
  if (code === "user_month_limit") return t.competition.errors.userMonthLimit;
  if (code === "user_year_limit") return t.competition.errors.userYearLimit;
  if (code === "user_lifetime_limit") return t.competition.errors.userLifetimeLimit;
  if (code === "insufficient_points") return t.competition.errors.insufficientPoints;
  if (code === "upload_missing") return t.competition.errors.uploadMissing;
  return (t.log.errors as Record<string, string>)[code] ?? t.common.error;
}
