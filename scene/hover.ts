// Tiny external store for the hovered building, so hover changes never re-render the scene.
import { useSyncExternalStore } from "react";

export interface HoverInfo {
  coinId: string;
  name: string;
  symbol: string;
  district: string;
  marketCap: number;
  change24h: number | null;
  volume: number;
  x: number;
  y: number;
}

let current: HoverInfo | null = null;
const listeners = new Set<() => void>();

export const hoverStore = {
  set(h: HoverInfo | null) {
    current = h;
    listeners.forEach((l) => l());
  },
  get: () => current,
  subscribe(l: () => void) {
    listeners.add(l);
    return () => listeners.delete(l);
  },
};

export function useHover() {
  return useSyncExternalStore(hoverStore.subscribe, hoverStore.get, () => null);
}
