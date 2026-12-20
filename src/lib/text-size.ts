// Text size (a player setting, players.text_size): 0 normal, 1 large, 2 extra large. A class on <html>
// scales every rem-based size (text, buttons, spacing). A cookie mirrors the setting so the class is set
// before first paint, even on static pages; <TextSizeSync> keeps the cookie in step with the database.

export type TextSize = 0 | 1 | 2;
export const TEXT_SIZES: readonly TextSize[] = [0, 1, 2];

export const TEXT_SIZE_COOKIE = "text_size";
/** <html> class per size (globals.css sets the root font size). */
export const TEXT_SIZE_CLASS: Record<TextSize, string | null> = { 0: null, 1: "text-large", 2: "text-xlarge" };

export const asTextSize = (n: unknown): TextSize => (n === 1 || n === 2 ? n : 0);

/** Runs in <head> before paint: applies the class from the cookie. */
export const TEXT_SIZE_SCRIPT = `try{var m=document.cookie.match(/(?:^|; )${TEXT_SIZE_COOKIE}=([12])/);if(m)document.documentElement.classList.add(m[1]==="2"?"text-xlarge":"text-large")}catch(e){}`;

/** The size this device currently shows (from the cookie). */
export function currentTextSize(): TextSize {
  const m = document.cookie.match(new RegExp(`(?:^|; )${TEXT_SIZE_COOKIE}=([12])`));
  return m ? asTextSize(Number(m[1])) : 0;
}

/** Browser only: apply now and remember for the next page load. */
export function applyTextSize(size: TextSize) {
  const html = document.documentElement;
  for (const s of TEXT_SIZES) {
    const c = TEXT_SIZE_CLASS[s];
    if (c) html.classList.toggle(c, s === size);
  }
  html.classList.remove("large-text"); // the old single "large" class
  document.cookie = size
    ? `${TEXT_SIZE_COOKIE}=${size}; path=/; max-age=31536000; samesite=lax`
    : `${TEXT_SIZE_COOKIE}=; path=/; max-age=0; samesite=lax`;
  document.cookie = "large_text=; path=/; max-age=0; samesite=lax";
}
