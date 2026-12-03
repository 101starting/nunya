"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Environment, Lightformer } from "@react-three/drei";
import * as THREE from "three";

/**
 * The artifact: a black, glassy sphere wearing a single lime ring, inside a
 * wireframe shell, with encrypted fragments in orbit and a field of dust.
 * Cursor tilts it; scroll lifts it away. Everything is procedural.
 */

const LIME = new THREE.Color("#c6ff4a");

function useGlowTexture() {
  return useMemo(() => {
    const c = document.createElement("canvas");
    c.width = c.height = 256;
    const g = c.getContext("2d")!;
    const grd = g.createRadialGradient(128, 128, 0, 128, 128, 128);
    grd.addColorStop(0, "rgba(198,255,74,0.55)");
    grd.addColorStop(0.35, "rgba(198,255,74,0.14)");
    grd.addColorStop(1, "rgba(198,255,74,0)");
    g.fillStyle = grd;
    g.fillRect(0, 0, 256, 256);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }, []);
}

function Dust({ count }: { count: number }) {
  const ref = useRef<THREE.Points>(null);
  const { positions, colors } = useMemo(() => {
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const bone = new THREE.Color("#cfd6c8");
    let s = 7;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < count; i++) {
      const r = 2.1 + Math.pow(rnd(), 0.7) * 4.2;
      const th = rnd() * Math.PI * 2;
      const ph = Math.acos(2 * rnd() - 1);
      positions.set([r * Math.sin(ph) * Math.cos(th), r * Math.cos(ph) * 0.75, r * Math.sin(ph) * Math.sin(th)], i * 3);
      const c = rnd() < 0.12 ? LIME : bone;
      colors.set([c.r, c.g, c.b], i * 3);
    }
    return { positions, colors };
  }, [count]);

  useFrame((_, dt) => {
    if (ref.current) ref.current.rotation.y += dt * 0.018;
  });

  return (
    <points ref={ref}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
        <bufferAttribute attach="attributes-color" args={[colors, 3]} />
      </bufferGeometry>
      <pointsMaterial size={0.018} sizeAttenuation vertexColors transparent opacity={0.55} depthWrite={false} />
    </points>
  );
}

function Fragments({ count = 18 }: { count?: number }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const seeds = useMemo(
    () =>
      Array.from({ length: count }, (_, i) => ({
        r: 1.95 + (i % 3) * 0.09 + Math.sin(i * 12.9) * 0.05,
        a: (i / count) * Math.PI * 2,
        speed: 0.12 + (i % 5) * 0.015,
        y: Math.sin(i * 3.1) * 0.05,
        s: 0.028 + (i % 4) * 0.012,
      })),
    [count],
  );
  useFrame(({ clock }) => {
    const m = ref.current;
    if (!m) return;
    const t = clock.elapsedTime;
    seeds.forEach((f, i) => {
      const a = f.a + t * f.speed;
      dummy.position.set(Math.cos(a) * f.r, f.y, Math.sin(a) * f.r);
      dummy.rotation.set(t * 0.6 + i, t * 0.4 + i * 2, 0);
      dummy.scale.setScalar(f.s);
      dummy.updateMatrix();
      m.setMatrixAt(i, dummy.matrix);
    });
    m.instanceMatrix.needsUpdate = true;
  });
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, count]}>
      <boxGeometry args={[1, 1, 1]} />
      <meshStandardMaterial color="#0d0f0c" emissive={LIME} emissiveIntensity={0.55} roughness={0.4} metalness={0.6} />
    </instancedMesh>
  );
}

function Artifact({ pointer, mobile }: { pointer: React.RefObject<{ x: number; y: number }>; mobile: boolean }) {
  const root = useRef<THREE.Group>(null);
  const tilt = useRef<THREE.Group>(null);
  const ring = useRef<THREE.Group>(null);
  const shell = useRef<THREE.LineSegments>(null);
  const glowMat = useRef<THREE.SpriteMaterial>(null);
  const glow = useGlowTexture();
  const born = useRef<number | null>(null);
  const { viewport } = useThree();

  const shellGeo = useMemo(() => new THREE.WireframeGeometry(new THREE.IcosahedronGeometry(1.52, 2)), []);

  useFrame(({ clock }, dt) => {
    const t = clock.elapsedTime;
    if (born.current === null) born.current = t;
    const age = t - born.current;
    // Emergence: 0 → 1 over ~1.6s, eased.
    const e = 1 - Math.pow(1 - Math.min(age / 1.6, 1), 4);
    const scroll = Math.min(window.scrollY / window.innerHeight, 1.2);

    if (root.current) {
      root.current.scale.setScalar((0.62 + 0.24 * e) * (mobile ? 0.62 : 1) * (1 - scroll * 0.18));
      root.current.position.y = Math.sin(t * 0.6) * 0.06 + scroll * 1.1 + (mobile ? 1.25 : 0);
    }
    if (tilt.current && pointer.current) {
      const tx = pointer.current.y * 0.28;
      const ty = pointer.current.x * 0.42;
      tilt.current.rotation.x += (tx - tilt.current.rotation.x) * Math.min(dt * 2.4, 1);
      tilt.current.rotation.y += (ty - tilt.current.rotation.y) * Math.min(dt * 2.4, 1);
    }
    if (ring.current) ring.current.rotation.z = -0.42 + Math.sin(t * 0.25) * 0.04;
    if (shell.current) {
      shell.current.rotation.y = t * 0.05;
      shell.current.rotation.x = t * 0.025;
      (shell.current.material as THREE.LineBasicMaterial).opacity = 0.035 * e;
    }
    if (glowMat.current) glowMat.current.opacity = (0.55 + Math.sin(t * 1.3) * 0.08) * e;
  });

  const offsetX = mobile ? viewport.width * 0.28 : Math.min(viewport.width * 0.25, 2.6);

  return (
    <group ref={root} position={[offsetX, 0, 0]}>
      <sprite scale={[7.5, 7.5, 1]} position={[0, 0, -1.6]}>
        <spriteMaterial ref={glowMat} map={glow} transparent depthWrite={false} blending={THREE.AdditiveBlending} opacity={0} />
      </sprite>
      <group ref={tilt}>
        <mesh>
          <sphereGeometry args={[1.18, 96, 96]} />
          <meshPhysicalMaterial color="#050605" roughness={0.16} metalness={0.55} clearcoat={1} clearcoatRoughness={0.08} reflectivity={0.6} envMapIntensity={1.1} />
        </mesh>
        <lineSegments ref={shell} geometry={shellGeo}>
          <lineBasicMaterial color="#e6ecdf" transparent opacity={0} depthWrite={false} />
        </lineSegments>
        <group ref={ring} rotation={[1.22, 0.1, -0.42]}>
          <mesh>
            <torusGeometry args={[1.9, 0.0075, 12, 256]} />
            <meshBasicMaterial color={LIME} toneMapped={false} />
          </mesh>
          <mesh>
            <torusGeometry args={[1.9, 0.045, 12, 256]} />
            <meshBasicMaterial color={LIME} transparent opacity={0.08} toneMapped={false} depthWrite={false} blending={THREE.AdditiveBlending} />
          </mesh>
          <mesh>
            <torusGeometry args={[2.22, 0.0025, 8, 256]} />
            <meshBasicMaterial color="#e6ecdf" transparent opacity={0.18} toneMapped={false} />
          </mesh>
          <group rotation={[-Math.PI / 2, 0, 0]}>
            <Fragments count={mobile ? 10 : 18} />
          </group>
        </group>
      </group>
    </group>
  );
}

export default function HeroOrb() {
  const pointer = useRef({ x: 0, y: 0 });
  const wrap = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(true);
  const [mobile, setMobile] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia("(max-width: 767px)");
    const set = () => setMobile(mq.matches);
    set();
    mq.addEventListener("change", set);
    const onMove = (e: PointerEvent) => {
      pointer.current.x = (e.clientX / window.innerWidth) * 2 - 1;
      pointer.current.y = (e.clientY / window.innerHeight) * 2 - 1;
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { rootMargin: "100px" });
    if (wrap.current) io.observe(wrap.current);
    return () => {
      mq.removeEventListener("change", set);
      window.removeEventListener("pointermove", onMove);
      io.disconnect();
    };
  }, []);

  return (
    <div ref={wrap} className="absolute inset-0" aria-hidden>
      <Canvas
        dpr={[1, mobile ? 1.5 : 1.75]}
        frameloop={visible ? "always" : "never"}
        camera={{ position: [0, 0, 7.2], fov: 35 }}
        gl={{ antialias: true, alpha: true, powerPreference: "high-performance" }}
      >
        <ambientLight intensity={0.15} />
        <directionalLight position={[3, 4, 5]} intensity={0.6} />
        <pointLight position={[-3, -1, 2]} intensity={3} color="#c6ff4a" distance={8} />
        <Environment resolution={128} frames={1}>
          <Lightformer form="rect" intensity={1.1} color="#ffffff" position={[1, 4, 3]} scale={[5, 0.8, 1]} />
          <Lightformer form="rect" intensity={1.6} color="#c6ff4a" position={[-5, 0, 1]} rotation={[0, Math.PI / 2, 0]} scale={[0.6, 6, 1]} />
          <Lightformer form="rect" intensity={0.35} color="#2c5a43" position={[3, -3, 2]} scale={[4, 2, 1]} />
        </Environment>
        <Artifact pointer={pointer} mobile={mobile} />
        <Dust count={mobile ? 380 : 900} />
      </Canvas>
    </div>
  );
}
