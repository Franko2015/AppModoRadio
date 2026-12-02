"use client";

import { useSyncExternalStore } from "react";

const noopSubscribe = () => () => {};

/**
 * false durante el render del servidor y la hidratación; true después en el navegador.
 * Permite leer APIs del navegador (navigator, window…) sin desajustes de hidratación.
 */
export function useHydrated(): boolean {
  return useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false,
  );
}
