// packages/cli/src/viz/page.ts

import { generateCrystalJS } from './crystal.js';
import { generateGraphJS } from './graph.js';

/**
 * Generates the complete self-contained HTML dashboard page.
 * All CSS, JS, and SVG are inline — no external dependencies except Google Fonts CDN.
 */
export function generateDashboardHTML(): string {
  const crystalJS = generateCrystalJS();
  const graphJS = generateGraphJS();

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Retro — Building Backwards</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500&display=swap" rel="stylesheet" />
  <style>
    *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }

    :root {
      --bg-primary: #131418;
      --bg-card: #1d1f25;
      --border: #282a32;
      --text-primary: #ededed;
      --text-secondary: #8a8d98;
      --future: #3ecf8e;
      --shape: #6cb6ff;
      --flow: #e09956;
      --impl: #9d8aff;
      --error: #ff5050;
      --font-body: 'Inter', system-ui, -apple-system, sans-serif;
      --font-mono: 'JetBrains Mono', 'Fira Code', monospace;
    }

    body {
      font-family: var(--font-body);
      background: var(--bg-primary);
      color: var(--text-primary);
      min-height: 100vh;
      overflow: hidden;
    }

    /* --- Layout --- */
    .dashboard {
      display: grid;
      grid-template-columns: 280px 1fr;
      height: 100vh;
      gap: 0;
    }

    .left-col {
      display: flex;
      flex-direction: column;
      gap: 16px;
      padding: 24px 20px;
      border-right: 1px solid var(--border);
      overflow-y: auto;
    }

    .right-col {
      padding: 24px;
      overflow: auto;
      display: flex;
      flex-direction: column;
    }

    /* --- Glass Panels --- */
    .glass-panel {
      background: rgba(29, 31, 37, 0.6);
      backdrop-filter: blur(20px) saturate(1.2);
      -webkit-backdrop-filter: blur(20px) saturate(1.2);
      border: 1px solid rgba(255, 255, 255, 0.06);
      border-radius: 16px;
      box-shadow:
        0 8px 32px rgba(0, 0, 0, 0.3),
        inset 0 1px 0 rgba(255, 255, 255, 0.04);
      padding: 20px;
    }

    /* --- Glass Pill --- */
    .glass-pill {
      background: rgba(62, 207, 142, 0.1);
      backdrop-filter: blur(12px);
      -webkit-backdrop-filter: blur(12px);
      border: 1px solid rgba(62, 207, 142, 0.15);
      border-radius: 999px;
      padding: 10px 20px;
      text-align: center;
      font-size: 13px;
      font-weight: 500;
      transition: background 300ms, border-color 300ms, color 300ms;
      color: var(--future);
    }
    .glass-pill.error {
      background: rgba(255, 80, 80, 0.1);
      border-color: rgba(255, 80, 80, 0.15);
      color: var(--error);
    }

    /* --- Glass Tooltip --- */
    .glass-tooltip {
      background: rgba(19, 20, 24, 0.85);
      backdrop-filter: blur(16px);
      -webkit-backdrop-filter: blur(16px);
      border: 1px solid rgba(255, 255, 255, 0.08);
      border-radius: 12px;
      padding: 12px 16px;
      font-size: 12px;
      color: var(--text-primary);
      position: absolute;
      pointer-events: none;
      opacity: 0;
      transition: opacity 200ms;
      z-index: 100;
      max-width: 280px;
      line-height: 1.5;
    }
    .glass-tooltip.visible {
      opacity: 1;
    }
    .glass-tooltip .tt-label {
      font-weight: 600;
      margin-bottom: 4px;
    }
    .glass-tooltip .tt-prop {
      color: var(--text-secondary);
      font-family: var(--font-mono);
      font-size: 11px;
    }

    /* --- Header --- */
    .header {
      display: flex;
      align-items: center;
      gap: 10px;
      margin-bottom: 4px;
    }
    .header h1 {
      font-size: 14px;
      font-weight: 700;
      letter-spacing: -0.3px;
      color: var(--text-primary);
    }
    .header .system-name {
      font-family: var(--font-mono);
      font-size: 12px;
      color: var(--text-secondary);
      background: rgba(255,255,255,0.04);
      padding: 2px 8px;
      border-radius: 6px;
    }

    /* --- Crystal Container --- */
    .crystal-container {
      display: flex;
      align-items: center;
      justify-content: center;
      min-height: 260px;
    }
    .crystal-container canvas {
      display: block;
    }

    /* --- Progress Bars --- */
    .progress-section {
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .progress-section h3 {
      font-size: 11px;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 0.8px;
      color: var(--text-secondary);
    }
    .progress-bar-row {
      display: flex;
      align-items: center;
      gap: 10px;
    }
    .progress-label {
      font-family: var(--font-mono);
      font-size: 12px;
      font-weight: 500;
      width: 62px;
      color: var(--text-secondary);
    }
    .progress-track {
      flex: 1;
      height: 8px;
      background: rgba(255, 255, 255, 0.04);
      border-radius: 4px;
      overflow: hidden;
    }
    .progress-fill {
      height: 100%;
      border-radius: 4px;
      width: 0%;
      transition: width 600ms cubic-bezier(0.22, 1, 0.36, 1), background 300ms;
    }
    .progress-fill.future { background: var(--future); }
    .progress-fill.shape { background: var(--shape); }
    .progress-fill.flow { background: var(--flow); }
    .progress-fill.impl { background: var(--impl); }
    .progress-check {
      font-size: 14px;
      width: 18px;
      text-align: center;
      opacity: 0;
      transition: opacity 300ms;
    }
    .progress-check.visible {
      opacity: 1;
    }

    /* --- Graph Container --- */
    .graph-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 16px;
    }
    .graph-header h2 {
      font-size: 13px;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 0.8px;
      color: var(--text-secondary);
    }
    .graph-container {
      flex: 1;
      position: relative;
      min-height: 400px;
    }
    .graph-container svg {
      width: 100%;
      height: 100%;
      position: absolute;
      top: 0;
      left: 0;
    }

    /* --- SVG graph node animations --- */
    .graph-node {
      opacity: 0;
      transform: scale(0.7);
      transition: opacity 500ms cubic-bezier(0.22, 1, 0.36, 1),
                  transform 500ms cubic-bezier(0.22, 1, 0.36, 1);
    }
    .graph-node.visible {
      opacity: 1;
      transform: scale(1);
    }
    .graph-edge {
      opacity: 0;
      transition: opacity 500ms 200ms;
    }
    .graph-edge.visible {
      opacity: 1;
    }

    /* --- Stage label --- */
    .stage-label {
      font-size: 11px;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 1px;
      color: var(--text-secondary);
      text-align: center;
      margin-top: 4px;
    }

    /* --- Disconnected banner --- */
    .disconnected-banner {
      display: none;
      background: rgba(255, 80, 80, 0.1);
      border: 1px solid rgba(255, 80, 80, 0.2);
      border-radius: 8px;
      padding: 8px 16px;
      font-size: 12px;
      color: var(--error);
      text-align: center;
    }
    .disconnected-banner.visible {
      display: block;
    }

    /* --- Error banner --- */
    .error-banner {
      display: none;
      background: rgba(255, 80, 80, 0.1);
      border: 1px solid rgba(255, 80, 80, 0.2);
      border-radius: 8px;
      padding: 12px 16px;
      margin: 8px 16px;
      font-family: 'JetBrains Mono', monospace;
      font-size: 11px;
      color: var(--error);
      white-space: pre-wrap;
    }
    .error-banner.visible {
      display: block;
    }
  </style>
</head>
<body>
  <div class="dashboard">
    <div class="left-col">
      <div class="header">
        <h1>Retro</h1>
        <span class="system-name" id="system-name">--</span>
      </div>

      <div class="disconnected-banner" id="disconnected-banner">
        Reconnecting...
      </div>

      <div class="error-banner" id="error-banner"></div>

      <div class="glass-panel crystal-container" id="crystal-container">
        <canvas id="crystal-canvas" width="240" height="240"></canvas>
      </div>

      <div class="stage-label" id="stage-label">Waiting...</div>

      <div class="glass-panel progress-section">
        <h3>Levels</h3>
        <div class="progress-bar-row">
          <span class="progress-label" style="color: var(--future);">@future</span>
          <div class="progress-track"><div class="progress-fill future" id="bar-future"></div></div>
          <span class="progress-check" id="check-future">&#10003;</span>
        </div>
        <div class="progress-bar-row">
          <span class="progress-label" style="color: var(--shape);">@shape</span>
          <div class="progress-track"><div class="progress-fill shape" id="bar-shape"></div></div>
          <span class="progress-check" id="check-shape">&#10003;</span>
        </div>
        <div class="progress-bar-row">
          <span class="progress-label" style="color: var(--flow);">@flow</span>
          <div class="progress-track"><div class="progress-fill flow" id="bar-flow"></div></div>
          <span class="progress-check" id="check-flow">&#10003;</span>
        </div>
        <div class="progress-bar-row">
          <span class="progress-label" style="color: var(--impl);">@impl</span>
          <div class="progress-track"><div class="progress-fill impl" id="bar-impl"></div></div>
          <span class="progress-check" id="check-impl">&#10003;</span>
        </div>
      </div>

      <div class="glass-pill" id="validation-pill">
        &#10003; 0 errors &middot; 0 warnings
      </div>
    </div>

    <div class="right-col">
      <div class="graph-header">
        <h2>Architecture Graph</h2>
      </div>
      <div class="glass-panel graph-container" id="graph-container">
        <svg id="graph-svg" xmlns="http://www.w3.org/2000/svg"></svg>
      </div>
      <div class="glass-tooltip" id="tooltip"></div>
    </div>
  </div>

  <script>
    // --- SSE Client ---
    let prevState = null;
    let evtSource = null;

    function connectSSE() {
      evtSource = new EventSource('/state');

      evtSource.addEventListener('state', function(e) {
        document.getElementById('disconnected-banner').classList.remove('visible');
        document.getElementById('error-banner').classList.remove('visible');
        try {
          const state = JSON.parse(e.data);
          handleStateUpdate(state);
          prevState = state;
        } catch (err) {
          console.error('Failed to parse state:', err);
        }
      });

      evtSource.addEventListener('error', function(e) {
        try {
          const err = JSON.parse(e.data);
          if (err.type === 'parse_error') {
            const banner = document.getElementById('error-banner');
            const msg = err.errors.map(function(e) { return 'Line ' + e.line + ':' + e.column + ' — ' + e.message; }).join('\\n');
            banner.textContent = 'PARSE ERROR: ' + msg;
            banner.classList.add('visible');
          }
        } catch (parseErr) {
          console.error('Failed to parse error event:', parseErr);
        }
      });

      evtSource.onerror = function() {
        document.getElementById('disconnected-banner').classList.add('visible');
        evtSource.close();
        // Reconnect after 2 seconds
        setTimeout(connectSSE, 2000);
      };
    }

    connectSSE();

    // --- State Update Handler ---
    const STAGE_LABELS = ['Waiting for @future...', '@future defined', '@shape defined', '@flow defined', 'Complete'];

    function handleStateUpdate(state) {
      // System name
      document.getElementById('system-name').textContent = state.system;

      // Stage label
      document.getElementById('stage-label').textContent = STAGE_LABELS[state.stage] || 'Unknown';

      // Progress bars
      updateProgressBar('future', state.levels.future.filled);
      updateProgressBar('shape', state.levels.shape.filled);
      updateProgressBar('flow', state.levels.flow.filled);
      updateProgressBar('impl', state.levels.impl.filled);

      // Validation pill
      updateValidationPill(state.validation);

      // Crystal
      renderCrystal(state);

      // Graph
      renderGraph(state);
    }

    function updateProgressBar(level, filled) {
      const bar = document.getElementById('bar-' + level);
      const check = document.getElementById('check-' + level);
      bar.style.width = filled ? '100%' : '0%';
      if (filled) {
        check.classList.add('visible');
        check.style.color = getComputedStyle(document.documentElement).getPropertyValue('--' + level);
      } else {
        check.classList.remove('visible');
      }
    }

    function updateValidationPill(validation) {
      const pill = document.getElementById('validation-pill');
      const hasErrors = validation.errors > 0;
      pill.className = 'glass-pill' + (hasErrors ? ' error' : '');
      const icon = hasErrors ? '\u2717' : '\u2713';
      pill.textContent = icon + ' ' + validation.errors + ' error' + (validation.errors !== 1 ? 's' : '') +
        ' \u00b7 ' + validation.warnings + ' warning' + (validation.warnings !== 1 ? 's' : '');
    }

    // --- Crystal rendering (injected) ---
    ${crystalJS}

    // --- Graph rendering (injected) ---
    ${graphJS}
  </script>
</body>
</html>`;
}
