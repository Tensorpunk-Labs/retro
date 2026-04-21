// packages/cli/src/viz/graph.ts

/**
 * Returns JavaScript code (as a string) that implements the SVG architecture graph rendering.
 * The code defines a global `renderGraph(state)` function called by the SSE handler.
 *
 * Layout:
 *   - Guarantees: top row (green circles)
 *   - Modules: middle row (blue rounded rects)
 *   - serves: edges as dashed green lines from modules to guarantees
 *   - flow typed arrows as solid orange lines between modules with type labels
 *   - @impl indicator at bottom (purple bar)
 *
 * Hover tooltips use the .glass-tooltip element.
 */
export function generateGraphJS(): string {
  return `
    // --- Architecture Graph SVG Rendering ---
    (function() {
      const svgEl = document.getElementById('graph-svg');
      const tooltip = document.getElementById('tooltip');
      const NS = 'http://www.w3.org/2000/svg';

      const COL_FUTURE = '#3ecf8e';
      const COL_SHAPE = '#6cb6ff';
      const COL_FLOW = '#e09956';
      const COL_IMPL = '#9d8aff';
      const COL_TEXT = '#ededed';
      const COL_TEXT_SEC = '#8a8d98';

      let prevNodeIds = new Set();

      window.renderGraph = function(state) {
        // Clear existing SVG content
        while (svgEl.firstChild) svgEl.removeChild(svgEl.firstChild);

        const container = document.getElementById('graph-container');
        const svgW = container.clientWidth || 600;
        const svgH = container.clientHeight || 400;
        svgEl.setAttribute('viewBox', '0 0 ' + svgW + ' ' + svgH);

        const guarantees = state.levels.future.guarantees;
        const modules = state.levels.shape.modules;
        const transitions = state.levels.flow.transitions;
        const implFilled = state.levels.impl.filled;

        // Layout constants
        const GUARANTEE_Y = 50;
        const MODULE_Y = svgH * 0.45;
        const IMPL_Y = svgH - 50;
        const NODE_MARGIN = 40;

        // --- Guarantee positions ---
        const gPositions = {};
        if (guarantees.length > 0) {
          const gSpacing = Math.min((svgW - NODE_MARGIN * 2) / guarantees.length, 160);
          const gStartX = (svgW - gSpacing * (guarantees.length - 1)) / 2;
          guarantees.forEach(function(name, i) {
            gPositions[name] = { x: gStartX + i * gSpacing, y: GUARANTEE_Y };
          });
        }

        // --- Module positions ---
        const mPositions = {};
        if (modules.length > 0) {
          const mSpacing = Math.min((svgW - NODE_MARGIN * 2) / modules.length, 180);
          const mStartX = (svgW - mSpacing * (modules.length - 1)) / 2;
          modules.forEach(function(mod, i) {
            mPositions[mod.name] = { x: mStartX + i * mSpacing, y: MODULE_Y };
          });
        }

        const newNodeIds = new Set();

        // --- Draw serves edges (dashed green lines from modules to guarantees) ---
        modules.forEach(function(mod) {
          if (!mod.serves) return;
          mod.serves.forEach(function(gName) {
            const from = mPositions[mod.name];
            const to = gPositions[gName];
            if (!from || !to) return;
            const edgeId = 'serves-' + mod.name + '-' + gName;
            newNodeIds.add(edgeId);

            const line = document.createElementNS(NS, 'line');
            line.setAttribute('x1', String(from.x));
            line.setAttribute('y1', String(from.y - 22));
            line.setAttribute('x2', String(to.x));
            line.setAttribute('y2', String(to.y + 14));
            line.setAttribute('stroke', COL_FUTURE);
            line.setAttribute('stroke-width', '1.5');
            line.setAttribute('stroke-dasharray', '6 4');
            line.setAttribute('class', 'graph-edge');
            svgEl.appendChild(line);

            requestAnimationFrame(function() {
              line.classList.add('visible');
            });
          });
        });

        // --- Draw flow edges (solid orange arrows between modules) ---
        const flowEdges = [];
        transitions.forEach(function(t) {
          for (var i = 0; i < t.chain.length - 1; i++) {
            var step = t.chain[i];
            var nextStep = t.chain[i + 1];
            if (step.module && nextStep.module && step.module !== nextStep.module) {
              flowEdges.push({
                from: step.module,
                to: nextStep.module,
                type: step.outputType || null,
              });
            }
          }
        });

        // Deduplicate flow edges
        const edgeSet = new Set();
        flowEdges.forEach(function(e) {
          const key = e.from + '->' + e.to + ':' + (e.type || '');
          if (edgeSet.has(key)) return;
          edgeSet.add(key);

          const from = mPositions[e.from];
          const to = mPositions[e.to];
          if (!from || !to) return;

          const edgeId = 'flow-' + key;
          newNodeIds.add(edgeId);

          // Arrow line
          const line = document.createElementNS(NS, 'line');
          line.setAttribute('x1', String(from.x));
          line.setAttribute('y1', String(from.y + 22));
          line.setAttribute('x2', String(to.x));
          line.setAttribute('y2', String(to.y + 22));
          line.setAttribute('stroke', COL_FLOW);
          line.setAttribute('stroke-width', '2');
          line.setAttribute('class', 'graph-edge');
          svgEl.appendChild(line);

          // Arrowhead
          var dx = to.x - from.x;
          var dy = 0;
          var len = Math.abs(dx);
          if (len > 0) {
            var normX = dx / len;
            var ax = to.x - normX * 18;
            var ay = to.y + 22;
            var arrow = document.createElementNS(NS, 'polygon');
            var p1 = to.x + ',' + (to.y + 22);
            var p2 = (ax - 5) + ',' + (ay - 5);
            var p3 = (ax - 5) + ',' + (ay + 5);
            arrow.setAttribute('points', p1 + ' ' + p2 + ' ' + p3);
            arrow.setAttribute('fill', COL_FLOW);
            arrow.setAttribute('class', 'graph-edge');
            svgEl.appendChild(arrow);
            requestAnimationFrame(function() { arrow.classList.add('visible'); });
          }

          // Type label
          if (e.type) {
            var midX = (from.x + to.x) / 2;
            var midY = from.y + 38;
            var label = document.createElementNS(NS, 'text');
            label.setAttribute('x', String(midX));
            label.setAttribute('y', String(midY));
            label.setAttribute('text-anchor', 'middle');
            label.setAttribute('font-family', "'JetBrains Mono', monospace");
            label.setAttribute('font-size', '10');
            label.setAttribute('fill', COL_FLOW);
            label.setAttribute('class', 'graph-edge');
            label.textContent = e.type;
            svgEl.appendChild(label);
            requestAnimationFrame(function() { label.classList.add('visible'); });
          }

          requestAnimationFrame(function() {
            line.classList.add('visible');
          });
        });

        // --- Draw guarantee nodes (green circles) ---
        guarantees.forEach(function(name) {
          var pos = gPositions[name];
          var nodeId = 'g-' + name;
          newNodeIds.add(nodeId);

          var g = document.createElementNS(NS, 'g');
          g.setAttribute('class', 'graph-node');
          g.setAttribute('data-node-id', nodeId);

          var circle = document.createElementNS(NS, 'circle');
          circle.setAttribute('cx', String(pos.x));
          circle.setAttribute('cy', String(pos.y));
          circle.setAttribute('r', '12');
          circle.setAttribute('fill', 'rgba(62, 207, 142, 0.15)');
          circle.setAttribute('stroke', COL_FUTURE);
          circle.setAttribute('stroke-width', '2');
          g.appendChild(circle);

          var text = document.createElementNS(NS, 'text');
          text.setAttribute('x', String(pos.x));
          text.setAttribute('y', String(pos.y + 28));
          text.setAttribute('text-anchor', 'middle');
          text.setAttribute('font-family', "'Inter', sans-serif");
          text.setAttribute('font-size', '11');
          text.setAttribute('font-weight', '500');
          text.setAttribute('fill', COL_TEXT);
          text.textContent = name;
          g.appendChild(text);

          svgEl.appendChild(g);
          requestAnimationFrame(function() { g.classList.add('visible'); });
        });

        // --- Draw module nodes (blue rounded rects) ---
        modules.forEach(function(mod) {
          var pos = mPositions[mod.name];
          var nodeId = 'm-' + mod.name;
          newNodeIds.add(nodeId);

          var g = document.createElementNS(NS, 'g');
          g.setAttribute('class', 'graph-node');
          g.setAttribute('data-node-id', nodeId);
          g.style.cursor = 'pointer';

          var rectW = 120, rectH = 40;
          var rect = document.createElementNS(NS, 'rect');
          rect.setAttribute('x', String(pos.x - rectW / 2));
          rect.setAttribute('y', String(pos.y - rectH / 2));
          rect.setAttribute('width', String(rectW));
          rect.setAttribute('height', String(rectH));
          rect.setAttribute('rx', '8');
          rect.setAttribute('fill', 'rgba(108, 182, 255, 0.1)');
          rect.setAttribute('stroke', COL_SHAPE);
          rect.setAttribute('stroke-width', '1.5');
          g.appendChild(rect);

          var text = document.createElementNS(NS, 'text');
          text.setAttribute('x', String(pos.x));
          text.setAttribute('y', String(pos.y + 4));
          text.setAttribute('text-anchor', 'middle');
          text.setAttribute('font-family', "'Inter', sans-serif");
          text.setAttribute('font-size', '12');
          text.setAttribute('font-weight', '600');
          text.setAttribute('fill', COL_TEXT);
          text.textContent = mod.name;
          g.appendChild(text);

          // Version badge
          if (mod.activeVersion) {
            var badge = document.createElementNS(NS, 'text');
            badge.setAttribute('x', String(pos.x));
            badge.setAttribute('y', String(pos.y + 16));
            badge.setAttribute('text-anchor', 'middle');
            badge.setAttribute('font-family', "'JetBrains Mono', monospace");
            badge.setAttribute('font-size', '9');
            badge.setAttribute('fill', COL_TEXT_SEC);
            badge.textContent = mod.activeVersion;
            g.appendChild(badge);
          }

          // Hover tooltip
          g.addEventListener('mouseenter', function(e) {
            var lines = [];
            lines.push('<div class="tt-label">' + mod.name + '</div>');
            if (mod.serves.length) lines.push('<div class="tt-prop">serves: [' + mod.serves.join(', ') + ']</div>');
            if (mod.accepts.length) lines.push('<div class="tt-prop">accepts: [' + mod.accepts.join(', ') + ']</div>');
            if (mod.emits.length) lines.push('<div class="tt-prop">emits: [' + mod.emits.join(', ') + ']</div>');
            if (mod.activeVersion) lines.push('<div class="tt-prop">version: ' + mod.activeVersion + '</div>');
            tooltip.innerHTML = lines.join('');
            tooltip.classList.add('visible');
            var rect = g.getBoundingClientRect();
            var containerRect = document.getElementById('graph-container').getBoundingClientRect();
            tooltip.style.left = (rect.left - containerRect.left + rect.width / 2 - 60) + 'px';
            tooltip.style.top = (rect.top - containerRect.top - tooltip.offsetHeight - 8) + 'px';
          });
          g.addEventListener('mouseleave', function() {
            tooltip.classList.remove('visible');
          });

          svgEl.appendChild(g);
          requestAnimationFrame(function() { g.classList.add('visible'); });
        });

        // --- @impl indicator bar at bottom ---
        if (implFilled) {
          var implId = 'impl-bar';
          newNodeIds.add(implId);

          var barW = Math.min(svgW * 0.6, 300);
          var barH = 28;
          var barX = (svgW - barW) / 2;

          var g = document.createElementNS(NS, 'g');
          g.setAttribute('class', 'graph-node');

          var rect = document.createElementNS(NS, 'rect');
          rect.setAttribute('x', String(barX));
          rect.setAttribute('y', String(IMPL_Y - barH / 2));
          rect.setAttribute('width', String(barW));
          rect.setAttribute('height', String(barH));
          rect.setAttribute('rx', '6');
          rect.setAttribute('fill', 'rgba(157, 138, 255, 0.12)');
          rect.setAttribute('stroke', COL_IMPL);
          rect.setAttribute('stroke-width', '1.5');
          g.appendChild(rect);

          var text = document.createElementNS(NS, 'text');
          text.setAttribute('x', String(svgW / 2));
          text.setAttribute('y', String(IMPL_Y + 4));
          text.setAttribute('text-anchor', 'middle');
          text.setAttribute('font-family', "'JetBrains Mono', monospace");
          text.setAttribute('font-size', '11');
          text.setAttribute('fill', COL_IMPL);
          var targets = state.levels.impl.targets.join(', ');
          text.textContent = '@impl(' + targets + ') ' + state.levels.impl.lineCount + ' lines';
          g.appendChild(text);

          svgEl.appendChild(g);
          requestAnimationFrame(function() { g.classList.add('visible'); });
        }

        prevNodeIds = newNodeIds;
      };
    })();
  `;
}
