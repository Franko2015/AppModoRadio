/**
 * Detección de plataforma (solo en el navegador). Se usa para adaptar ayudas
 * (instalar en iOS, Smart TV, navegadores internos de apps) — nunca para
 * bloquear funciones.
 */

export function isIOS(): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent;
  // iPadOS 13+ se presenta como Mac con pantalla táctil.
  return /iPad|iPhone|iPod/.test(ua) || (ua.includes("Macintosh") && navigator.maxTouchPoints > 1);
}

export function isAndroid(): boolean {
  return typeof navigator !== "undefined" && /Android/i.test(navigator.userAgent);
}

export function isSmartTV(): boolean {
  if (typeof navigator === "undefined") return false;
  return /SMART-TV|SmartTV|Tizen|Web0S|webOS|NetCast|HbbTV|BRAVIA|Android TV|GoogleTV|AFT[A-Z]|CrKey|Roku|Vidaa|VIDAA|Philips|Hisense|TV Safari/i.test(
    navigator.userAgent,
  );
}

export function isStandalone(): boolean {
  if (typeof window === "undefined") return false;
  return (
    window.matchMedia?.("(display-mode: standalone)").matches ||
    window.matchMedia?.("(display-mode: fullscreen)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

/** Navegadores internos (Instagram, Facebook, TikTok…) suelen bloquear audio en segundo plano. */
export function isInAppBrowser(): boolean {
  if (typeof navigator === "undefined") return false;
  return /FBAN|FBAV|Instagram|Line\/|TikTok|musical_ly|Snapchat|Twitter/i.test(navigator.userAgent);
}

/** iOS no permite cambiar el volumen por JavaScript (audio.volume es de solo lectura). */
export function canControlVolume(): boolean {
  if (typeof Audio === "undefined") return true;
  try {
    const a = new Audio();
    a.volume = 0.5;
    return a.volume === 0.5 && !isIOS();
  } catch {
    return false;
  }
}
