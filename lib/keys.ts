/**
 * Teclas especiales de controles remotos de Smart TV.
 *  - Samsung Tizen: "Back" = 10009
 *  - LG webOS:      "Back" = 461
 *  - Android TV / Fire TV: "GoBack" / "BrowserBack" / Escape
 */
export function isBackKey(e: KeyboardEvent): boolean {
  const t = e.target as HTMLElement | null;
  const typing = t && (t.tagName === "TEXTAREA" || (t.tagName === "INPUT" && (t as HTMLInputElement).type !== "range"));
  return (
    e.key === "Escape" ||
    e.key === "GoBack" ||
    e.key === "BrowserBack" ||
    e.keyCode === 10009 ||
    e.keyCode === 461 ||
    (e.key === "Backspace" && !typing)
  );
}

export const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
