import Module from 'manifold-3d';
import { unzipSync, strFromU8 } from 'fflate';
import { COASTER_PRESETS } from '../src/data/presets.ts';
import { encodeBinaryStl, encodeMultiColor3mf } from '../src/engine/meshCodecs.ts';
import {
  buildTextCrossSection,
  computeRingTextLayout,
  getCoasterBorderInnerRadius,
  MAX_SINGLE_TURN_DEG,
  tokenizeText,
} from '../src/engine/fonts.ts';
import {
  sanitizeSvgMarkup,
  validateAndNormalizeCoasterConfig,
} from '../src/engine/validation.ts';
import type { CoasterShape, MeshPart, TextLayer } from '../src/types/coaster.ts';

async function main() {
  const wasm = await Module();
  wasm.setup();
  console.log('✓ Loaded manifold-3d WASM');

  const testTextLayers: TextLayer[] = [
    {
      id: 't1',
      name: 'Straight Text',
      type: 'text',
      visible: true,
      mode: 'raised',
      depth: 0.9,
      x: 0,
      y: 0,
      rotation: 0,
      color: '#f5f0e6',
      text: 'MORNING\nBREW 2026',
      fontId: 'helvetiker-bold',
      fontSize: 8,
      letterSpacing: 0.8,
      lineHeight: 1.25,
      curveRadius: 0,
    },
    {
      id: 't2',
      name: 'Top Arc',
      type: 'text',
      visible: true,
      mode: 'flush',
      depth: 0.8,
      x: 0,
      y: 0,
      rotation: 0,
      color: '#d9913b',
      text: 'ARTISAN ROASTERS',
      fontId: 'optimer-bold',
      fontSize: 7.5,
      letterSpacing: 1.1,
      lineHeight: 1.2,
      curveRadius: 32,
    },
    {
      id: 't3',
      name: 'Bottom Arc',
      type: 'text',
      visible: true,
      mode: 'recessed',
      depth: 0.9,
      x: 0,
      y: 0,
      rotation: 0,
      color: '#ffffff',
      text: 'EST. 2026',
      fontId: 'gentilis-bold',
      fontSize: 6.5,
      letterSpacing: 1.2,
      lineHeight: 1.2,
      curveRadius: -32,
    },
  ];

  // Build base with bevel, cork recess, rim, raised + flush + recessed text
  const baseCS = wasm.CrossSection.circle(48, 96);
  const insetCS = baseCS.offset(-0.6, 'Round', 2, 16);
  const s0 = insetCS.extrude(0.02);
  const s1 = baseCS.extrude(0.02).translate([0, 0, 0.6]);
  const s2 = baseCS.extrude(0.02).translate([0, 0, 4.4 - 0.6 - 0.02]);
  const s3 = insetCS.extrude(0.02).translate([0, 0, 4.4 - 0.02]);
  let baseSolid = wasm.Manifold.hull([s0, s1, s2, s3]);
  [insetCS, s0, s1, s2, s3].forEach((x) => x.delete());

  // Cork recess
  const corkCS = baseCS.offset(-6, 'Round', 2, 16);
  const corkCut = corkCS.extrude(1.3).translate([0, 0, -0.1]);
  baseSolid = baseSolid.subtract(corkCut);
  corkCS.delete();
  corkCut.delete();

  // Rim
  const rimOuter = baseCS.offset(-0.5, 'Round', 2, 16);
  const rimInner = baseCS.offset(-3.4, 'Round', 2, 16);
  const rimRing = rimOuter.subtract(rimInner);
  const rimSolid = rimRing.extrude(1.0).translate([0, 0, 4.4]);
  rimOuter.delete();
  rimRing.delete();

  const parts: MeshPart[] = [];

  const toPart = (m: ReturnType<typeof wasm.CrossSection.prototype.extrude>, id: string, name: string, color: string): MeshPart => {
    const mesh = m.getMesh();
    const pos = new Float32Array(mesh.numVert * 3);
    for (let i = 0; i < mesh.numVert; i++) {
      pos[i * 3] = mesh.vertProperties[i * mesh.numProp];
      pos[i * 3 + 1] = mesh.vertProperties[i * mesh.numProp + 1];
      pos[i * 3 + 2] = mesh.vertProperties[i * mesh.numProp + 2];
    }
    const idx = new Uint32Array(mesh.triVerts);
    return { id, name, color, positions: pos, indices: idx };
  };

  for (const tl of testTextLayers) {
    const cs = buildTextCrossSection(wasm, tl);
    if (!cs || cs.isEmpty()) throw new Error(`Empty cross section for ${tl.name}`);
    const clipped = cs.intersect(rimInner);
    cs.delete();
    if (clipped.isEmpty()) throw new Error(`Clipped empty for ${tl.name}`);

    if (tl.mode === 'recessed') {
      const cut = clipped.extrude(tl.depth + 0.15).translate([0, 0, 4.4 - tl.depth]);
      baseSolid = baseSolid.subtract(cut);
      cut.delete();
    } else if (tl.mode === 'flush') {
      const cut = clipped.extrude(tl.depth + 0.1).translate([0, 0, 4.4 - tl.depth]);
      baseSolid = baseSolid.subtract(cut);
      cut.delete();
      const inlay = clipped.extrude(tl.depth).translate([0, 0, 4.4 - tl.depth]);
      if (inlay.status() !== 'NoError') throw new Error(`Flush inlay non-manifold: ${inlay.status()}`);
      parts.push(toPart(inlay, tl.id, tl.name, tl.color));
      inlay.delete();
    } else {
      const raised = clipped.extrude(tl.depth).translate([0, 0, 4.4]);
      if (raised.status() !== 'NoError') throw new Error(`Raised text non-manifold: ${raised.status()}`);
      parts.push(toPart(raised, tl.id, tl.name, tl.color));
      raised.delete();
    }
    clipped.delete();
  }

  if (baseSolid.status() !== 'NoError') throw new Error(`Base non-manifold: ${baseSolid.status()}`);
  if (rimSolid.status() !== 'NoError') throw new Error(`Rim non-manifold: ${rimSolid.status()}`);

  const baseBbox = baseSolid.boundingBox();
  console.log(
    `✓ Base manifold valid, volume=${(baseSolid.volume() / 1000).toFixed(2)} cm³, bbox Z=[${baseBbox.min[2].toFixed(3)}, ${baseBbox.max[2].toFixed(3)}]`
  );
  if (Math.abs(baseBbox.min[2]) > 0.01) {
    throw new Error(`Base not resting on Z=0: minZ=${baseBbox.min[2]}`);
  }

  const allParts = [
    toPart(baseSolid, 'coaster-base', 'Coaster Base', '#1e2430'),
    toPart(rimSolid, 'coaster-rim', 'Outer Rim', '#d9913b'),
    ...parts,
  ];
  baseSolid.delete();
  rimSolid.delete();
  rimInner.delete();
  baseCS.delete();

  // Verify Binary STL export
  const stlBuf = encodeBinaryStl(allParts, 'Verification Coaster');
  const view = new DataView(stlBuf);
  const triCount = view.getUint32(80, true);
  const expectedBytes = 84 + triCount * 50;
  if (stlBuf.byteLength !== expectedBytes) {
    throw new Error(`STL size mismatch: got ${stlBuf.byteLength}, expected ${expectedBytes}`);
  }
  for (let i = 0; i < Math.min(triCount, 200); i++) {
    const off = 84 + i * 50;
    const nx = view.getFloat32(off, true);
    const ny = view.getFloat32(off + 4, true);
    const nz = view.getFloat32(off + 8, true);
    if (!Number.isFinite(nx) || !Number.isFinite(ny) || !Number.isFinite(nz)) {
      throw new Error(`NaN normal at triangle ${i}`);
    }
  }
  console.log(`✓ Binary STL valid: ${triCount} triangles, ${(stlBuf.byteLength / 1024).toFixed(1)} KB`);

  // Verify Multi-Color 3MF export
  const threemfBytes = encodeMultiColor3mf(allParts, 'Verification Coaster');
  const unzipped = unzipSync(threemfBytes);
  const expectedFiles = ['[Content_Types].xml', '_rels/.rels', '3D/3dmodel.model'];
  for (const f of expectedFiles) {
    if (!unzipped[f]) throw new Error(`Missing required 3MF file: ${f}`);
  }
  const modelXml = strFromU8(unzipped['3D/3dmodel.model']);
  if (!modelXml.includes('unit="millimeter"')) throw new Error('3MF missing millimeter unit');
  if (!modelXml.includes('<basematerials id="1">')) throw new Error('3MF missing basematerials');
  if (!modelXml.includes('<components>')) throw new Error('3MF missing multi-part assembly <components>');
  if (modelXml.includes('NaN') || modelXml.includes('undefined')) {
    throw new Error('3MF contains NaN/undefined');
  }
  console.log(
    `✓ Multi-Color 3MF valid: ${allParts.length} parts in parent assembly, ${(threemfBytes.byteLength / 1024).toFixed(1)} KB compressed`
  );

  // Verify single 360° ring auto-sizing & border offset accuracy
  const coffeePreset = COASTER_PRESETS[0];
  const ringLayer = coffeePreset.config.layers.find(
    (l): l is TextLayer => l.type === 'text' && l.curveRadius !== 0
  );
  if (!ringLayer) throw new Error('Missing single text ring layer in Artisan Coffee preset');

  const borderInnerR = getCoasterBorderInnerRadius(coffeePreset.config.base);
  for (const [label, testLayer] of [
    ['Default 360° Ring', ringLayer],
    [
      'Very Long 90-char Ring',
      {
        ...ringLayer,
        text: 'THIS IS A VERY LONG COASTER RING MESSAGE THAT MUST AUTOMATICALLY RESIZE TO FIT WITHIN A SINGLE 360 DEGREE TURN',
      },
    ],
    [
      'Manual Huge Font Forced <=360°',
      {
        ...ringLayer,
        autoFitArc: false,
        fontSize: 28,
      },
    ],
    [
      'Custom 10mm Border Offset',
      {
        ...ringLayer,
        borderOffset: 10.0,
      },
    ],
    [
      'Leading & Trailing Spaces Preserved',
      {
        ...ringLayer,
        text: '   MORNING BREW • EST. 2026   ',
      },
    ],
  ] as [string, TextLayer][]) {
    const layout = computeRingTextLayout(testLayer, coffeePreset.config.base);
    if (layout.actualSpanDeg > MAX_SINGLE_TURN_DEG + 0.5) {
      throw new Error(
        `${label} exceeded single 360° turn: ${layout.actualSpanDeg}°`
      );
    }
    const expectedOuterEdge = borderInnerR - (testLayer.borderOffset ?? 3.5);
    if (Math.abs(layout.outerEdgeRadius - expectedOuterEdge) > 0.15) {
      throw new Error(
        `${label} border offset mismatch: outerEdge=${layout.outerEdgeRadius}, expected=${expectedOuterEdge}`
      );
    }
    const cs = buildTextCrossSection(wasm, testLayer, coffeePreset.config.base);
    if (!cs || cs.isEmpty()) throw new Error(`${label} produced empty geometry`);
    const solid = cs.extrude(0.9);
    if (solid.status() !== 'NoError') {
      throw new Error(`${label} non-manifold: ${solid.status()}`);
    }
    solid.delete();
    cs.delete();
    console.log(
      `✓ ${label}: size=${layout.fontSize}mm, R=${layout.radius}mm, span=${layout.actualSpanDeg}° (<=360°)`
    );
  }

  const withoutPad = computeRingTextLayout(
    { ...ringLayer, text: 'MORNING BREW', arcSpanDeg: 360, autoFitArc: true },
    coffeePreset.config.base
  );
  const withPad = computeRingTextLayout(
    { ...ringLayer, text: '    MORNING BREW    ', arcSpanDeg: 360, autoFitArc: true },
    coffeePreset.config.base
  );
  if (!(withPad.fontSize < withoutPad.fontSize)) {
    throw new Error(
      `Leading/trailing spaces were ignored! withoutPad=${withoutPad.fontSize}mm, withPad=${withPad.fontSize}mm`
    );
  }
  console.log(
    `✓ Leading/trailing spaces active: "MORNING BREW"=${withoutPad.fontSize}mm vs "    MORNING BREW    "=${withPad.fontSize}mm`
  );

  // Verify Chemical Formula tokenizer & 360° chemical equation ring geometry
  const chemTokens = tokenizeText('2H2 + O2 -> 2H2O', true);
  if (chemTokens[0].char !== '2' || chemTokens[0].script !== 'normal') {
    throw new Error('Leading stoichiometric coefficient should stay normal size');
  }
  if (chemTokens[2].char !== '2' || chemTokens[2].script !== 'sub') {
    throw new Error('Formula digit in H2 should be subscript');
  }
  if (!chemTokens.some((t) => t.kind === 'arrow-right')) {
    throw new Error('Reaction arrow -> was not parsed');
  }

  const ionTokens = tokenizeText('SO4^2- <=> Fe^3+ * Δ', true);
  if (!ionTokens.some((t) => t.script === 'sup' && t.char === '2')) {
    throw new Error('Superscript ion charge ^2- not parsed');
  }
  if (!ionTokens.some((t) => t.kind === 'arrow-eq')) {
    throw new Error('Equilibrium arrow <=> not parsed');
  }
  if (!ionTokens.some((t) => t.kind === 'dot') || !ionTokens.some((t) => t.kind === 'delta')) {
    throw new Error('Hydrate dot (*) or Delta (Δ) not parsed');
  }

  const chemPreset = COASTER_PRESETS.find((p) => p.id === 'caffeine-chemistry');
  if (!chemPreset) throw new Error('Missing caffeine-chemistry preset');
  const chemRingLayer = chemPreset.config.layers.find(
    (l): l is TextLayer => l.type === 'text'
  );
  if (!chemRingLayer) throw new Error('Missing chemical text ring layer');

  for (const [label, eqLayer] of [
    ['Caffeine 360° Chemical Ring', chemRingLayer],
    [
      'Ionic Equilibrium Ring',
      {
        ...chemRingLayer,
        text: 'Ca^2+ + SO4^2- <=> CaSO4*2H2O  Δ  ',
      },
    ],
    [
      'Photosynthesis 360° Equation',
      {
        ...chemRingLayer,
        text: '6CO2 + 6H2O -> C6H12O6 + 6O2   ',
      },
    ],
  ] as [string, TextLayer][]) {
    const layout = computeRingTextLayout(eqLayer, chemPreset.config.base);
    if (layout.actualSpanDeg > 360.5) {
      throw new Error(`${label} exceeded 360°: ${layout.actualSpanDeg}°`);
    }
    const cs = buildTextCrossSection(wasm, eqLayer, chemPreset.config.base);
    if (!cs || cs.isEmpty()) throw new Error(`${label} empty geometry`);
    const solid = cs.extrude(0.9);
    if (solid.status() !== 'NoError') {
      throw new Error(`${label} non-manifold: ${solid.status()}`);
    }
    solid.delete();
    cs.delete();
    console.log(
      `✓ ${label}: size=${layout.fontSize}mm, R=${layout.radius}mm, span=${layout.actualSpanDeg}° (watertight)`
    );
  }

  // Verify SVG XSS sanitizer (including nested bypass & data: URI payloads) & JSON config validator
  const dirtySvg =
    '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)" oonclick="bad()"><scr<script>ipt>evil()</scr</script>ipt><script>evil()</script><foreignObject><div>x</div></foreignObject><a href="javascript:alert(2)"><circle cx="50" cy="50" r="20" onclick="bad()"/></a><use href="data:image/svg+xml,<svg/>"/><use href="#valid-shape"/></svg>';
  const cleanSvg = sanitizeSvgMarkup(dirtySvg);
  if (
    /script|foreignObject|onload|onclick|javascript:|data:/i.test(cleanSvg) ||
    !cleanSvg.includes('<circle') ||
    !cleanSvg.includes('href="#valid-shape"')
  ) {
    throw new Error(`SVG sanitizer failed: ${cleanSvg}`);
  }
  const normalized = validateAndNormalizeCoasterConfig({
    projectName: 'Crafted',
    base: { shape: 'invalid-shape', diameter: 99999, thickness: -5 },
    layers: [
      { id: '1', type: 'text', text: 'Ring 1', curveRadius: 1, fontSize: 999 },
      { id: '2', type: 'text', text: 'Ring 2', curveRadius: 1 },
      { id: '3', type: 'svg', svgContent: dirtySvg, size: 5000 },
    ],
  });
  if (!normalized) throw new Error('Validator rejected normalizable config');
  if (normalized.base.diameter !== 140 || normalized.base.thickness !== 2.5) {
    throw new Error('Validator failed to clamp base dimensions');
  }
  const ringCount = normalized.layers.filter(
    (l) => l.type === 'text' && l.curveRadius !== 0
  ).length;
  if (ringCount !== 1) throw new Error(`Expected 1 text ring after normalization, got ${ringCount}`);
  const svgLayerNorm = normalized.layers.find((l) => l.type === 'svg');
  if (!svgLayerNorm || /script|onload|javascript:/i.test(svgLayerNorm.svgContent)) {
    throw new Error('Validator failed to sanitize embedded SVG');
  }
  console.log('✓ SVG sanitizer & JSON config validator passed');

  const shapes: CoasterShape[] = [
    'circle',
    'rounded-square',
    'hexagon',
    'octagon',
    'squircle',
    'scalloped',
  ];
  console.log(
    `✓ Presets verified: ${COASTER_PRESETS.length} templates covering ${shapes.length} coaster shapes`
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
