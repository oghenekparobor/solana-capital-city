"use client";
// Project logos as textures, loaded through /api/logo (same origin, so WebGL can use them);
// each URL is fetched once and shared.
import { useEffect, useState } from "react";
import * as THREE from "three";

const cache = new Map<string, Promise<THREE.Texture | null>>();
const done = new Map<string, THREE.Texture | null>();
const loader = new THREE.TextureLoader();
loader.setCrossOrigin("anonymous");

function load(url: string): Promise<THREE.Texture | null> {
  let p = cache.get(url);
  if (!p) {
    p = loader
      .loadAsync(`/api/logo?u=${encodeURIComponent(url)}`)
      .then((t) => {
        t.colorSpace = THREE.SRGBColorSpace;
        t.anisotropy = 4;
        done.set(url, t);
        return t;
      })
      .catch(() => {
        done.set(url, null);
        return null;
      });
    cache.set(url, p);
  }
  return p;
}

/** Textures for the given logo URLs, keyed by URL; a logo appears once it has loaded. */
export function useLogos(urls: (string | null | undefined)[]): Map<string, THREE.Texture> {
  const key = urls.filter(Boolean).join("|");
  const [, bump] = useState(0);
  useEffect(() => {
    let live = true;
    const list = key ? key.split("|") : [];
    Promise.all(list.map(load)).then(() => live && bump((n) => n + 1));
    return () => {
      live = false;
    };
  }, [key]);
  const out = new Map<string, THREE.Texture>();
  for (const u of urls) {
    const t = u ? done.get(u) : null;
    if (u && t) out.set(u, t);
  }
  return out;
}
