"use client";
// Instanced models that each stand for one project: hover shows its card, click opens it.
import type { ThreeEvent } from "@react-three/fiber";
import type { SceneBuilding } from "./City";
import { Instances, isDrag, type InstanceItem } from "./gltf";
import { hoverStore } from "./hover";

export function ProjectInstances({
  url,
  items,
  who,
  onPick,
  paint,
}: {
  url: string;
  items: InstanceItem[];
  /** The project behind each item, in the same order. */
  who: SceneBuilding[];
  onPick?: (coinId: string) => void;
  paint?: RegExp;
}) {
  return (
    <Instances
      url={url}
      items={items}
      paint={paint}
      onPointer={(kind, i, e) => {
        const b = who[i];
        if (!b) return;
        if (kind === "out") {
          document.body.style.cursor = "";
          hoverStore.set(null);
          return;
        }
        e.stopPropagation();
        if (kind === "click") {
          if (!isDrag(e as ThreeEvent<MouseEvent>)) onPick?.(b.coinId);
          return;
        }
        document.body.style.cursor = "pointer";
        hoverStore.set({ ...b, x: e.nativeEvent.clientX, y: e.nativeEvent.clientY });
      }}
    />
  );
}
