/**
 * @fileoverview Procedural deterministic sample scene renderer (Orbital Neon, Cyber Plasma, 3D Cube).
 */
(() => {
  'use strict';

  const AM = window.AsciiMagic;

  /** Draw deterministic built-in demo artwork into `AM.dom.demoCanvas` at `timeSec`. */
  function drawDemoScene(timeSec) {
    const { demoCanvas, dctx } = AM.dom;
    const { state } = AM;
    const w = demoCanvas.width, h = demoCanvas.height;
    dctx.fillStyle = '#000';
    dctx.fillRect(0, 0, w, h);

    if (state.demoScene === 'orbs') {
      const t = timeSec * 1.4;
      const cols = ['#ff4d6d', '#ffd23f', '#3ee6c1'];
      cols.forEach((c, i) => {
        const cx = w / 2 + Math.cos(t + i * 2.094) * (w * 0.27);
        const cy = h / 2 + Math.sin(t * 1.3 + i * 2.094) * (h * 0.23);
        const r = h * 0.26;
        const grad = dctx.createRadialGradient(cx, cy, r * 0.1, cx, cy, r);
        grad.addColorStop(0, '#ffffff');
        grad.addColorStop(0.35, c);
        grad.addColorStop(1, 'rgba(0,0,0,0)');
        dctx.globalCompositeOperation = 'lighter';
        dctx.fillStyle = grad;
        dctx.beginPath();
        dctx.arc(cx, cy, r, 0, Math.PI * 2);
        dctx.fill();
      });
      dctx.globalCompositeOperation = 'source-over';
    } else if (state.demoScene === 'plasma') {
      const t = timeSec * 1.8;
      for (let i = 0; i < 6; i++) {
        const x = w * (0.5 + 0.38 * Math.sin(t * 0.7 + i * 1.1));
        const y = h * (0.5 + 0.35 * Math.cos(t * 0.9 + i * 1.5));
        const r = h * (0.28 + 0.08 * Math.sin(t + i));
        const hue = (i * 55 + timeSec * 45) % 360;
        const grad = dctx.createRadialGradient(x, y, 4, x, y, r);
        grad.addColorStop(0, `hsla(${hue}, 100%, 70%, 0.95)`);
        grad.addColorStop(1, 'rgba(0,0,0,0)');
        dctx.globalCompositeOperation = 'lighter';
        dctx.fillStyle = grad;
        dctx.beginPath();
        dctx.arc(x, y, r, 0, Math.PI * 2);
        dctx.fill();
      }
      dctx.globalCompositeOperation = 'source-over';
    } else {
      const t = timeSec * 1.25;
      const pts = [
        [-1,-1,-1],[1,-1,-1],[1,1,-1],[-1,1,-1],
        [-1,-1, 1],[1,-1, 1],[1,1, 1],[-1,1, 1]
      ];
      const edges = [[0,1],[1,2],[2,3],[3,0],[4,5],[5,6],[6,7],[7,4],[0,4],[1,5],[2,6],[3,7]];
      const cosY = Math.cos(t), sinY = Math.sin(t);
      const cosX = Math.cos(t * 0.65), sinX = Math.sin(t * 0.65);

      const proj = pts.map(([x, y, z]) => {
        const x1 = x * cosY - z * sinY;
        const z1 = x * sinY + z * cosY;
        const y2 = y * cosX - z1 * sinX;
        const z2 = y * sinX + z1 * cosX;
        const d = 3.2 / (3.8 - z2);
        return [w / 2 + x1 * d * h * 0.34, h / 2 + y2 * d * h * 0.34];
      });

      const bgGrad = dctx.createRadialGradient(w / 2, h / 2, 10, w / 2, h / 2, h * 0.52);
      bgGrad.addColorStop(0, 'rgba(124,108,255,0.45)');
      bgGrad.addColorStop(1, 'rgba(0,0,0,0)');
      dctx.fillStyle = bgGrad;
      dctx.fillRect(0, 0, w, h);

      dctx.lineWidth = 10;
      dctx.lineCap = 'round';
      edges.forEach(([a, b], idx) => {
        dctx.strokeStyle = idx % 2 === 0 ? '#22d3ee' : '#f472b6';
        dctx.beginPath();
        dctx.moveTo(proj[a][0], proj[a][1]);
        dctx.lineTo(proj[b][0], proj[b][1]);
        dctx.stroke();
      });
    }
  }

  AM.engine.drawDemoScene = drawDemoScene;
})();
