import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  AlertTriangle,
  Box,
  CheckCircle2,
  Eye,
  Grid3X3,
  Layers,
  Loader2,
  Maximize2,
  Minimize2,
  RotateCcw,
  Upload,
} from 'lucide-react';
import type { BuildStats, MeshPart } from '../types/coaster';

type CameraPreset = 'iso' | 'top' | 'side' | 'bottom';

interface CoasterViewportProps {
  parts: MeshPart[];
  stats: BuildStats | null;
  isBuilding: boolean;
  onDropSvgFile: (file: File) => void;
  isMobileExpanded?: boolean;
  onToggleMobileExpand?: () => void;
}

export const CoasterViewport: React.FC<CoasterViewportProps> = ({
  parts,
  stats,
  isBuilding,
  onDropSvgFile,
  isMobileExpanded = false,
  onToggleMobileExpand,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const coasterGroupRef = useRef<THREE.Group | null>(null);
  const gridRef = useRef<THREE.Group | null>(null);

  const [wireframe, setWireframe] = useState(false);
  const [exploded, setExploded] = useState(false);
  const [showBed, setShowBed] = useState(true);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [activeCam, setActiveCam] = useState<CameraPreset>('iso');

  const wireframeRef = useRef(wireframe);
  const explodedRef = useRef(exploded);
  wireframeRef.current = wireframe;
  explodedRef.current = exploded;

  // Initialize Three.js scene once
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#0c111b');
    sceneRef.current = scene;

    const width = container.clientWidth || 800;
    const height = container.clientHeight || 600;

    const camera = new THREE.PerspectiveCamera(36, width / height, 0.5, 1500);
    camera.position.set(0, 125, 115);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.domElement.style.touchAction = 'none';
    container.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.minDistance = 40;
    controls.maxDistance = 420;
    controls.target.set(0, 2, 0);
    controls.update();
    controlsRef.current = controls;

    // Studio 3-point lighting for realistic PLA / PETG filament shading
    const hemi = new THREE.HemisphereLight('#e2e8f0', '#1e293b', 0.85);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight('#fff8eb', 1.85);
    keyLight.position.set(80, 160, 95);
    keyLight.castShadow = true;
    const shadowSize = window.innerWidth < 768 ? 1024 : 2048;
    keyLight.shadow.mapSize.set(shadowSize, shadowSize);
    keyLight.shadow.camera.near = 20;
    keyLight.shadow.camera.far = 400;
    const d = 100;
    keyLight.shadow.camera.left = -d;
    keyLight.shadow.camera.right = d;
    keyLight.shadow.camera.top = d;
    keyLight.shadow.camera.bottom = -d;
    keyLight.shadow.bias = -0.0005;
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight('#93c5fd', 0.65);
    fillLight.position.set(-110, 80, -60);
    scene.add(fillLight);

    const rimLight = new THREE.DirectionalLight('#fde68a', 0.55);
    rimLight.position.set(20, 60, -130);
    scene.add(rimLight);

    // Bottom subtle light so bottom cork recess is clearly visible when flipped
    const underLight = new THREE.DirectionalLight('#cbd5e1', 0.45);
    underLight.position.set(0, -100, 40);
    scene.add(underLight);

    // 3D Printer Build Plate Grid (200x200 mm, 10 mm squares)
    const bedGroup = new THREE.Group();
    const grid = new THREE.GridHelper(200, 20, '#334155', '#1e293b');
    grid.position.y = -0.05;
    bedGroup.add(grid);

    const bedPlaneGeo = new THREE.PlaneGeometry(200, 200);
    const bedPlaneMat = new THREE.ShadowMaterial({ opacity: 0.32 });
    const bedPlane = new THREE.Mesh(bedPlaneGeo, bedPlaneMat);
    bedPlane.rotation.x = -Math.PI / 2;
    bedPlane.position.y = -0.02;
    bedPlane.receiveShadow = true;
    bedGroup.add(bedPlane);

    const borderGeo = new THREE.EdgesGeometry(bedPlaneGeo);
    const borderMat = new THREE.LineBasicMaterial({ color: '#334155' });
    const border = new THREE.LineSegments(borderGeo, borderMat);
    border.rotation.x = -Math.PI / 2;
    border.position.y = -0.04;
    bedGroup.add(border);

    scene.add(bedGroup);
    gridRef.current = bedGroup;

    // Coaster root group rotated -90 deg on X so Z-up CAD meshes lie flat on Y=0 build plate
    const coasterGroup = new THREE.Group();
    coasterGroup.rotation.x = -Math.PI / 2;
    scene.add(coasterGroup);
    coasterGroupRef.current = coasterGroup;

    let animId = 0;
    const animate = () => {
      animId = requestAnimationFrame(animate);
      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    const resizeObserver = new ResizeObserver(() => {
      if (!container) return;
      const w = container.clientWidth;
      const h = container.clientHeight;
      if (w > 0 && h > 0) {
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
      }
    });
    resizeObserver.observe(container);

    return () => {
      cancelAnimationFrame(animId);
      resizeObserver.disconnect();
      // Dispose build plate & coaster geometries/materials cleanly on unmount
      while (coasterGroup.children.length > 0) {
        const child = coasterGroup.children[0] as THREE.Mesh;
        coasterGroup.remove(child);
        child.geometry?.dispose();
        if (Array.isArray(child.material)) {
          child.material.forEach((m) => m.dispose());
        } else {
          child.material?.dispose();
        }
      }
      grid.dispose();
      bedPlaneGeo.dispose();
      bedPlaneMat.dispose();
      borderGeo.dispose();
      borderMat.dispose();
      controls.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  // Toggle build plate visibility
  useEffect(() => {
    if (gridRef.current) {
      gridRef.current.visible = showBed;
    }
  }, [showBed]);

  // Rebuild 3D meshes ONLY when geometry parts actually change
  useEffect(() => {
    const group = coasterGroupRef.current;
    if (!group) return;

    while (group.children.length > 0) {
      const child = group.children[0] as THREE.Mesh;
      group.remove(child);
      child.geometry?.dispose();
      if (Array.isArray(child.material)) {
        child.material.forEach((m) => m.dispose());
      } else {
        child.material?.dispose();
      }
    }

    parts.forEach((part, index) => {
      const rawGeo = new THREE.BufferGeometry();
      rawGeo.setAttribute('position', new THREE.BufferAttribute(part.positions, 3));
      rawGeo.setIndex(new THREE.BufferAttribute(part.indices, 1));

      // Creased normals keep circular edges silky smooth while keeping 90-deg CAD edges razor crisp
      let renderGeo: THREE.BufferGeometry;
      try {
        renderGeo = toCreasedNormals(rawGeo, Math.PI / 5);
        rawGeo.dispose();
      } catch {
        rawGeo.computeVertexNormals();
        renderGeo = rawGeo;
      }

      const material = new THREE.MeshPhysicalMaterial({
        color: new THREE.Color(part.color),
        roughness: 0.42,
        metalness: 0.08,
        clearcoat: 0.14,
        clearcoatRoughness: 0.45,
        wireframe: wireframeRef.current,
      });

      const mesh = new THREE.Mesh(renderGeo, material);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.name = part.name;

      if (explodedRef.current && index > 0) {
        mesh.position.z = 4.5 + (index - 1) * 3.0;
      }

      group.add(mesh);
    });
  }, [parts]);

  // Toggle wireframe instantaneously without rebuilding geometry
  useEffect(() => {
    const group = coasterGroupRef.current;
    if (!group) return;
    for (const child of group.children) {
      const mesh = child as THREE.Mesh;
      const mat = mesh.material;
      if (mat && !Array.isArray(mat) && 'wireframe' in mat) {
        (mat as THREE.MeshPhysicalMaterial).wireframe = wireframe;
      }
    }
  }, [wireframe]);

  // Toggle exploded multi-color layer preview instantaneously without rebuilding geometry
  useEffect(() => {
    const group = coasterGroupRef.current;
    if (!group) return;
    group.children.forEach((child, index) => {
      child.position.z = exploded && index > 0 ? 4.5 + (index - 1) * 3.0 : 0;
    });
  }, [exploded]);

  const setCameraView = (preset: CameraPreset) => {
    const cam = cameraRef.current;
    const ctrl = controlsRef.current;
    if (!cam || !ctrl) return;
    setActiveCam(preset);

    ctrl.target.set(0, 2, 0);
    switch (preset) {
      case 'iso':
        cam.position.set(0, 125, 115);
        break;
      case 'top':
        cam.position.set(0, 175, 0.01);
        break;
      case 'side':
        cam.position.set(0, 22, 155);
        break;
      case 'bottom':
        cam.position.set(0, -145, 55);
        break;
    }
    ctrl.update();
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    if (!isDraggingFile) setIsDraggingFile(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    if (e.currentTarget.contains(e.relatedTarget as Node)) return;
    setIsDraggingFile(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDraggingFile(false);
    const file = Array.from(e.dataTransfer.files).find(
      (f) => f.name.toLowerCase().endsWith('.svg') || f.type === 'image/svg+xml'
    );
    if (file) {
      onDropSvgFile(file);
    }
  };

  return (
    <div
      className="relative flex-1 w-full h-full min-h-0 overflow-hidden bg-[#0c111b] select-none"
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      {/* 3D Canvas mount */}
      <div
        ref={containerRef}
        className="w-full h-full touch-none cursor-grab active:cursor-grabbing"
      />

      {/* Top-Left Print Readiness Telemetry HUD */}
      {stats && (
        <div className="pointer-events-none absolute top-2.5 left-2.5 sm:top-4 sm:left-4 flex flex-col gap-1.5 sm:gap-2 max-w-[calc(100%-3.5rem)] sm:max-w-sm">
          <div className="pointer-events-auto flex flex-wrap items-center gap-1.5 sm:gap-2 rounded-xl bg-slate-900/85 backdrop-blur-md border border-slate-700/70 px-2.5 py-1.5 sm:px-3 sm:py-2 shadow-xl">
            <div className="flex items-center gap-1 text-[11px] sm:text-xs font-semibold">
              {stats.isManifold ? (
                <>
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                  <span className="text-emerald-300">Watertight</span>
                </>
              ) : (
                <>
                  <AlertTriangle className="h-3.5 w-3.5 text-amber-400" />
                  <span className="text-amber-300">Check Mesh</span>
                </>
              )}
            </div>
            <span className="text-slate-600">|</span>
            <span className="font-mono text-[10px] sm:text-[11px] text-slate-300">
              {stats.boundingBoxMm[0]} × {stats.boundingBoxMm[1]} × {stats.boundingBoxMm[2]} mm
            </span>
            <span className="hidden sm:inline text-slate-600">|</span>
            <span className="hidden sm:inline font-mono text-[11px] text-slate-300">
              ~{stats.estimatedGramsPla} g PLA
            </span>
            <span className="text-slate-600">|</span>
            <span className="text-[10px] sm:text-[11px] text-amber-300/90 font-medium">
              {stats.partCount} {stats.partCount === 1 ? 'part' : 'parts'}
            </span>
          </div>

          {stats.warnings.length > 0 && (
            <div className="pointer-events-auto rounded-lg bg-amber-950/80 backdrop-blur-md border border-amber-500/40 px-2.5 py-1.5 sm:px-3 text-[10px] sm:text-[11px] text-amber-200 space-y-0.5 shadow-lg">
              {stats.warnings.map((w, i) => (
                <div key={i} className="flex items-start gap-1.5">
                  <AlertTriangle className="h-3.5 w-3.5 text-amber-400 shrink-0 mt-0.5" />
                  <span>{w}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Top-Right Status & Mobile Expand Toggle */}
      <div className="absolute top-2.5 right-2.5 sm:top-4 sm:right-4 flex items-center gap-1.5">
        {isBuilding && (
          <div className="pointer-events-none flex items-center gap-1.5 rounded-full bg-slate-900/90 border border-amber-500/40 px-2.5 py-1 sm:px-3 sm:py-1.5 text-[11px] sm:text-xs text-amber-300 shadow-lg backdrop-blur-md">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            <span className="hidden sm:inline">Updating 3D geometry…</span>
          </div>
        )}
        {onToggleMobileExpand && (
          <button
            type="button"
            onClick={onToggleMobileExpand}
            aria-label={isMobileExpanded ? 'Show controls panel' : 'Expand 3D preview'}
            title={isMobileExpanded ? 'Show controls panel' : 'Expand 3D preview'}
            className="md:hidden p-2 rounded-xl bg-slate-900/85 hover:bg-slate-800 border border-slate-700/80 text-slate-200 shadow-lg backdrop-blur-md"
          >
            {isMobileExpanded ? (
              <Minimize2 className="h-4 w-4 text-amber-300" />
            ) : (
              <Maximize2 className="h-4 w-4" />
            )}
          </button>
        )}
      </div>

      {/* Bottom-Center Viewport Controls */}
      <div className="absolute bottom-2.5 sm:bottom-5 left-1/2 -translate-x-1/2 max-w-[calc(100%-1rem)] overflow-x-auto no-scrollbar flex items-center gap-1 sm:gap-1.5 rounded-2xl bg-slate-900/90 backdrop-blur-md border border-slate-700/80 p-1 sm:p-1.5 shadow-2xl">
        {(['iso', 'top', 'side', 'bottom'] as CameraPreset[]).map((preset) => (
          <button
            key={preset}
            type="button"
            onClick={() => setCameraView(preset)}
            className={`shrink-0 px-2.5 sm:px-3 py-1.5 rounded-xl text-[11px] sm:text-xs font-medium capitalize transition-colors ${
              activeCam === preset
                ? 'bg-amber-500 text-slate-950 font-semibold'
                : 'text-slate-300 hover:bg-slate-800 hover:text-white'
            }`}
          >
            {preset === 'iso' ? '3D' : preset}
          </button>
        ))}

        <div className="w-px h-5 bg-slate-700 mx-0.5 sm:mx-1 shrink-0" />

        <button
          type="button"
          title="Explode multi-color 3MF layers"
          onClick={() => setExploded((v) => !v)}
          className={`shrink-0 flex items-center gap-1.5 px-2 sm:px-2.5 py-1.5 rounded-xl text-[11px] sm:text-xs font-medium transition-colors ${
            exploded
              ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
              : 'text-slate-300 hover:bg-slate-800 hover:text-white'
          }`}
        >
          <Layers className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Explode</span>
        </button>

        <button
          type="button"
          title="Toggle Wireframe"
          onClick={() => setWireframe((v) => !v)}
          className={`shrink-0 flex items-center gap-1.5 px-2 sm:px-2.5 py-1.5 rounded-xl text-[11px] sm:text-xs font-medium transition-colors ${
            wireframe
              ? 'bg-sky-500/20 text-sky-300 border border-sky-500/40'
              : 'text-slate-300 hover:bg-slate-800 hover:text-white'
          }`}
        >
          <Box className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Wire</span>
        </button>

        <button
          type="button"
          title="Toggle 200mm Build Plate Grid"
          onClick={() => setShowBed((v) => !v)}
          className={`shrink-0 flex items-center gap-1.5 px-2 sm:px-2.5 py-1.5 rounded-xl text-xs font-medium transition-colors ${
            showBed
              ? 'bg-slate-800 text-slate-200'
              : 'text-slate-400 hover:bg-slate-800 hover:text-white'
          }`}
        >
          <Grid3X3 className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          title="Reset Camera"
          onClick={() => setCameraView('iso')}
          className="shrink-0 p-1.5 rounded-xl text-slate-400 hover:bg-slate-800 hover:text-white transition-colors"
        >
          <RotateCcw className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Subtle Orbit Hint */}
      <div className="pointer-events-none absolute bottom-5 right-4 hidden lg:flex items-center gap-1.5 text-[11px] text-slate-500">
        <Eye className="h-3 w-3" />
        <span>Drag to orbit · Scroll to zoom · Drop .SVG here</span>
      </div>

      {/* Drag & Drop SVG Overlay */}
      {isDraggingFile && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-slate-950/80 backdrop-blur-sm border-2 border-dashed border-amber-400 m-3 rounded-2xl">
          <div className="flex flex-col items-center gap-3 text-center">
            <div className="h-14 w-14 rounded-2xl bg-amber-500/20 border border-amber-400/50 flex items-center justify-center text-amber-300">
              <Upload className="h-7 w-7" />
            </div>
            <div className="text-lg font-semibold text-white">Drop SVG onto Coaster</div>
            <div className="text-xs text-slate-300">
              Automatically scaled, centered, and extruded for 3D printing
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
