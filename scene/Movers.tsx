"use client";
// Renders the live movers from the simulation: residents walk (skinned, animated), cars and
// trucks drive (instanced), and a coloured marker floats above each: green buying, red selling,
// yellow rotating, white crossing the city gates.
import { useFrame, useThree } from "@react-three/fiber";
import { Suspense, useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { CARS_BY_THEME, GATE_TRUCK, isRgs, RESIDENTS, RGS_SCALE, TAXI, TRUCKS } from "./assets";
import { fitZoom } from "./Camera";
import { cloneMaterials, isDrag, useNormalized, useParts } from "./gltf";
import { sim, type Mover } from "./sim";

const WALKER_H = 0.62;
const SLOTS_PER_MODEL = 4;
const VEHICLE_CAP = 40;

const vehicleFoot = (url: string) => (TRUCKS.includes(url) || url === GATE_TRUCK ? 1.35 : 0.95);

const tmp = new THREE.Object3D();

/**
 * Zoom compensation, updated once a frame: zoomed out, residents and vehicles grow (up to
 * about 2x) and their markers more (up to about 3x), so trades stay visible from the city view.
 */
const view = { boost: 1, grow: 1 };

export function Movers() {
  const size = useThree((s) => s.size);
  const cam = useThree((s) => s.camera) as THREE.OrthographicCamera;
  const residents = useMemo(() => [...new Set(Object.values(RESIDENTS).flat())], []);
  const vehicles = useMemo(() => [...new Set([...Object.values(CARS_BY_THEME).flat(), ...TRUCKS, TAXI, GATE_TRUCK])], []);
  // Which pooled slot shows which mover, decided once per frame.
  const assign = useRef<{ slots: Map<string, (Mover | null)[]>; extra: Mover[] }>({ slots: new Map(), extra: [] });
  useFrame((_, dt) => {
    const r = fitZoom(size.width, size.height) / cam.zoom;
    view.boost = THREE.MathUtils.clamp(r * 1.6, 1, 1.7);
    view.grow = THREE.MathUtils.clamp(r * 3.4, 1, 3.4);
    sim.step(Math.min(dt, 0.05));
    const slots = new Map<string, (Mover | null)[]>();
    const extra: Mover[] = [];
    for (const u of residents) slots.set(u, Array(SLOTS_PER_MODEL).fill(null));
    for (const m of sim.movers) {
      if (m.vehicle) continue;
      const list = slots.get(m.model);
      const free = list ? list.indexOf(null) : -1;
      if (list && free >= 0) list[free] = m;
      else extra.push(m);
    }
    assign.current = { slots, extra };
  }, -1);
  return (
    <group>
      {residents.map((u) =>
        Array.from({ length: SLOTS_PER_MODEL }, (_, k) => (
          <Suspense key={`${u}-${k}`} fallback={null}>
            <WalkerSlot url={u} index={k} assign={assign} />
          </Suspense>
        )),
      )}
      <Capsules assign={assign} />
      {vehicles.map((u) => (
        <Suspense key={u} fallback={null}>
          <VehicleInstances url={u} />
        </Suspense>
      ))}
      <Markers />
      <SelectedRing />
    </group>
  );
}

function WalkerSlot({ url, index, assign }: { url: string; index: number; assign: React.MutableRefObject<{ slots: Map<string, (Mover | null)[]>; extra: Mover[] }> }) {
  const { inner, obj, animations, size } = useNormalized(url, true);
  useMemo(() => cloneMaterials(inner, () => {}, false), [inner]);
  const mixer = useMemo(() => new THREE.AnimationMixer(inner), [inner]);
  useEffect(() => {
    const clip = animations.find((a) => a.name === "walk") ?? animations[0];
    if (!clip) return;
    const action = mixer.clipAction(clip);
    action.time = index * 0.17;
    action.play();
    return () => {
      action.stop();
    };
  }, [mixer, animations, index]);
  const ref = useRef<THREE.Group>(null);
  const base = WALKER_H / Math.max(size.y, 0.001);
  useFrame((_, dt) => {
    const g = ref.current;
    if (!g) return;
    const m = assign.current.slots.get(url)?.[index] ?? null;
    g.visible = !!m;
    if (!m) return;
    mixer.update(dt * m.speed * 0.9);
    g.position.set(m.x, m.y + 0.04, m.z);
    g.rotation.y = m.angle;
    g.scale.setScalar(base * (m.big ? 1.35 : 1) * view.boost);
  });
  return (
    <group ref={ref} visible={false}>
      <primitive object={obj} />
    </group>
  );
}

/** Walkers beyond the animated pool: simple instanced capsules. */
function Capsules({ assign }: { assign: React.MutableRefObject<{ extra: Mover[] }> }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const c = useMemo(() => new THREE.Color(), []);
  useFrame(({ clock }) => {
    const mesh = ref.current;
    if (!mesh) return;
    const list = assign.current.extra.slice(0, 120);
    list.forEach((m, i) => {
      tmp.position.set(m.x, m.y + 0.2 + Math.abs(Math.sin(clock.elapsedTime * 9 + m.id)) * 0.03, m.z);
      tmp.rotation.set(0, m.angle, 0);
      tmp.scale.setScalar((m.big ? 1.3 : 1) * view.boost);
      tmp.updateMatrix();
      mesh.setMatrixAt(i, tmp.matrix);
      mesh.setColorAt(i, c.set("#e2e8f0"));
    });
    mesh.count = list.length;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  });
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, 120]} frustumCulled={false}>
      <capsuleGeometry args={[0.08, 0.22, 4, 8]} />
      <meshStandardMaterial />
    </instancedMesh>
  );
}

function VehicleInstances({ url }: { url: string }) {
  const { parts, size } = useParts(url);
  const refs = useRef<(THREE.InstancedMesh | null)[]>([]);
  // The Rgsdev cars keep their real proportions (a limousine is longer than a hatchback).
  const scale = isRgs(url) ? RGS_SCALE * (TRUCKS.includes(url) ? 1.15 : 1) : vehicleFoot(url) / Math.max(size.x, size.z);
  useFrame(() => {
    const list = sim.movers.filter((m) => m.vehicle && m.model === url).slice(0, VEHICLE_CAP);
    refs.current.forEach((mesh) => {
      if (!mesh) return;
      list.forEach((m, i) => {
        tmp.position.set(m.x, m.y + 0.05, m.z);
        tmp.rotation.set(0, m.angle, 0);
        tmp.scale.setScalar(scale * (m.big && !TRUCKS.includes(url) ? 1.15 : 1) * view.boost);
        tmp.updateMatrix();
        mesh.setMatrixAt(i, tmp.matrix);
      });
      mesh.count = list.length;
      mesh.instanceMatrix.needsUpdate = true;
    });
  });
  return (
    <>
      {parts.map((p, k) => (
        <instancedMesh key={k} ref={(el) => void (refs.current[k] = el)} args={[p.geometry, p.material, VEHICLE_CAP]} castShadow frustumCulled={false} />
      ))}
    </>
  );
}

/** Coloured markers above movers. They grow when zoomed out so the flow reads from the city view. */
function Markers() {
  const ref = useRef<THREE.InstancedMesh>(null);
  const hit = useRef<THREE.InstancedMesh>(null);
  const c = useMemo(() => new THREE.Color(), []);
  useFrame(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const grow = view.grow;
    sim.movers.forEach((m, i) => {
      const h = (m.vehicle ? 0.5 : WALKER_H * (m.big ? 1.35 : 1)) * view.boost + 0.2;
      tmp.position.set(m.x, m.y + h + 0.05 * grow, m.z);
      tmp.rotation.set(0, 0, 0);
      tmp.scale.setScalar(grow);
      tmp.updateMatrix();
      mesh.setMatrixAt(i, tmp.matrix);
      mesh.setColorAt(i, c.set(m.color));
    });
    mesh.count = sim.movers.length;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    const h = hit.current;
    if (h) {
      // Generous invisible targets so a small walker is easy to click.
      sim.movers.forEach((m, i) => {
        tmp.position.set(m.x, m.y + 0.35, m.z);
        tmp.scale.setScalar(Math.max(1, grow * 0.8));
        tmp.updateMatrix();
        h.setMatrixAt(i, tmp.matrix);
      });
      h.count = sim.movers.length;
      h.instanceMatrix.needsUpdate = true;
      h.computeBoundingSphere();
    }
  });
  return (
    <>
      <instancedMesh ref={ref} args={[undefined, undefined, 130]} frustumCulled={false}>
        <sphereGeometry args={[0.09, 12, 10]} />
        <meshBasicMaterial />
      </instancedMesh>
      <instancedMesh
        ref={hit}
        args={[undefined, undefined, 130]}
        frustumCulled={false}
        onClick={(e) => {
          if (isDrag(e)) return;
          const m = e.instanceId != null ? sim.movers[e.instanceId] : null;
          if (!m) return;
          e.stopPropagation();
          sim.setSelected(m.id);
        }}
        onPointerOver={() => (document.body.style.cursor = "pointer")}
        onPointerOut={() => (document.body.style.cursor = "")}
      >
        <sphereGeometry args={[0.35, 8, 6]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} />
      </instancedMesh>
    </>
  );
}

function SelectedRing() {
  const ref = useRef<THREE.Mesh>(null);
  useFrame(({ clock }) => {
    const m = ref.current;
    if (!m) return;
    const s = sim.selectedMover;
    m.visible = !!s;
    if (!s) return;
    m.position.set(s.x, s.y + 0.07, s.z);
    m.scale.setScalar(1 + Math.sin(clock.elapsedTime * 5) * 0.08);
  });
  return (
    <mesh ref={ref} rotation-x={-Math.PI / 2} visible={false}>
      <ringGeometry args={[0.32, 0.42, 32]} />
      <meshBasicMaterial color="#ffffff" />
    </mesh>
  );
}
