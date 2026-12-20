// Large text (a player setting, stored on players.large_text). The <html> class scales every rem-based size
// (text, buttons, spacing). A cookie mirrors the setting so the class is set before first paint, even on
// static pages; <TextSizeSync> keeps the cookie in step with the database.

export const LARGE_TEXT_COOKIE = "large_text";
export const LARGE_TEXT_CLASS = "large-text";

/** Runs in <head> before paint: applies the class from the cookie. */
export const LARGE_TEXT_SCRIPT = `try{if(document.cookie.split("; ").indexOf("${LARGE_TEXT_COOKIE}=1")>=0)document.documentElement.classList.add("${LARGE_TEXT_CLASS}")}catch(e){}`;

/** Browser only: apply now and remember for the next page load. */
export function applyLargeText(on: boolean) {
  document.documentElement.classList.toggle(LARGE_TEXT_CLASS, on);
  document.cookie = on
    ? `${LARGE_TEXT_COOKIE}=1; path=/; max-age=31536000; samesite=lax`
    : `${LARGE_TEXT_COOKIE}=; path=/; max-age=0; samesite=lax`;
}
