import React, { useEffect, useRef } from 'react';

// All motion follows the same clock. No render loop for an off-screen canvas.
function usePlane(draw, ratio) {
  const el = useRef(null);
  useEffect(() => {
    const canvas = el.current,
      context = canvas.getContext('2d');
    if (!context) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
    let raf = 0,
      active = false,
      last = 0,
      time = 0,
      x = 0,
      y = 0,
      mx = 0,
      my = 0;
    const move = (event) => {
      mx = (event.clientX / window.innerWidth - 0.5) * 2;
      my = (event.clientY / window.innerHeight - 0.5) * 2;
    };
    const run = (stamp) => {
      raf = 0;
      if ((!active && time > 0) || document.hidden) return;
      const dt = Math.min(50, stamp - last);
      if (dt < 21 && !reduce.matches) {
        raf = requestAnimationFrame(run);
        return;
      }
      last = stamp;
      x += (mx - x) * 0.038;
      y += (my - y) * 0.038;
      const still = reduce.matches;
      if (!still && active) time += dt / 1000;
      context.clearRect(0, 0, canvas.width, canvas.height);
      context.save();
      context.scale(canvas.width / 1600, canvas.height / (1600 / ratio));
      draw(context, time, still ? 0 : x, still ? 0 : y);
      context.restore();
      if (!still && active) raf = requestAnimationFrame(run);
    };
    const start = () => {
      cancelAnimationFrame(raf);
      last = performance.now() - 24;
      run(performance.now());
    };
    const fit = () => {
      canvas.width = Math.round(Math.min(2400, canvas.offsetWidth * Math.min(2, devicePixelRatio)));
      canvas.height = Math.round(canvas.width / ratio);
      if (!active) time = 0;
      start();
    };
    const observer = new IntersectionObserver((items) => {
      active = items[0].isIntersecting;
      if (active) fit();
      else cancelAnimationFrame(raf);
    });
    observer.observe(canvas);
    const resize = new ResizeObserver(fit);
    resize.observe(canvas);
    window.addEventListener('pointermove', move, { passive: true });
    document.addEventListener('visibilitychange', start);
    reduce.addEventListener('change', start);
    return () => {
      cancelAnimationFrame(raf);
      resize.disconnect();
      observer.disconnect();
      window.removeEventListener('pointermove', move);
      document.removeEventListener('visibilitychange', start);
      reduce.removeEventListener('change', start);
    };
  }, [draw, ratio]);
  return el;
}

const tau = 2 * Math.PI;
function glow(c, x, y, r, color, power) {
  const g = c.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, color);
  g.addColorStop(1, 'transparent');
  c.fillStyle = g;
  c.globalAlpha = power;
  c.fillRect(x - r, y - r, r * 2, r * 2);
}
function prism(c, t, mx, my) {
  c.globalCompositeOperation = 'lighter';
  // Points and short trails travel along separate cubic light paths.
  const routes = [
    [0, 220, 209, 231, 345, 275, 650, 288],
    [0, 321, 216, 234, 354, 298, 650, 288],
    [0, 280, 164, 230, 355, 310, 650, 288],
    [0, 266, 297, 238, 362, 310, 650, 288],
    [650, 288, 726, 292, 803, 241, 869, 258],
    [651, 288, 705, 285, 826, 309, 901, 302],
    [853, 252, 1050, 233, 1165, 165, 1601, 81],
    [852, 281, 1090, 327, 1335, 81, 1601, 203],
    [873, 285, 1158, 381, 1313, 195, 1601, 253],
    [882, 306, 1167, 321, 1273, 321, 1601, 413],
    [886, 313, 1181, 298, 1309, 545, 1601, 351],
    [880, 294, 1219, 374, 1360, 235, 1601, 97],
  ];
  const colors = [
    '#e5dcff',
    '#9dbdff',
    '#f7d6ff',
    '#c2c5ff',
    '#d4c0ff',
    '#e8f5ff',
    '#b1b8ff',
    '#8bc9ff',
    '#80ebff',
    '#fecff7',
    '#c4aaef',
    '#ffb3b8',
  ];
  for (let j = 0; j < 60; j++) {
    const i = j % routes.length,
      b = routes[i],
      color = colors[i];
    const point = (u) => {
      const v = 1 - u,
        wave = Math.sin(Math.PI * u);
      return [
        b[0] * v ** 3 + 3 * b[2] * u * v * v + 3 * b[4] * u * u * v + b[6] * u ** 3,
        b[1] * v ** 3 +
          3 * b[3] * u * v * v +
          3 * b[5] * u * u * v +
          b[7] * u ** 3 +
          wave * (my * 18 + Math.sin(t + j * 2) * 11 + 5 * Math.cos(j * 13 + t)),
      ];
    };
    const f = (j * 0.671 + t * (i === 4 || i === 5 ? 0.54 : 0.125 + (j % 7) * 0.019)) % 1;
    const a = Math.sin(Math.PI * f);
    c.globalAlpha = 0.09 * a;
    c.strokeStyle = color;
    c.lineWidth = 0.72;
    c.beginPath();
    for (let s = 0; s <= 40; s++) c.lineTo(...point(s / 40));
    c.stroke();
    const [x, y] = point(f);
    glow(c, x, y, 9, color, 0.23 * a);
    c.fillStyle = '#fff';
    c.globalAlpha = 0.93 * a;
    c.beginPath();
    c.arc(x, y, j % 3 === 0 ? 1.6 : 1.05, 0, tau);
    c.fill();
    for (let s = 0; s < 4; s++) {
      c.globalAlpha = (4 - s) * 0.11 * a;
      c.beginPath();
      c.moveTo(...point(Math.max(0, f - 0.013 * s)));
      c.lineTo(...point(Math.max(0, f - 0.013 * (s + 1))));
      c.stroke();
    }
  }
  for (let i = 0; i < 110; i++) {
    const x = 800 + 795 * Math.sin(23 * i + 0.002 * t) + mx * 12;
    const y = 254 + Math.cos(i * 1.73 + t * 0.06) * 202 + my * 9;
    c.globalAlpha = 0.26 + 0.24 * Math.sin(t + i);
    c.fillStyle = '#dedbff';
    c.beginPath();
    c.arc(x, y, i % 5 === 0 ? 1.1 : 0.66, 0, tau);
    c.fill();
  }
  glow(c, 650, 288, 63, '#b8a4ff', 0.28 + 0.15 * Math.sin(t * 1.8));
  glow(c, 850 + mx * 18, 232 + my * 11, 89, '#abd7ff', 0.17 + 0.1 * Math.cos(t * 1.3));
  for (const [x, y, d] of [
    [756, 95, 0],
    [575, 407, 3],
    [950, 388, 1.8],
    [852, 253, 4.5],
  ]) {
    const k = Math.pow(Math.max(0, Math.cos(t * 1.25 + d)), 6);
    glow(c, x, y, 19, '#efdfff', k * 0.58);
    c.strokeStyle = '#fff';
    c.lineWidth = 1.2;
    c.globalAlpha = k * 0.9;
    c.beginPath();
    c.moveTo(x - 16 * k, y);
    c.lineTo(x + 16 * k, y);
    c.moveTo(x, y - 16 * k);
    c.lineTo(x, y + 16 * k);
    c.stroke();
  }
}

function wave(c, t, mx, my) {
  c.globalCompositeOperation = 'lighter';
  for (let j = 0; j <= 78; j++) {
    const a = j / 78,
      z = a - 0.5;
    const grad = c.createLinearGradient(0, 0, 1600, 0);
    grad.addColorStop(0, '#6868ff');
    grad.addColorStop(0.36, '#bca4ff');
    grad.addColorStop(0.64, '#77cdff');
    grad.addColorStop(0.9, '#ff96d5');
    grad.addColorStop(1, '#f48668');
    c.strokeStyle = grad;
    c.lineWidth = j % 8 === 0 ? 1.65 : 0.86;
    c.globalAlpha = 0.12 + 0.23 * Math.pow(Math.sin(a * Math.PI * 3 + t * 0.37), 4);
    c.beginPath();
    for (let x = 0; x <= 1600; x += 5) {
      const u = x / 1600;
      const y =
        174 +
        74 * Math.sin(tau * (u - 0.18) + t * 0.36 + z * 0.82) +
        (121 * z + 12 * my) * Math.cos(t * 0.36 - tau * 1.54 * u + mx * 0.29) +
        30 * Math.sin(u * tau * 2.1 + z * 3.2 - t * 0.34) +
        8 * z * Math.cos(u * 52 + t);
      c.lineTo(x, y);
    }
    c.stroke();
  }
}
export function Prism() {
  const canvas = usePlane(prism, 3);
  return (
    <div className="prism" aria-hidden="true">
      <img src="/prism.png" width="2172" height="724" alt="" fetchPriority="high" />
      <canvas ref={canvas} />
    </div>
  );
}
export function Tide() {
  const canvas = usePlane(wave, 4.55);
  return (
    <div className="tide" aria-hidden="true">
      <canvas ref={canvas} />
    </div>
  );
}

export function Bands() {
  return (
    <div className="bands" aria-hidden="true">
      {Array.from({ length: 92 }, (_, i) => (
        <i key={i} style={{ '--n': i, '--d': (i - 46) ** 2 * 0.00048 + 's' }} />
      ))}
    </div>
  );
}
