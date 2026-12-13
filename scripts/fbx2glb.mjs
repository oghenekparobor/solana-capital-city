// Converts FBX models to GLB so the scene loads them like its other models.
// Usage: node scripts/fbx2glb.mjs <out-dir> <file.fbx>...
// Textures are not embedded (no canvas in Node): the scene applies them itself.
import fs from "node:fs";
import path from "node:path";
import * as THREE from "three";
import { FBXLoader } from "three/examples/jsm/loaders/FBXLoader.js";
import { GLTFExporter } from "three/examples/jsm/exporters/GLTFExporter.js";

// Node has Blob but not FileReader, which the exporter uses to read its own blobs.
globalThis.FileReader = class {
  readAsArrayBuffer(blob) {
    blob.arrayBuffer().then((b) => {
      this.result = b;
      this.onloadend?.();
      this.onload?.({ target: this });
    });
  }
  readAsDataURL(blob) {
    blob.arrayBuffer().then((b) => {
      this.result = `data:${blob.type || "application/octet-stream"};base64,${Buffer.from(b).toString("base64")}`;
      this.onloadend?.();
      this.onload?.({ target: this });
    });
  }
};
// The FBX loader asks for textures; give it an inert loader.
THREE.TextureLoader.prototype.load = function () {
  return new THREE.Texture();
};

const [out, ...files] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const exporter = new GLTFExporter();
for (const f of files) {
  const buf = fs.readFileSync(f);
  const obj = new FBXLoader().parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), path.dirname(f) + "/");
  obj.traverse((o) => {
    if (!o.isMesh) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    const conv = mats.map((m) => {
      const s = new THREE.MeshStandardMaterial({ color: m.color ?? new THREE.Color("#ffffff"), roughness: 0.8, metalness: 0, vertexColors: !!o.geometry.attributes.color });
      s.name = m.name;
      return s;
    });
    o.material = Array.isArray(o.material) ? conv : conv[0];
  });
  // Bake every part's world transform into its geometry: the exporter drops the FBX pivots and
  // pre-rotations, which left wheels and bodies in different units.
  obj.updateMatrixWorld(true);
  const flat = new THREE.Group();
  const meshes = [];
  obj.traverse((o) => o.isMesh && meshes.push(o));
  for (const m of meshes) {
    const g = m.geometry.clone();
    g.applyMatrix4(m.matrixWorld);
    const copy = new THREE.Mesh(g, m.material);
    copy.name = m.name;
    flat.add(copy);
  }
  const glb = await exporter.parseAsync(flat, { binary: true });
  const name = path.basename(f, ".fbx").toLowerCase().replace(/[^a-z0-9]+/g, "-");
  fs.writeFileSync(path.join(out, `${name}.glb`), Buffer.from(glb));
  const box = new THREE.Box3().setFromObject(flat);
  const s = box.getSize(new THREE.Vector3());
  console.log(name, s.toArray().map((v) => v.toFixed(2)).join(" x "));
}
