// packages/cli/src/viz/crystal.ts

/**
 * Returns JavaScript code (as a string) that implements the crystal canvas rendering.
 * The code defines a global `renderCrystal(state)` function called by the SSE handler.
 *
 * 5 stages:
 *   0 (init):     dashed gray circle, slow pulse
 *   1 (@future):  solid circle with green vertices (one per guarantee), green glow
 *   2 (@shape):   hexagon, blue module rects inside
 *   3 (@flow):    orange connection lines between rects, animated dots
 *   4 (complete): crystalline hexagon, purple glow, particle burst on first render
 */
export function generateCrystalJS(): string {
  return `
    // --- Crystal Canvas Rendering ---
    (function() {
      const canvas = document.getElementById('crystal-canvas');
      const ctx = canvas.getContext('2d');
      const W = 240, H = 240;
      const CX = W / 2, CY = H / 2;

      let animFrame = null;
      let lastStage = -1;
      let tick = 0;
      let completeBurstDone = false;
      let particles = [];

      // Color tokens
      const COL_GRAY = '#4a4e5c';
      const COL_FUTURE = '#3ecf8e';
      const COL_SHAPE = '#6cb6ff';
      const COL_FLOW = '#e09956';
      const COL_IMPL = '#9d8aff';

      // Current state cache
      let crystalState = null;

      function renderCrystalFrame() {
        tick++;
        ctx.clearRect(0, 0, W, H);

        if (!crystalState) {
          drawStage0();
        } else {
          const stage = crystalState.stage;
          if (stage === 0) drawStage0();
          else if (stage === 1) drawStage1();
          else if (stage === 2) drawStage2();
          else if (stage === 3) drawStage3();
          else if (stage >= 4) drawStage4();
        }

        animFrame = requestAnimationFrame(renderCrystalFrame);
      }

      // Stage 0: dashed gray circle, slow pulse
      function drawStage0() {
        const pulse = 0.85 + 0.15 * Math.sin(tick * 0.02);
        const r = 60 * pulse;
        ctx.save();
        ctx.setLineDash([6, 6]);
        ctx.strokeStyle = COL_GRAY;
        ctx.lineWidth = 2;
        ctx.globalAlpha = 0.6 + 0.2 * Math.sin(tick * 0.015);
        ctx.beginPath();
        ctx.arc(CX, CY, r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Stage 1: solid circle with green vertices
      function drawStage1() {
        const nVerts = crystalState.levels.future.guarantees.length || 3;
        const r = 65;

        // Glow
        ctx.save();
        const glow = ctx.createRadialGradient(CX, CY, r * 0.5, CX, CY, r * 1.6);
        glow.addColorStop(0, 'rgba(62, 207, 142, 0.15)');
        glow.addColorStop(1, 'rgba(62, 207, 142, 0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(CX, CY, r * 1.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        // Circle
        ctx.save();
        ctx.strokeStyle = COL_FUTURE;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(CX, CY, r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();

        // Vertices
        for (let i = 0; i < nVerts; i++) {
          const angle = (i / nVerts) * Math.PI * 2 - Math.PI / 2;
          const pulse = 1 + 0.15 * Math.sin(tick * 0.03 + i * 1.2);
          const vr = 5 * pulse;
          const vx = CX + Math.cos(angle) * r;
          const vy = CY + Math.sin(angle) * r;
          ctx.save();
          ctx.fillStyle = COL_FUTURE;
          ctx.shadowColor = COL_FUTURE;
          ctx.shadowBlur = 8;
          ctx.beginPath();
          ctx.arc(vx, vy, vr, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }

      // Stage 2: hexagon with blue module rects
      function drawStage2() {
        const nMods = crystalState.levels.shape.modules.length || 1;
        const r = 75;

        // Glow
        ctx.save();
        const glow = ctx.createRadialGradient(CX, CY, r * 0.4, CX, CY, r * 1.5);
        glow.addColorStop(0, 'rgba(108, 182, 255, 0.12)');
        glow.addColorStop(1, 'rgba(108, 182, 255, 0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(CX, CY, r * 1.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        // Hexagon
        drawPolygon(CX, CY, r, 6, COL_SHAPE, 2);

        // Module rects inside
        const modR = r * 0.5;
        for (let i = 0; i < nMods; i++) {
          const angle = (i / nMods) * Math.PI * 2 - Math.PI / 2;
          const mx = CX + Math.cos(angle) * modR;
          const my = CY + Math.sin(angle) * modR;
          const rw = 20, rh = 14;
          ctx.save();
          ctx.fillStyle = 'rgba(108, 182, 255, 0.2)';
          ctx.strokeStyle = COL_SHAPE;
          ctx.lineWidth = 1.5;
          roundRect(ctx, mx - rw / 2, my - rh / 2, rw, rh, 3);
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }

        // Keep green vertices from stage 1
        const nVerts = crystalState.levels.future.guarantees.length || 3;
        for (let i = 0; i < nVerts; i++) {
          const angle = (i / nVerts) * Math.PI * 2 - Math.PI / 2;
          const vx = CX + Math.cos(angle) * r;
          const vy = CY + Math.sin(angle) * r;
          ctx.save();
          ctx.fillStyle = COL_FUTURE;
          ctx.beginPath();
          ctx.arc(vx, vy, 4, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }

      // Stage 3: orange connection lines + animated dots
      function drawStage3() {
        const nMods = crystalState.levels.shape.modules.length || 1;
        const r = 75;

        // Glow
        ctx.save();
        const glow = ctx.createRadialGradient(CX, CY, r * 0.3, CX, CY, r * 1.5);
        glow.addColorStop(0, 'rgba(224, 153, 86, 0.1)');
        glow.addColorStop(1, 'rgba(224, 153, 86, 0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(CX, CY, r * 1.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        // Hexagon
        drawPolygon(CX, CY, r, 6, COL_SHAPE, 2);

        // Module positions
        const modPositions = [];
        const modR = r * 0.5;
        for (let i = 0; i < nMods; i++) {
          const angle = (i / nMods) * Math.PI * 2 - Math.PI / 2;
          modPositions.push({
            x: CX + Math.cos(angle) * modR,
            y: CY + Math.sin(angle) * modR,
          });
        }

        // Connection lines between adjacent modules
        for (let i = 0; i < modPositions.length; i++) {
          const from = modPositions[i];
          const to = modPositions[(i + 1) % modPositions.length];
          ctx.save();
          ctx.strokeStyle = COL_FLOW;
          ctx.lineWidth = 1.5;
          ctx.globalAlpha = 0.7;
          ctx.beginPath();
          ctx.moveTo(from.x, from.y);
          ctx.lineTo(to.x, to.y);
          ctx.stroke();
          ctx.restore();

          // Animated dot
          const t = ((tick * 0.008 + i * 0.3) % 1);
          const dx = from.x + (to.x - from.x) * t;
          const dy = from.y + (to.y - from.y) * t;
          ctx.save();
          ctx.fillStyle = COL_FLOW;
          ctx.shadowColor = COL_FLOW;
          ctx.shadowBlur = 6;
          ctx.beginPath();
          ctx.arc(dx, dy, 3, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }

        // Module rects
        for (const pos of modPositions) {
          const rw = 20, rh = 14;
          ctx.save();
          ctx.fillStyle = 'rgba(108, 182, 255, 0.25)';
          ctx.strokeStyle = COL_SHAPE;
          ctx.lineWidth = 1.5;
          roundRect(ctx, pos.x - rw / 2, pos.y - rh / 2, rw, rh, 3);
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }

        // Green vertices
        const nVerts = crystalState.levels.future.guarantees.length || 3;
        for (let i = 0; i < nVerts; i++) {
          const angle = (i / nVerts) * Math.PI * 2 - Math.PI / 2;
          const vx = CX + Math.cos(angle) * r;
          const vy = CY + Math.sin(angle) * r;
          ctx.save();
          ctx.fillStyle = COL_FUTURE;
          ctx.beginPath();
          ctx.arc(vx, vy, 4, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }

      // Stage 4: crystalline hexagon, purple glow, particle burst
      function drawStage4() {
        const r = 80;

        // Purple glow
        ctx.save();
        const glow = ctx.createRadialGradient(CX, CY, r * 0.3, CX, CY, r * 1.8);
        glow.addColorStop(0, 'rgba(157, 138, 255, 0.18)');
        glow.addColorStop(0.5, 'rgba(157, 138, 255, 0.06)');
        glow.addColorStop(1, 'rgba(157, 138, 255, 0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(CX, CY, r * 1.8, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        // Outer hexagon
        drawPolygon(CX, CY, r, 6, COL_IMPL, 2.5);

        // Inner polygon (diamond)
        drawPolygon(CX, CY, r * 0.45, 4, COL_IMPL, 1.5);

        // Facet lines connecting inner to outer
        for (let i = 0; i < 6; i++) {
          const outerAngle = (i / 6) * Math.PI * 2 - Math.PI / 2;
          const innerAngle = ((i % 4) / 4) * Math.PI * 2 - Math.PI / 2;
          const ox = CX + Math.cos(outerAngle) * r;
          const oy = CY + Math.sin(outerAngle) * r;
          const ix = CX + Math.cos(innerAngle) * r * 0.45;
          const iy = CY + Math.sin(innerAngle) * r * 0.45;
          ctx.save();
          ctx.strokeStyle = COL_IMPL;
          ctx.globalAlpha = 0.3;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(ox, oy);
          ctx.lineTo(ix, iy);
          ctx.stroke();
          ctx.restore();
        }

        // Green vertices
        const nVerts = crystalState.levels.future.guarantees.length || 3;
        for (let i = 0; i < nVerts; i++) {
          const angle = (i / nVerts) * Math.PI * 2 - Math.PI / 2;
          const vx = CX + Math.cos(angle) * r;
          const vy = CY + Math.sin(angle) * r;
          ctx.save();
          ctx.fillStyle = COL_FUTURE;
          ctx.beginPath();
          ctx.arc(vx, vy, 4, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }

        // Particle burst on first complete render
        if (!completeBurstDone) {
          completeBurstDone = true;
          for (let i = 0; i < 24; i++) {
            const angle = (i / 24) * Math.PI * 2;
            particles.push({
              x: CX, y: CY,
              vx: Math.cos(angle) * (1.5 + Math.random() * 2),
              vy: Math.sin(angle) * (1.5 + Math.random() * 2),
              life: 60 + Math.random() * 30,
              maxLife: 60 + Math.random() * 30,
              color: [COL_FUTURE, COL_SHAPE, COL_FLOW, COL_IMPL][i % 4],
            });
          }
        }

        // Draw and update particles
        for (let i = particles.length - 1; i >= 0; i--) {
          const p = particles[i];
          p.x += p.vx;
          p.y += p.vy;
          p.vx *= 0.97;
          p.vy *= 0.97;
          p.life--;
          if (p.life <= 0) {
            particles.splice(i, 1);
            continue;
          }
          const alpha = p.life / p.maxLife;
          ctx.save();
          ctx.globalAlpha = alpha * 0.8;
          ctx.fillStyle = p.color;
          ctx.shadowColor = p.color;
          ctx.shadowBlur = 4;
          ctx.beginPath();
          ctx.arc(p.x, p.y, 2.5 * alpha, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }

      // Helpers
      function drawPolygon(cx, cy, r, sides, color, lineWidth) {
        ctx.save();
        ctx.strokeStyle = color;
        ctx.lineWidth = lineWidth;
        ctx.beginPath();
        for (let i = 0; i <= sides; i++) {
          const angle = (i / sides) * Math.PI * 2 - Math.PI / 2;
          const x = cx + Math.cos(angle) * r;
          const y = cy + Math.sin(angle) * r;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.closePath();
        ctx.stroke();
        ctx.restore();
      }

      function roundRect(ctx, x, y, w, h, r) {
        ctx.beginPath();
        ctx.moveTo(x + r, y);
        ctx.lineTo(x + w - r, y);
        ctx.quadraticCurveTo(x + w, y, x + w, y + r);
        ctx.lineTo(x + w, y + h - r);
        ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
        ctx.lineTo(x + r, y + h);
        ctx.quadraticCurveTo(x, y + h, x, y + h - r);
        ctx.lineTo(x, y + r);
        ctx.quadraticCurveTo(x, y, x + r, y);
        ctx.closePath();
      }

      // Global render entry point
      window.renderCrystal = function(state) {
        crystalState = state;
        // Reset burst flag if stage went backwards
        if (state.stage < 4) {
          completeBurstDone = false;
          particles = [];
        }
        // Start animation loop if not running
        if (!animFrame) {
          renderCrystalFrame();
        }
      };
    })();
  `;
}
