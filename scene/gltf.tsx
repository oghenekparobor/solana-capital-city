"use client";
// GLTF helpers: normalised clones for single models, and instanced rendering for repeated ones.
import { useGLTF } from "@react-three/drei";
import { useLoader, type ThreeEvent } from "@react-three/fiber";
import { useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { OBJLoader } from "three/examples/jsm/loaders/OBJLoader.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { clone as cloneSkinned } from "three/examples/jsm/utils/SkeletonUtils.js";

/** Clone a GLTF scene, centre it on x/z, sit it on y=0 and report its size. */
export function useNormalized(url: string, skinned = false) {
  const gltf = useGLTF(url);
  return useMemo(() => {
    const src = gltf.scene;
    const obj = skinned ? (cloneSkinned(src) as THREE.Object3D) : src.clone(true);
    const box = new THREE.Box3().setFromObject(obj);
    const size = box.getSize(new THREE.Vector3());
    const centre = box.getCenter(new THREE.Vector3());
    obj.position.set(-centre.x, -box.min.y, -centre.z);
    const wrap = new THREE.Group();
    wrap.add(obj);
    return { obj: wrap, inner: obj, size, animations: gltf.animations };
  }, [gltf, skinned]);
}

export function cloneMaterials(root: THREE.Object3D, fn: (m: THREE.MeshStandardMaterial) => void, shadows = true) {
  const mats: THREE.MeshStandardMaterial[] = [];
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = shadows;
    mesh.receiveShadow = shadows;
    const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const cloned = list.map((m) => {
      const c = (m as THREE.MeshStandardMaterial).clone();
      fn(c);
      mats.push(c);
      return c;
    });
    mesh.material = Array.isArray(mesh.material) ? cloned : cloned[0];
  });
  return mats;
}

export interface Part {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
}

/** Mesh parts of a model baked into model space, centred on x/z and sitting on y=0. */
export function useParts(url: string): { parts: Part[]; size: THREE.Vector3 } {
  const { scene } = useGLTF(url);
  return useMemo(() => bake(scene), [scene]);
}

/** KayKit models ship as OBJ with one shared texture atlas. */
export const KAYKIT_TEXTURE = "/models/kaykit/citybits_texture.png";
export function useObjParts(url: string): { parts: Part[]; size: THREE.Vector3 } {
  const obj = useLoader(OBJLoader, url);
  const tex = useLoader(THREE.TextureLoader, KAYKIT_TEXTURE);
  return useMemo(() => {
    tex.colorSpace = THREE.SRGBColorSpace;
    return bake(obj, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8 }));
  }, [obj, tex]);
}

function bake(scene: THREE.Object3D, override?: THREE.Material): { parts: Part[]; size: THREE.Vector3 } {
  {
    scene.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(scene);
    const size = box.getSize(new THREE.Vector3());
    const centre = box.getCenter(new THREE.Vector3());
    const shift = new THREE.Matrix4().makeTranslation(-centre.x, -box.min.y, -centre.z);
    const parts: Part[] = [];
    scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || (m as THREE.SkinnedMesh).isSkinnedMesh) return;
      const g = m.geometry.clone();
      g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(shift, m.matrixWorld));
      const mats = Array.isArray(m.material) ? m.material : [m.material];
      parts.push({ geometry: g, material: override ?? mats[0] });
    });
    return { parts: mergeByMaterial(parts), size };
  }
}

/** Merge parts that look the same (same material name and colour) so a many-piece model costs few draw calls. */
function mergeByMaterial(parts: Part[]): Part[] {
  if (parts.length <= 4) return parts;
  const groups = new Map<string, Part[]>();
  for (const p of parts) {
    const m = p.material as THREE.MeshStandardMaterial;
    const key = `${m.name}|${m.color?.getHexString() ?? ""}|${m.map?.uuid ?? ""}`;
    groups.set(key, [...(groups.get(key) ?? []), p]);
  }
  const out: Part[] = [];
  for (const list of groups.values()) {
    if (list.length === 1) {
      out.push(list[0]);
      continue;
    }
    // Keep only the attributes every piece has, and drop indices, so the pieces merge cleanly.
    const names = Object.keys(list[0].geometry.attributes).filter((n) => list.every((p) => p.geometry.attributes[n]));
    const geos = list.map((p) => {
      const g = p.geometry.index ? p.geometry.toNonIndexed() : p.geometry;
      for (const n of Object.keys(g.attributes)) if (!names.includes(n)) g.deleteAttribute(n);
      return g;
    });
    const merged = mergeGeometries(geos, false);
    if (merged) out.push({ geometry: merged, material: list[0].material });
    else out.push(...list);
  }
  return out;
}

/** A pointer that moved more than a few pixels between down and up was a drag, not a click. */
export const isDrag = (e: { delta: number }) => e.delta > 5;

export interface InstanceItem {
  x: number;
  y?: number;
  z: number;
  rot?: number;
  /** Footprint (largest of width and depth) in world units. */
  foot: number;
  /** Height in world units; omitted means uniform scale from the footprint. */
  h?: number;
  color?: string;
  /** Pitch and roll after the turn, in radians: for wrecks on their roofs or sides, leaning ruins. */
  tilt?: [number, number];
}

const tmpM = new THREE.Matrix4();
const tmpQ = new THREE.Quaternion();
const tmpE = new THREE.Euler(0, 0, 0, "YXZ");
const tmpS = new THREE.Vector3();
const tmpP = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

/** Many copies of one model as one InstancedMesh per material. */
export function Instances({
  url,
  items,
  shadows = true,
  onPointer,
  paint,
}: {
  url: string;
  items: InstanceItem[];
  shadows?: boolean;
  onPointer?: (kind: "over" | "out" | "click", index: number, e: ThreeEvent<PointerEvent | MouseEvent>) => void;
  /** Material names to repaint with each item's color (made white first); other parts keep their own color. */
  paint?: RegExp;
}) {
  const { parts, size } = useParts(url);
  return (
    <>
      {parts.map((p, k) => (
        <InstancedPart key={k} part={p} size={size} items={items} shadows={shadows} onPointer={onPointer} paint={paint} />
      ))}
    </>
  );
}

/** Instances of a KayKit OBJ model. */
export function ObjInstances({ url, items, shadows = true }: { url: string; items: InstanceItem[]; shadows?: boolean }) {
  const { parts, size } = useObjParts(url);
  return (
    <>
      {parts.map((p, k) => (
        <InstancedPart key={k} part={p} size={size} items={items} shadows={shadows} />
      ))}
    </>
  );
}

function InstancedPart({
  part,
  size,
  items,
  shadows,
  onPointer,
  paint,
}: {
  part: Part;
  size: THREE.Vector3;
  items: InstanceItem[];
  shadows: boolean;
  onPointer?: (kind: "over" | "out" | "click", index: number, e: ThreeEvent<PointerEvent | MouseEvent>) => void;
  paint?: RegExp;
}) {
  const painted = paint ? paint.test((part.material as THREE.Material).name) : null;
  const ref = useRef<THREE.InstancedMesh>(null);
  const material = useMemo(() => {
    const m = (part.material as THREE.MeshStandardMaterial).clone();
    if (painted) m.color.set("#ffffff");
    return m;
  }, [part.material, painted]);
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const c = new THREE.Color();
    items.forEach((it, i) => {
      const xz = it.foot / Math.max(size.x, size.z, 0.001);
      const sy = it.h != null ? it.h / Math.max(size.y, 0.001) : xz;
      if (it.tilt) tmpQ.setFromEuler(tmpE.set(it.tilt[0], it.rot ?? 0, it.tilt[1], "YXZ"));
      else tmpQ.setFromAxisAngle(UP, it.rot ?? 0);
      tmpM.compose(tmpP.set(it.x, it.y ?? 0, it.z), tmpQ, tmpS.set(xz, sy, xz));
      mesh.setMatrixAt(i, tmpM);
      mesh.setColorAt(i, c.set(painted === false ? "#ffffff" : (it.color ?? "#ffffff")));
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [items, size, painted]);
  if (!items.length) return null;
  return (
    <instancedMesh
      ref={ref}
      args={[part.geometry, material, items.length]}
      castShadow={shadows}
      receiveShadow={shadows}
      onPointerOver={onPointer ? (e) => e.instanceId != null && onPointer("over", e.instanceId, e) : undefined}
      onPointerMove={onPointer ? (e) => e.instanceId != null && onPointer("over", e.instanceId, e) : undefined}
      onPointerOut={onPointer ? (e) => onPointer("out", e.instanceId ?? -1, e) : undefined}
      onClick={onPointer ? (e) => e.instanceId != null && !isDrag(e) && onPointer("click", e.instanceId, e) : undefined}
    />
  );
}
