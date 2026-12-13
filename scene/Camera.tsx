"use client";
// Orthographic map camera: drag to pan, scroll to zoom toward the cursor, right-drag (or
// Shift/Ctrl-drag, two-finger twist, Q/E) to rotate and tilt. Reports the zoom level
// (city / district / street), flies to points on request and follows a selected mover.
import { MapControls } from "@react-three/drei";
import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useRef } from "react";
import * as THREE from "three";
import type { MapControls as MapControlsImpl } from "three-stdlib";
import { BOUNDS, CITY_CENTRE } from "./layout";
import { camera as camApi, followStore, levelStore, sim, type Level } from "./sim";

const OFFSET = new THREE.Vector3(40, 62, 40);
/** Zoom that frames the city. Phones (portrait, narrow) frame its middle instead of the whole width. */
export const fitZoom = (w: number, h: number) => (w < 768 ? Math.min(w / 62, h / 72) : Math.min(w / 112, h / 72));
export const LEVEL_ZOOM: Record<Level, number> = { 0: 1, 1: 2.0, 2: 3.6 };

export function CameraRig() {
  const { camera, size } = useThree();
  const controls = useRef<MapControlsImpl>(null);
  const moving = useRef(false);
  const raycaster = useThree((s) => s.raycaster);
  const fit = fitZoom(size.width, size.height);
  const fly = useRef<{ from: THREE.Vector3; to: THREE.Vector3; z0: number; z1: number; o0: THREE.Vector3; o1: THREE.Vector3; t: number } | null>(null);
  const spin = useRef<{ from: number; to: number; t: number } | null>(null);
  const v = useRef(new THREE.Vector3());

  useEffect(() => {
    const cam = camera as THREE.OrthographicCamera;
    cam.zoom = fit;
    cam.updateProjectionMatrix();
    const c = controls.current;
    if (c) {
      c.target.set(CITY_CENTRE[0], 0, CITY_CENTRE[1]);
      cam.position.copy(c.target).add(OFFSET);
      c.update();
    }
    // Only on first mount and resizes.
  }, [camera, fit]);

  useEffect(() => {
    camApi.flyTo = (x, z, level) => {
      const c = controls.current;
      if (!c) return;
      const o = camera.position.clone().sub(c.target);
      fly.current = {
        from: c.target.clone(),
        to: new THREE.Vector3(x, 0, z),
        z0: (camera as THREE.OrthographicCamera).zoom,
        z1: fit * LEVEL_ZOOM[level],
        o0: o,
        o1: o.clone(),
        t: 0,
      };
    };
    camApi.rotate = (delta) => {
      const c = controls.current;
      if (!c) return;
      const o = camera.position.clone().sub(c.target);
      const a = Math.atan2(o.x, o.z);
      const base = spin.current ? spin.current.to : a;
      spin.current = { from: a, to: base + delta, t: 0 };
    };
    camApi.reset = () => {
      const c = controls.current;
      if (!c) return;
      spin.current = null;
      fly.current = {
        from: c.target.clone(),
        to: new THREE.Vector3(CITY_CENTRE[0], 0, CITY_CENTRE[1]),
        z0: (camera as THREE.OrthographicCamera).zoom,
        z1: fit,
        o0: camera.position.clone().sub(c.target),
        o1: OFFSET.clone(),
        t: 0,
      };
    };
    camApi.zoomBy = (factor) => {
      const c = controls.current;
      if (!c) return;
      const cam = camera as THREE.OrthographicCamera;
      const o = camera.position.clone().sub(c.target);
      fly.current = {
        from: c.target.clone(),
        to: c.target.clone(),
        z0: cam.zoom,
        z1: THREE.MathUtils.clamp(cam.zoom * factor, fit * 0.4, fit * 10),
        o0: o,
        o1: o.clone(),
        t: 0,
      };
    };
    camApi.project = (x, y, z) => {
      const p = v.current.set(x, y, z).project(camera);
      if (p.z > 1) return null;
      return [((p.x + 1) / 2) * size.width, ((1 - p.y) / 2) * size.height];
    };
  }, [camera, fit, size.width, size.height]);

  // Trackpads: two-finger swipe moves the map, pinch zooms. A mouse wheel still zooms.
  const gl = useThree((s) => s.gl);
  useEffect(() => {
    const el = gl.domElement;
    const ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const ray = new THREE.Raycaster();
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    const ndc = new THREE.Vector2();
    let trackpadUntil = 0;
    const toGround = (x: number, y: number, out: THREE.Vector3) => {
      const r = el.getBoundingClientRect();
      ndc.set(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(ndc, camera);
      return ray.ray.intersectPlane(ground, out);
    };
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey) return; // pinch: let the controls zoom
      const legacy = (e as WheelEvent & { wheelDeltaY?: number }).wheelDeltaY ?? 0;
      const mouseLike = e.deltaMode !== 0 || (e.deltaX === 0 && legacy !== 0 && legacy % 120 === 0);
      const now = performance.now();
      if (mouseLike && now > trackpadUntil) return; // mouse wheel: let the controls zoom
      trackpadUntil = now + 250;
      e.preventDefault();
      e.stopImmediatePropagation();
      const c = controls.current;
      if (!c) return;
      fly.current = null;
      followStore.set(false);
      if (!toGround(e.clientX, e.clientY, a) || !toGround(e.clientX - e.deltaX, e.clientY - e.deltaY, b)) return;
      a.sub(b); // move the view so the ground under the fingers follows them
      c.target.add(a);
      camera.position.add(a);
      c.update();
    };
    el.addEventListener("wheel", onWheel, { capture: true, passive: false });
    return () => el.removeEventListener("wheel", onWheel, { capture: true });
  }, [gl, camera]);

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === "INPUT") return;
      if (e.key === "q" || e.key === "Q") camApi.rotate(Math.PI / 4);
      if (e.key === "e" || e.key === "E") camApi.rotate(-Math.PI / 4);
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, []);

  useFrame((_, dt) => {
    const c = controls.current;
    const cam = camera as THREE.OrthographicCamera;
    if (!c) return;
    const f = fly.current;
    const sp = spin.current;
    if (sp) {
      sp.t = Math.min(1, sp.t + dt / 0.6);
      const e = sp.t < 0.5 ? 2 * sp.t * sp.t : 1 - (-2 * sp.t + 2) ** 2 / 2;
      const o = cam.position.clone().sub(c.target);
      const r = Math.hypot(o.x, o.z);
      const a = sp.from + (sp.to - sp.from) * e;
      cam.position.set(c.target.x + Math.sin(a) * r, c.target.y + o.y, c.target.z + Math.cos(a) * r);
      cam.lookAt(c.target);
      if (sp.t >= 1) spin.current = null;
    }
    if (f) {
      f.t = Math.min(1, f.t + dt / 0.9);
      const e = f.t < 0.5 ? 4 * f.t ** 3 : 1 - (-2 * f.t + 2) ** 3 / 2;
      c.target.lerpVectors(f.from, f.to, e);
      cam.zoom = f.z0 + (f.z1 - f.z0) * e;
      const o = v.current.lerpVectors(f.o0, f.o1, e).setLength(OFFSET.length());
      cam.position.copy(c.target).add(o);
      cam.lookAt(c.target);
      cam.updateProjectionMatrix();
      if (f.t >= 1) fly.current = null;
    } else if (followStore.get()) {
      const m = sim.selectedMover;
      if (m) {
        const o = cam.position.clone().sub(c.target);
        c.target.lerp(v.current.set(m.x, 0, m.z), 1 - Math.exp(-dt * 4));
        cam.position.copy(c.target).add(o);
      } else followStore.set(false);
    }
    const r = cam.zoom / fit;
    levelStore.set(r < 1.45 ? 0 : r < 2.8 ? 1 : 2);
  });

  return (
    <MapControls
      ref={controls}
      enableRotate
      rotateSpeed={0.55}
      minPolarAngle={0.25}
      maxPolarAngle={1.2}
      enableDamping
      dampingFactor={0.12}
      zoomToCursor
      minZoom={fit * 0.4}
      maxZoom={fit * 10}
      onStart={() => {
        fly.current = null;
        spin.current = null;
        followStore.set(false);
        moving.current = true;
      }}
      onEnd={() => {
        moving.current = false;
        raycaster.layers.set(0);
      }}
      onChange={() => {
        const c = controls.current;
        if (!c) return;
        // While the view is being dragged or zoomed, hover hit-tests match nothing (cheap).
        // Changing the event layer itself would reconnect the controls mid-drag.
        if (moving.current) raycaster.layers.disableAll();
        const t = c.target;
        const x = THREE.MathUtils.clamp(t.x, BOUNDS.minX, BOUNDS.maxX);
        const z = THREE.MathUtils.clamp(t.z, BOUNDS.minZ, BOUNDS.maxZ);
        if (x !== t.x || z !== t.z || t.y !== 0) {
          const dx = x - t.x, dz = z - t.z, dy = -t.y;
          t.set(x, 0, z);
          c.object.position.x += dx;
          c.object.position.y += dy;
          c.object.position.z += dz;
        }
      }}
    />
  );
}

export function Lights({ night }: { night: boolean }) {
  const sun = useRef<THREE.DirectionalLight>(null);
  const scene = useThree((s) => s.scene);
  useEffect(() => {
    const l = sun.current;
    if (!l) return;
    l.target.position.set(CITY_CENTRE[0], 0, CITY_CENTRE[1]);
    scene.add(l.target);
    return () => void scene.remove(l.target);
  }, [scene]);
  return (
    <>
      <ambientLight intensity={night ? 0.35 : 0.25} color={night ? "#8ea2ff" : "#ffffff"} />
      <hemisphereLight args={[night ? "#334" : "#ffffff", night ? "#112" : "#93a283", night ? 0.25 : 1.6]} />
      <directionalLight
        position={[CITY_CENTRE[0] + 45, 70, CITY_CENTRE[1] + 30]}
        ref={sun}
        intensity={night ? 0.35 : 2.5}
        color={night ? "#9fb0ff" : "#fff2dc"}
        castShadow
        shadow-mapSize={[4096, 4096]}
        shadow-camera-left={-80}
        shadow-camera-right={80}
        shadow-camera-top={80}
        shadow-camera-bottom={-80}
        shadow-camera-far={260}
        shadow-bias={-0.0004}
        shadow-normalBias={0.03}
      />
    </>
  );
}
