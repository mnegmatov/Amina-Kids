import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  containerPointToNaturalPercent,
  getRenderedImageBox,
  naturalToContainerPercent,
} from '../lib/lookGeometry.ts';

describe('Shop the Look Pin Geometry', () => {
  it('keeps center pins centered across mobile and desktop cover viewports', () => {
    const mobile = naturalToContainerPercent(50, 50, 1408, 768, 343, 214, 'cover');
    const desktop = naturalToContainerPercent(50, 50, 1408, 768, 960, 480, 'cover');
    assert.equal(mobile.x, 50);
    assert.equal(mobile.y, 50);
    assert.equal(desktop.x, 50);
    assert.equal(desktop.y, 50);
    assert.equal(mobile.visible, true);
    assert.equal(desktop.visible, true);
  });

  it('compensates horizontal crop on mobile (16:10) and vertical crop on desktop (2:1)', () => {
    // 1408x768 landscape image inside narrower 16:10 mobile frame crops left/right edges
    const mobileLeft = naturalToContainerPercent(30, 50, 1408, 768, 320, 200, 'cover');
    assert.ok(mobileLeft.x < 30, `Expected mobile x < 30 due to side crop adjustment, got ${mobileLeft.x}`);

    // Same 1408x768 image inside wider 2:1 desktop frame crops top/bottom edges
    const desktopTop = naturalToContainerPercent(50, 20, 1408, 768, 1000, 500, 'cover');
    assert.ok(desktopTop.y < 20, `Expected desktop y < 20 due to vertical crop adjustment, got ${desktopTop.y}`);
  });

  it('round-trips editor clicks back to displayed cover positions with sub-pixel accuracy', () => {
    const natW = 1200;
    const natH = 1500; // portrait source photo
    const editorW = 600;
    const editorH = 750; // uncropped 4:5 editor box

    const natural = containerPointToNaturalPercent(210, 450, natW, natH, editorW, editorH, 'contain');
    assert.equal(natural.x, 35);
    assert.equal(natural.y, 60);

    // Map into a 375x234 mobile 16:10 cover banner
    const boxW = 375;
    const boxH = 234;
    const mapped = naturalToContainerPercent(natural.x, natural.y, natW, natH, boxW, boxH, 'cover');
    const rendered = getRenderedImageBox(natW, natH, boxW, boxH, 'cover')!;
    const expectedPxY = rendered.offsetY + 0.6 * rendered.height;
    assert.ok(Math.abs((mapped.y / 100) * boxH - expectedPxY) < 0.05);
  });

  it('marks pins outside cropped cover area as hidden', () => {
    // Portrait 4:5 image inside wide 2:1 frame crops top 10% and bottom 10% heavily
    const topEdge = naturalToContainerPercent(50, 2, 800, 1000, 1000, 500, 'cover');
    assert.equal(topEdge.visible, false);
  });
});
