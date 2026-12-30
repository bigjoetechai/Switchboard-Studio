import assert from 'node:assert/strict';
import {
  applyCameraTransform,
  cameraRectToTransform,
  computeCameraRectForTarget,
  createCameraTransition,
  easeInOutCubic,
  formatCameraDuration,
  getDurationForSpeed,
  interpolateCameraRect,
  parseCameraDuration,
  rectsEqual,
  resolveViewTargetRect,
  sampleCameraTransition,
} from '../cameraMath';
import {
  OVERVIEW_RECT,
  VIRTUAL_SET_TEMPLATES,
  createVirtualSetInputFromTemplate,
  getVirtualSetTemplate,
  resetVirtualSetPositions,
} from '../templates';
import { parseImportedVirtualSet, serializeVirtualSet } from '../serialization';

function runTests(): void {
  // 1. Easing boundaries & symmetry
  assert.equal(easeInOutCubic(0), 0);
  assert.equal(easeInOutCubic(0.5), 0.5);
  assert.equal(easeInOutCubic(1), 1);
  assert.ok(easeInOutCubic(0.25) < 0.25, 'ease-in should be slower than linear at start');
  assert.ok(easeInOutCubic(0.75) > 0.75, 'ease-out should be ahead of linear near end');

  // 2. Round-trip zoom from Overview -> Box N -> Overview for all active templates (or fallback DoubleBox)
  const testTemplates =
    VIRTUAL_SET_TEMPLATES.length > 0 ? VIRTUAL_SET_TEMPLATES : [getVirtualSetTemplate('DoubleBox')];
  for (const template of testTemplates) {
    const vs = createVirtualSetInputFromTemplate(`test-${template.id}`, 6, template.id);
    const boxLayers = vs.layers.filter((l) => l.kind === 'box');
    assert.ok(boxLayers.length >= 2, `${template.name} should have at least 2 boxes`);

    for (const box of boxLayers) {
      const overview = resolveViewTargetRect(vs, 'overviewA', 16 / 9);
      assert.ok(rectsEqual(overview, OVERVIEW_RECT, 0), 'Overview A must be exact {0,0,1,1}');

      const zoomedRect = resolveViewTargetRect(vs, box.id, 16 / 9);
      const trIn = createCameraTransition(overview, zoomedRect, 1000, 0);

      const midIn = sampleCameraTransition(trIn, 500);
      assert.equal(midIn.done, false);
      assert.ok(midIn.rect.w <= overview.w + 1e-6);

      const endIn = sampleCameraTransition(trIn, 1000);
      assert.equal(endIn.done, true);
      assert.ok(
        rectsEqual(endIn.rect, zoomedRect, 1e-9),
        `${template.name}/${box.id} zoom-in endpoint mismatch`
      );

      // Verify transform maps the target box center cleanly to viewport center (0.5, 0.5)
      const camTx = cameraRectToTransform(endIn.rect);
      const mappedCenter = applyCameraTransform(
        camTx,
        box.rect.x + box.rect.w * 0.5,
        box.rect.y + box.rect.h * 0.5
      );
      assert.ok(Math.abs(mappedCenter.x - 0.5) < 1e-6, 'box center X should map to 0.5');
      assert.ok(Math.abs(mappedCenter.y - 0.5) < 1e-6, 'box center Y should map to 0.5');

      // Zoom back to overview -> must return EXACTLY to OVERVIEW_RECT
      const trOut = createCameraTransition(endIn.rect, overview, 1000, 1000);
      const endOut = sampleCameraTransition(trOut, 2000);
      assert.equal(endOut.done, true);
      assert.ok(
        rectsEqual(endOut.rect, OVERVIEW_RECT, 0),
        `${template.name}/${box.id} round-trip failed to return exactly to overview`
      );
    }
  }

  // 3. Interruption continuity: interrupting mid-zoom starts from exact animated state
  const doubleBox = createVirtualSetInputFromTemplate('vs-int', 6, 'DoubleBox');
  const ov = resolveViewTargetRect(doubleBox, 'overviewA', 16 / 9);
  const b1 = resolveViewTargetRect(doubleBox, 'box1', 16 / 9);
  const b2 = resolveViewTargetRect(doubleBox, 'box2', 16 / 9);

  const first = createCameraTransition(ov, b1, 1000, 100);
  const interruptedAt = 450;
  const currentAtInterrupt = sampleCameraTransition(first, interruptedAt).rect;
  const redirected = createCameraTransition(currentAtInterrupt, b2, 800, interruptedAt);
  const startOfRedirect = sampleCameraTransition(redirected, interruptedAt).rect;
  assert.ok(
    rectsEqual(currentAtInterrupt, startOfRedirect, 0),
    'Interrupted transition must begin at exact current animated rect with zero jump'
  );
  const endOfRedirect = sampleCameraTransition(redirected, interruptedAt + 800).rect;
  assert.ok(rectsEqual(endOfRedirect, b2, 0), 'Redirected transition must land exactly on Box 2');

  // 4. Cut (durationMs === 0) snaps instantly
  const cut = createCameraTransition(ov, b1, 0, 500);
  const cutSample = sampleCameraTransition(cut, 500);
  assert.equal(cutSample.done, true);
  assert.ok(rectsEqual(cutSample.rect, b1, 0));

  // 5. Interpolation exact endpoints
  assert.ok(rectsEqual(interpolateCameraRect(ov, b1, 0), ov, 0));
  assert.ok(rectsEqual(interpolateCameraRect(ov, b1, 1), b1, 0));

  // 6. Fit vs Crop aspect ratio math on a wide non-16:9 box
  const wideBox = { x: 0.1, y: 0.3, w: 0.8, h: 0.4 };
  const fitRect = computeCameraRectForTarget(wideBox, 16 / 9, 'fit');
  const cropRect = computeCameraRectForTarget(wideBox, 16 / 9, 'crop');
  assert.ok(fitRect.w >= wideBox.w && fitRect.h >= wideBox.h, 'fit must contain entire box');
  assert.ok(cropRect.w <= wideBox.w && cropRect.h <= wideBox.h, 'crop must stay inside box bounds');

  // 7. Duration formatting, parsing, and speed presets
  assert.equal(formatCameraDuration(4000), '00:04');
  assert.equal(formatCameraDuration(1000), '00:01');
  assert.equal(formatCameraDuration(500), '00:00.5');
  assert.equal(formatCameraDuration(0), '00:00');
  assert.equal(parseCameraDuration('00:04'), 4000);
  assert.equal(parseCameraDuration('00:00.5'), 500);
  assert.equal(parseCameraDuration('1.5'), 1500);
  assert.equal(parseCameraDuration('invalid'), null);
  assert.equal(getDurationForSpeed('C', { F: 500, M: 1000, S: 2000 }), 0);
  assert.equal(getDurationForSpeed('F', { F: 500, M: 1000, S: 2000 }), 500);

  // 8. Reset position restores template rects & overview while preserving assignments
  const modified = {
    ...doubleBox,
    layers: doubleBox.layers.map((l) =>
      l.id === 'box1'
        ? { ...l, sourceId: 'cam-1', rect: { x: 0.2, y: 0.2, w: 0.3, h: 0.3 } }
        : l
    ),
    camera: { ...doubleBox.camera, view: 'box1' },
  };
  const reset = resetVirtualSetPositions(modified);
  const resetBox1 = reset.layers.find((l) => l.id === 'box1');
  assert.equal(resetBox1?.sourceId, 'cam-1');
  assert.ok(rectsEqual(resetBox1!.rect, doubleBox.layers.find((l) => l.id === 'box1')!.rect, 0));
  assert.equal(reset.camera.view, 'overviewA');

  // 9. Export -> Import round-trip resolves inputs by name
  const exported = serializeVirtualSet(modified, 'Anchor Double', [
    { id: 'cam-1', name: 'Camera 1' },
    { id: 'cam-2', name: 'Camera 2' },
  ]);
  const imported = parseImportedVirtualSet(JSON.stringify(exported), 'vs-new', 7, [
    { id: 'rebound-cam-1', name: 'camera 1' },
  ]);
  assert.equal(imported.matchedCount, 1);
  assert.equal(imported.virtualSet.layers.find((l) => l.id === 'box1')?.sourceId, 'rebound-cam-1');
  assert.equal(imported.missingSourceNames.length, 0);

  console.log('ALL VIRTUAL SET CAMERA MATH & SERIALIZATION TESTS PASSED');
}

runTests();
