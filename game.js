(() => {
  "use strict";

  // ==================== Configuration & Palettes ====================
  const BALLOON_COLORS = [
    { name: "Red", fill: "#ff556b", light: "#ff99a8", dark: "#cc2340" },
    { name: "Orange", fill: "#ff922b", light: "#ffcca0", dark: "#cc5d00" },
    { name: "Yellow", fill: "#ffd43b", light: "#fff1a8", dark: "#cf9900" },
    { name: "Green", fill: "#38d462", light: "#9bf2b1", dark: "#17993d" },
    { name: "Sky Blue", fill: "#33a3ff", light: "#9cd3ff", dark: "#116ec2" },
    { name: "Purple", fill: "#a46bff", light: "#d5bdff", dark: "#6f35cc" },
    { name: "Pink", fill: "#ff6ec7", light: "#ffbae4", dark: "#c73590" },
    { name: "Aqua", fill: "#28d6cb", light: "#9af2ec", dark: "#0f948c" },
  ];

  const SPEED_PRESETS = {
    slow: { label: "Slow", riseMult: 0.72, spawnInterval: 1.05, maxBalloons: 10 },
    normal: { label: "Normal", riseMult: 1.0, spawnInterval: 0.85, maxBalloons: 12 },
    breezy: { label: "Breezy", riseMult: 1.32, spawnInterval: 0.68, maxBalloons: 14 },
  };

  const ARROW_TIP_COLORS = ["#ff556b", "#ff922b", "#38d462", "#33a3ff", "#ff6ec7", "#ffd43b"];
  const STREAK_WINDOW_SEC = 3.8;
  const MAX_MULTIPLIER = 5;
  const PARTY_DURATION_SEC = 60;
  const MIN_AIM_ANGLE = -Math.PI + 0.22; // prevent shooting into the ground
  const MAX_AIM_ANGLE = -0.22;
  const FIRE_COOLDOWN_SEC = 0.14;
  const MAX_ACTIVE_ARROWS = 7;

  // ==================== Storage Helper ====================
  const Storage = {
    key: "balloon_pop_arrow_v1",
    load() {
      try {
        const raw = localStorage.getItem(this.key);
        if (!raw) return {};
        return JSON.parse(raw) || {};
      } catch {
        return {};
      }
    },
    save(data) {
      try {
        localStorage.setItem(this.key, JSON.stringify(data));
      } catch {
        // Ignore storage errors (private mode, quotas)
      }
    },
  };

  // ==================== Synthesized Sound Engine (Web Audio API) ====================
  class SoundEngine {
    constructor(enabled = true) {
      this.enabled = enabled;
      this.ctx = null;
    }

    ensureContext() {
      if (!this.enabled) return null;
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return null;
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === "suspended") {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    }

    setEnabled(val) {
      this.enabled = Boolean(val);
      if (this.enabled) this.ensureContext();
    }

    playClick() {
      const ctx = this.ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.exponentialRampToValueAtTime(760, now + 0.06);
      gain.gain.setValueAtTime(0.11, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.09);
    }

    playShoot() {
      const ctx = this.ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime;

      // Soft bowstring twang
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(240, now);
      osc.frequency.exponentialRampToValueAtTime(110, now + 0.11);
      gain.gain.setValueAtTime(0.12, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.13);

      // Gentle air whoosh (filtered noise burst)
      const bufferSize = Math.floor(ctx.sampleRate * 0.11);
      const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = (Math.random() * 2 - 1) * (1 - i / bufferSize);
      }
      const noise = ctx.createBufferSource();
      noise.buffer = buffer;
      const filter = ctx.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.setValueAtTime(900, now);
      filter.frequency.exponentialRampToValueAtTime(2200, now + 0.09);
      filter.Q.value = 1.4;
      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.1, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
      noise.connect(filter);
      filter.connect(nGain);
      nGain.connect(ctx.destination);
      noise.start(now);
    }

    playPop(multiplier = 1, kind = "normal") {
      const ctx = this.ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime;

      // Bouncy balloon "bloop-pop"
      const popOsc = ctx.createOscillator();
      const popGain = ctx.createGain();
      const baseFreq = 320 + (multiplier - 1) * 55;
      popOsc.type = "sine";
      popOsc.frequency.setValueAtTime(baseFreq * 1.45, now);
      popOsc.frequency.exponentialRampToValueAtTime(baseFreq * 0.35, now + 0.09);
      popGain.gain.setValueAtTime(0.2, now);
      popGain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
      popOsc.connect(popGain);
      popGain.connect(ctx.destination);
      popOsc.start(now);
      popOsc.stop(now + 0.12);

      // Cheerful marimba note rising with combo
      const scale = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5];
      const noteFreq = scale[Math.min(scale.length - 1, Math.max(0, multiplier - 1))];
      const chime = ctx.createOscillator();
      const cGain = ctx.createGain();
      chime.type = "triangle";
      chime.frequency.setValueAtTime(noteFreq, now + 0.015);
      cGain.gain.setValueAtTime(0.001, now);
      cGain.gain.linearRampToValueAtTime(0.14, now + 0.025);
      cGain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
      chime.connect(cGain);
      cGain.connect(ctx.destination);
      chime.start(now + 0.01);
      chime.stop(now + 0.3);

      // Extra sparkle for special balloons
      if (kind === "rainbow") {
        const arp = [659.25, 783.99, 987.77, 1318.51];
        arp.forEach((f, idx) => {
          const o = ctx.createOscillator();
          const g = ctx.createGain();
          o.type = "sine";
          o.frequency.value = f;
          const t = now + idx * 0.045;
          g.gain.setValueAtTime(0.09, t);
          g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
          o.connect(g);
          g.connect(ctx.destination);
          o.start(t);
          o.stop(t + 0.24);
        });
      } else if (kind === "gold") {
        const fanfare = [523.25, 659.25, 783.99, 1046.5, 1318.51];
        fanfare.forEach((f, idx) => {
          const o = ctx.createOscillator();
          const g = ctx.createGain();
          o.type = "triangle";
          o.frequency.value = f;
          const t = now + idx * 0.055;
          g.gain.setValueAtTime(0.11, t);
          g.gain.exponentialRampToValueAtTime(0.001, t + 0.34);
          o.connect(g);
          g.connect(ctx.destination);
          o.start(t);
          o.stop(t + 0.36);
        });
      }
    }

    playMilestone() {
      const ctx = this.ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime;
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((freq, i) => {
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.type = "triangle";
        o.frequency.value = freq;
        const t = now + i * 0.08;
        g.gain.setValueAtTime(0.12, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
        o.connect(g);
        g.connect(ctx.destination);
        o.start(t);
        o.stop(t + 0.37);
      });
    }

    playTick() {
      const ctx = this.ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime;
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = "sine";
      o.frequency.value = 660;
      g.gain.setValueAtTime(0.07, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
      o.connect(g);
      g.connect(ctx.destination);
      o.start(now);
      o.stop(now + 0.07);
    }

    playRoundEnd() {
      const ctx = this.ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime;
      const melody = [
        { f: 523.25, d: 0.14 },
        { f: 659.25, d: 0.14 },
        { f: 783.99, d: 0.14 },
        { f: 1046.5, d: 0.42 },
      ];
      let t = now;
      melody.forEach((n) => {
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.type = "triangle";
        o.frequency.value = n.f;
        g.gain.setValueAtTime(0.13, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + n.d);
        o.connect(g);
        g.connect(ctx.destination);
        o.start(t);
        o.stop(t + n.d + 0.02);
        t += n.d * 0.85;
      });
    }
  }

  // ==================== Optional Color Voice Announcer ====================
  class VoiceAnnouncer {
    constructor(enabled = false) {
      this.enabled = enabled;
      this.lastSpokenAt = 0;
    }

    setEnabled(val) {
      this.enabled = Boolean(val);
      if (!this.enabled && "speechSynthesis" in window) {
        try {
          window.speechSynthesis.cancel();
        } catch {
          // ignore
        }
      }
    }

    say(text) {
      if (!this.enabled || !("speechSynthesis" in window)) return;
      const now = performance.now();
      if (now - this.lastSpokenAt < 550) return;
      this.lastSpokenAt = now;
      try {
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(text);
        utter.rate = 1.05;
        utter.pitch = 1.25;
        utter.volume = 0.85;
        window.speechSynthesis.speak(utter);
      } catch {
        // ignore speech synthesis errors
      }
    }
  }

  // ==================== Math Helpers ====================
  function clamp(val, min, max) {
    return Math.max(min, Math.min(max, val));
  }

  function rand(min, max) {
    return min + Math.random() * (max - min);
  }

  function distPointToSegment(px, py, x1, y1, x2, y2) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const lenSq = dx * dx + dy * dy;
    if (lenSq === 0) return Math.hypot(px - x1, py - y1);
    const t = clamp(((px - x1) * dx + (py - y1) * dy) / lenSq, 0, 1);
    return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
  }

  function drawStarPath(ctx, cx, cy, spikes, outerR, innerR) {
    let rot = -Math.PI / 2;
    const step = Math.PI / spikes;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(rot) * outerR, cy + Math.sin(rot) * outerR);
    for (let i = 0; i < spikes; i++) {
      rot += step;
      ctx.lineTo(cx + Math.cos(rot) * innerR, cy + Math.sin(rot) * innerR);
      rot += step;
      ctx.lineTo(cx + Math.cos(rot) * outerR, cy + Math.sin(rot) * outerR);
    }
    ctx.closePath();
  }

  // ==================== Game Entities ====================
  class Cloud {
    constructor(w, h, anywhere = false) {
      this.scale = rand(0.65, 1.35);
      this.x = anywhere ? rand(-80, w + 80) : -140 * this.scale;
      this.y = rand(h * 0.06, h * 0.42);
      this.speed = rand(10, 26) * (0.7 + this.scale * 0.25);
      this.alpha = rand(0.78, 0.94);
    }

    update(dt, w) {
      this.x += this.speed * dt;
      if (this.x - 120 * this.scale > w) {
        this.x = -140 * this.scale;
      }
    }

    draw(ctx) {
      ctx.save();
      ctx.translate(this.x, this.y);
      ctx.scale(this.scale, this.scale);
      ctx.fillStyle = `rgba(255, 255, 255, ${this.alpha})`;
      ctx.beginPath();
      ctx.arc(-34, 6, 24, 0, Math.PI * 2);
      ctx.arc(-8, -10, 32, 0, Math.PI * 2);
      ctx.arc(24, -4, 27, 0, Math.PI * 2);
      ctx.arc(46, 8, 20, 0, Math.PI * 2);
      ctx.roundRect(-48, 2, 102, 28, 14);
      ctx.fill();
      ctx.restore();
    }
  }

  class Balloon {
    constructor(x, y, kind, color, riseSpeed, sizeScale = 1) {
      this.baseX = x;
      this.x = x;
      this.y = y;
      this.kind = kind; // "normal" | "smiley" | "rainbow" | "gold"
      this.color = color;
      this.radius =
        (kind === "gold" ? 36 : kind === "rainbow" ? 38 : kind === "smiley" ? 37 : rand(29, 36)) *
        sizeScale;
      this.basePoints =
        kind === "gold" ? 50 : kind === "rainbow" ? 25 : kind === "smiley" ? 15 : 10;
      this.speed = riseSpeed;
      this.swayAmp = rand(12, 28);
      this.swayFreq = rand(1.1, 2.0);
      this.phase = rand(0, Math.PI * 2);
      this.stringLen = rand(52, 74) * sizeScale;
      this.pattern =
        kind === "smiley"
          ? "smiley"
          : kind === "normal"
            ? ["plain", "dots", "stripes", "heart"][Math.floor(Math.random() * 4)]
            : "plain";
      this.time = 0;
      this.popped = false;
      this.spawnPop = 0; // spring in animation
    }

    update(dt) {
      this.time += dt;
      this.spawnPop = Math.min(1, this.spawnPop + dt * 3.8);
      this.y -= this.speed * dt;
      this.x = this.baseX + Math.sin(this.time * this.swayFreq + this.phase) * this.swayAmp;
    }

    draw(ctx) {
      const spring = this.spawnPop < 1 ? 0.65 + 0.35 * Math.sin(this.spawnPop * Math.PI * 0.6) : 1;
      const rx = this.radius * spring;
      const ry = this.radius * 1.15 * spring;
      const tilt = Math.cos(this.time * this.swayFreq + this.phase) * 0.08;

      ctx.save();
      ctx.translate(this.x, this.y);
      ctx.rotate(tilt);

      // Soft aura behind special balloons
      if (this.kind === "gold" || this.kind === "rainbow") {
        const pulse = 1 + Math.sin(this.time * 5.2) * 0.09;
        const aura = ctx.createRadialGradient(0, 0, rx * 0.4, 0, 0, rx * 1.65 * pulse);
        if (this.kind === "gold") {
          aura.addColorStop(0, "rgba(255, 224, 90, 0.55)");
          aura.addColorStop(1, "rgba(255, 224, 90, 0)");
        } else {
          aura.addColorStop(0, "rgba(255, 255, 255, 0.6)");
          aura.addColorStop(1, "rgba(255, 255, 255, 0)");
        }
        ctx.fillStyle = aura;
        ctx.beginPath();
        ctx.arc(0, 0, rx * 1.65 * pulse, 0, Math.PI * 2);
        ctx.fill();
      }

      // Wavy string trailing from knot
      ctx.beginPath();
      ctx.moveTo(0, ry + 5);
      const sWave = Math.sin(this.time * 2.8 + this.phase) * 9;
      ctx.bezierCurveTo(
        sWave,
        ry + this.stringLen * 0.35,
        -sWave * 0.9,
        ry + this.stringLen * 0.72,
        sWave * 0.35,
        ry + this.stringLen
      );
      ctx.strokeStyle = "rgba(255, 255, 255, 0.85)";
      ctx.lineWidth = 2.4;
      ctx.lineCap = "round";
      ctx.stroke();

      // Tiny knot at bottom
      ctx.beginPath();
      ctx.moveTo(-6, ry + 6);
      ctx.lineTo(6, ry + 6);
      ctx.lineTo(0, ry - 2);
      ctx.closePath();
      ctx.fillStyle =
        this.kind === "gold"
          ? "#c98500"
          : this.kind === "rainbow"
            ? "#9c4dff"
            : this.color.dark;
      ctx.fill();

      // Main glossy balloon body
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);

      if (this.kind === "gold") {
        const grad = ctx.createRadialGradient(-rx * 0.32, -ry * 0.32, rx * 0.1, 0, 0, ry * 1.15);
        grad.addColorStop(0, "#fff8b8");
        grad.addColorStop(0.45, "#ffd438");
        grad.addColorStop(0.88, "#f09c00");
        grad.addColorStop(1, "#c47400");
        ctx.fillStyle = grad;
      } else if (this.kind === "rainbow") {
        const grad = ctx.createLinearGradient(-rx, -ry, rx, ry);
        const shift = (this.time * 60) % 360;
        grad.addColorStop(0, `hsl(${(shift + 0) % 360}, 95%, 64%)`);
        grad.addColorStop(0.25, `hsl(${(shift + 70) % 360}, 95%, 64%)`);
        grad.addColorStop(0.5, `hsl(${(shift + 150) % 360}, 90%, 60%)`);
        grad.addColorStop(0.75, `hsl(${(shift + 225) % 360}, 95%, 66%)`);
        grad.addColorStop(1, `hsl(${(shift + 300) % 360}, 95%, 68%)`);
        ctx.fillStyle = grad;
      } else {
        const grad = ctx.createRadialGradient(-rx * 0.3, -ry * 0.35, rx * 0.08, 0, 0, ry * 1.18);
        grad.addColorStop(0, this.color.light);
        grad.addColorStop(0.52, this.color.fill);
        grad.addColorStop(1, this.color.dark);
        ctx.fillStyle = grad;
      }
      ctx.fill();

      // Subtle glossy outline for picture-book pop
      ctx.lineWidth = 2;
      ctx.strokeStyle = "rgba(255, 255, 255, 0.38)";
      ctx.stroke();

      // Clip interior for fun toddler patterns
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(0, 0, rx - 1, ry - 1, 0, 0, Math.PI * 2);
      ctx.clip();

      if (this.pattern === "dots") {
        ctx.fillStyle = "rgba(255, 255, 255, 0.32)";
        const dots = [
          [-0.45, -0.25, 0.17],
          [0.35, -0.4, 0.14],
          [0.42, 0.18, 0.18],
          [-0.28, 0.38, 0.16],
          [0.05, 0.02, 0.13],
        ];
        dots.forEach(([dx, dy, dr]) => {
          ctx.beginPath();
          ctx.arc(dx * rx, dy * ry, dr * rx, 0, Math.PI * 2);
          ctx.fill();
        });
      } else if (this.pattern === "stripes") {
        ctx.fillStyle = "rgba(255, 255, 255, 0.25)";
        ctx.fillRect(-rx * 1.1, -ry * 0.12, rx * 2.2, ry * 0.22);
        ctx.fillRect(-rx * 1.1, ry * 0.34, rx * 2.2, ry * 0.16);
      } else if (this.pattern === "heart") {
        ctx.fillStyle = "rgba(255, 255, 255, 0.38)";
        ctx.save();
        ctx.translate(0, ry * 0.06);
        ctx.scale(rx / 34, rx / 34);
        ctx.beginPath();
        ctx.moveTo(0, 10);
        ctx.bezierCurveTo(-18, -4, -18, -18, -6, -18);
        ctx.bezierCurveTo(0, -18, 0, -10, 0, -10);
        ctx.bezierCurveTo(0, -10, 0, -18, 6, -18);
        ctx.bezierCurveTo(18, -18, 18, -4, 0, 10);
        ctx.fill();
        ctx.restore();
      }
      ctx.restore();

      // Curved specular highlight
      ctx.save();
      ctx.translate(-rx * 0.38, -ry * 0.36);
      ctx.rotate(-0.42);
      ctx.fillStyle = "rgba(255, 255, 255, 0.68)";
      ctx.beginPath();
      ctx.ellipse(0, 0, rx * 0.18, ry * 0.32, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(rx * 0.06, ry * 0.44, rx * 0.09, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Friendly face on Smiley Balloons
      if (this.kind === "smiley") {
        ctx.fillStyle = "#3a2520";
        // Eyes
        ctx.beginPath();
        ctx.arc(-rx * 0.3, -ry * 0.08, rx * 0.11, 0, Math.PI * 2);
        ctx.arc(rx * 0.3, -ry * 0.08, rx * 0.11, 0, Math.PI * 2);
        ctx.fill();
        // Eye sparkles
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.arc(-rx * 0.34, -ry * 0.12, rx * 0.04, 0, Math.PI * 2);
        ctx.arc(rx * 0.26, -ry * 0.12, rx * 0.04, 0, Math.PI * 2);
        ctx.fill();
        // Rosy cheeks
        ctx.fillStyle = "rgba(255, 110, 130, 0.45)";
        ctx.beginPath();
        ctx.ellipse(-rx * 0.48, ry * 0.12, rx * 0.14, ry * 0.08, 0, 0, Math.PI * 2);
        ctx.ellipse(rx * 0.48, ry * 0.12, rx * 0.14, ry * 0.08, 0, 0, Math.PI * 2);
        ctx.fill();
        // Big happy smile
        ctx.strokeStyle = "#3a2520";
        ctx.lineWidth = Math.max(2.5, rx * 0.085);
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.arc(0, ry * 0.04, rx * 0.28, 0.22, Math.PI - 0.22);
        ctx.stroke();
      }

      // Golden Star Emblem
      if (this.kind === "gold") {
        ctx.save();
        ctx.rotate(Math.sin(this.time * 3) * 0.1);
        drawStarPath(ctx, 0, 0, 5, rx * 0.48, rx * 0.22);
        ctx.fillStyle = "#fffdf0";
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = "#f2aa00";
        ctx.stroke();
        ctx.restore();

        // Orbiting sparkles
        for (let i = 0; i < 3; i++) {
          const ang = this.time * 2.2 + (i * Math.PI * 2) / 3;
          const sx = Math.cos(ang) * (rx * 1.15);
          const sy = Math.sin(ang) * (ry * 1.05);
          drawStarPath(ctx, sx, sy, 4, 6.5, 2.5);
          ctx.fillStyle = "#fff8b8";
          ctx.fill();
        }
      }

      // Rainbow Party sparkle dots
      if (this.kind === "rainbow") {
        drawStarPath(ctx, 0, 0, 5, rx * 0.36, rx * 0.17);
        ctx.fillStyle = "rgba(255, 255, 255, 0.85)";
        ctx.fill();
      }

      ctx.restore();
    }
  }

  class Arrow {
    constructor(x, y, angle, speed, tipColor) {
      this.x = x;
      this.y = y;
      this.prevX = x;
      this.prevY = y;
      this.angle = angle;
      this.vx = Math.cos(angle) * speed;
      this.vy = Math.sin(angle) * speed;
      this.tipColor = tipColor;
      this.length = 68;
      this.pops = 0;
      this.trail = [];
      this.alive = true;
    }

    update(dt, w, h) {
      this.prevX = this.x;
      this.prevY = this.y;

      this.x += this.vx * dt;
      this.y += this.vy * dt;

      this.trail.push({ x: this.x, y: this.y, alpha: 0.75 });
      if (this.trail.length > 10) this.trail.shift();
      for (const pt of this.trail) pt.alpha *= 0.85;

      const margin = 120;
      if (this.x < -margin || this.x > w + margin || this.y < -margin || this.y > h + margin) {
        this.alive = false;
      }
    }

    draw(ctx) {
      // Soft sparkly flight trail
      for (let i = 1; i < this.trail.length; i++) {
        const p0 = this.trail[i - 1];
        const p1 = this.trail[i];
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
        ctx.lineTo(p1.x, p1.y);
        ctx.strokeStyle = `rgba(255, 255, 255, ${p1.alpha * 0.65})`;
        ctx.lineWidth = 2 + (i / this.trail.length) * 4;
        ctx.lineCap = "round";
        ctx.stroke();
      }

      // Draw arrow relative to its tip (0,0) pointing right (+X)
      ctx.save();
      ctx.translate(this.x, this.y);
      ctx.rotate(this.angle);
      drawArrowGraphic(ctx, this.length, this.tipColor);
      ctx.restore();
    }
  }

  function drawArrowGraphic(ctx, length, tipColor) {
    const shaftStart = -length;

    // Colorful feather fletching at the tail
    ctx.save();
    ctx.fillStyle = tipColor;
    ctx.beginPath();
    ctx.moveTo(shaftStart + 18, 0);
    ctx.lineTo(shaftStart - 2, -11);
    ctx.lineTo(shaftStart + 6, 0);
    ctx.lineTo(shaftStart - 2, 11);
    ctx.closePath();
    ctx.fill();

    // Accent yellow feather stripe
    ctx.fillStyle = "#ffe066";
    ctx.beginPath();
    ctx.moveTo(shaftStart + 24, 0);
    ctx.lineTo(shaftStart + 9, -9);
    ctx.lineTo(shaftStart + 15, 0);
    ctx.lineTo(shaftStart + 9, 9);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Wooden arrow shaft
    ctx.strokeStyle = "#d9a262";
    ctx.lineWidth = 6.5;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(shaftStart + 4, 0);
    ctx.lineTo(-10, 0);
    ctx.stroke();

    // Shaft highlight
    ctx.strokeStyle = "#f4cfa0";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(shaftStart + 8, -1.6);
    ctx.lineTo(-12, -1.6);
    ctx.stroke();

    // Safe, chunky foam/rubber rounded toy tip!
    ctx.fillStyle = tipColor;
    ctx.beginPath();
    ctx.moveTo(-14, -10);
    ctx.quadraticCurveTo(4, -7, 8, 0);
    ctx.quadraticCurveTo(4, 7, -14, 10);
    ctx.quadraticCurveTo(-10, 0, -14, -10);
    ctx.closePath();
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = "#ffffff";
    ctx.stroke();

    // Little tip sheen
    ctx.fillStyle = "rgba(255, 255, 255, 0.5)";
    ctx.beginPath();
    ctx.ellipse(-4, -3.5, 4.5, 2, 0.25, 0, Math.PI * 2);
    ctx.fill();
  }

  class Particle {
    constructor(x, y, vx, vy, color, size, shape = "confetti", gravity = 320, life = 0.9) {
      this.x = x;
      this.y = y;
      this.vx = vx;
      this.vy = vy;
      this.color = color;
      this.size = size;
      this.shape = shape; // "confetti" | "circle" | "star"
      this.gravity = gravity;
      this.life = life;
      this.maxLife = life;
      this.rot = rand(0, Math.PI * 2);
      this.rotSpeed = rand(-9, 9);
    }

    update(dt) {
      this.life -= dt;
      this.vy += this.gravity * dt;
      this.vx *= 0.985;
      this.x += this.vx * dt;
      this.y += this.vy * dt;
      this.rot += this.rotSpeed * dt;
    }

    draw(ctx) {
      const alpha = clamp(this.life / this.maxLife, 0, 1);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(this.x, this.y);
      ctx.rotate(this.rot);
      ctx.fillStyle = this.color;

      if (this.shape === "confetti") {
        ctx.fillRect(-this.size, -this.size * 0.45, this.size * 2, this.size * 0.9);
      } else if (this.shape === "star") {
        drawStarPath(ctx, 0, 0, 5, this.size * 1.25, this.size * 0.55);
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.arc(0, 0, this.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  class PopRing {
    constructor(x, y, color, startR) {
      this.x = x;
      this.y = y;
      this.color = color;
      this.r = startR * 0.65;
      this.maxR = startR * 1.85;
      this.life = 0.28;
      this.maxLife = 0.28;
    }

    update(dt) {
      this.life -= dt;
      const p = 1 - clamp(this.life / this.maxLife, 0, 1);
      this.r = this.maxR * (0.35 + 0.65 * p);
    }

    draw(ctx) {
      const alpha = clamp(this.life / this.maxLife, 0, 1);
      ctx.save();
      ctx.globalAlpha = alpha * 0.85;
      ctx.strokeStyle = this.color;
      ctx.lineWidth = 6 * alpha + 1.5;
      ctx.beginPath();
      ctx.arc(this.x, this.y, this.r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  class FloatingText {
    constructor(x, y, text, subtext = "", color = "#ffffff", scale = 1) {
      this.x = x;
      this.y = y;
      this.text = text;
      this.subtext = subtext;
      this.color = color;
      this.scale = scale;
      this.life = 1.05;
      this.maxLife = 1.05;
    }

    update(dt) {
      this.life -= dt;
      this.y -= 58 * dt;
    }

    draw(ctx) {
      const progress = 1 - clamp(this.life / this.maxLife, 0, 1);
      const popScale = progress < 0.16 ? 0.6 + (progress / 0.16) * 0.56 : 1.16 - (progress - 0.16) * 0.16;
      const alpha = progress > 0.72 ? clamp((1 - progress) / 0.28, 0, 1) : 1;

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(this.x, this.y);
      ctx.scale(this.scale * popScale, this.scale * popScale);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";

      ctx.font = `700 32px "Fredoka", "Nunito", sans-serif`;
      ctx.lineWidth = 7;
      ctx.lineJoin = "round";
      ctx.strokeStyle = "rgba(41, 56, 77, 0.78)";
      ctx.strokeText(this.text, 0, 0);
      ctx.fillStyle = this.color;
      ctx.fillText(this.text, 0, 0);

      if (this.subtext) {
        ctx.font = `800 17px "Fredoka", "Nunito", sans-serif`;
        ctx.lineWidth = 5;
        ctx.strokeStyle = "rgba(255, 255, 255, 0.96)";
        ctx.strokeText(this.subtext, 0, 26);
        ctx.fillStyle = "#29384d";
        ctx.fillText(this.subtext, 0, 26);
      }

      ctx.restore();
    }
  }

  // ==================== Main Game Engine ====================
  class BalloonPopGame {
    constructor() {
      this.canvas = document.getElementById("gameCanvas");
      this.ctx = this.canvas.getContext("2d");

      // Load saved preferences & high scores
      this.saved = Storage.load();
      this.mode = this.saved.mode === "party" ? "party" : "endless";
      this.speedKey = SPEED_PRESETS[this.saved.speed] ? this.saved.speed : "slow";
      this.sound = new SoundEngine(this.saved.soundOn !== false);
      this.voice = new VoiceAnnouncer(Boolean(this.saved.voiceOn));
      this.bestScores = {
        endless: Number(this.saved.bestEndless) || 0,
        party: Number(this.saved.bestParty) || 0,
      };

      // Cache DOM elements
      this.el = {
        scorePill: document.getElementById("scorePill"),
        scoreValue: document.getElementById("scoreValue"),
        poppedPill: document.getElementById("poppedPill"),
        poppedValue: document.getElementById("poppedValue"),
        streakPill: document.getElementById("streakPill"),
        streakValue: document.getElementById("streakValue"),
        timerPill: document.getElementById("timerPill"),
        timerValue: document.getElementById("timerValue"),
        bestValue: document.getElementById("bestValue"),
        soundBtn: document.getElementById("soundBtn"),
        voiceBtn: document.getElementById("voiceBtn"),
        menuBtn: document.getElementById("menuBtn"),
        milestoneBanner: document.getElementById("milestoneBanner"),
        milestoneText: document.getElementById("milestoneText"),
        tapHint: document.getElementById("tapHint"),
        startScreen: document.getElementById("startScreen"),
        pauseScreen: document.getElementById("pauseScreen"),
        endScreen: document.getElementById("endScreen"),
        modeEndlessBtn: document.getElementById("modeEndlessBtn"),
        modePartyBtn: document.getElementById("modePartyBtn"),
        speedBtns: Array.from(document.querySelectorAll("[data-speed]")),
        playBtn: document.getElementById("playBtn"),
        startBestSummary: document.getElementById("startBestSummary"),
        pauseScore: document.getElementById("pauseScore"),
        pausePopped: document.getElementById("pausePopped"),
        resumeBtn: document.getElementById("resumeBtn"),
        restartBtn: document.getElementById("restartBtn"),
        homeBtn: document.getElementById("homeBtn"),
        newBestBadge: document.getElementById("newBestBadge"),
        starRating: document.getElementById("starRating"),
        endTitle: document.getElementById("endTitle"),
        endScoreValue: document.getElementById("endScoreValue"),
        endPoppedValue: document.getElementById("endPoppedValue"),
        endStreakValue: document.getElementById("endStreakValue"),
        endBestValue: document.getElementById("endBestValue"),
        playAgainBtn: document.getElementById("playAgainBtn"),
        endHomeBtn: document.getElementById("endHomeBtn"),
      };

      // World dimensions
      this.width = window.innerWidth;
      this.height = window.innerHeight;
      this.dpr = Math.min(window.devicePixelRatio || 1, 2);

      // Game state
      this.state = "menu"; // "menu" | "playing" | "paused" | "ended"
      this.score = 0;
      this.popped = 0;
      this.streak = 0;
      this.bestStreak = 1;
      this.streakTimer = 0;
      this.nextMilestone = 100;
      this.timeLeft = PARTY_DURATION_SEC;
      this.lastTickSec = PARTY_DURATION_SEC;
      this.hasFiredOnce = false;
      this.time = 0;
      this.shakeMag = 0;

      // Bow state
      this.bowX = this.width / 2;
      this.bowY = this.height - 68;
      this.bowAngle = -Math.PI / 2;
      this.targetAngle = -Math.PI / 2;
      this.bowPull = 0;
      this.fireCooldown = 0;
      this.nextTipColorIdx = 0;
      this.isDragging = false;
      this.pointerActive = false;

      // Keyboard aim state
      this.keys = { left: false, right: false };

      // Collections
      this.clouds = [];
      this.flowers = [];
      this.balloons = [];
      this.arrows = [];
      this.particles = [];
      this.popRings = [];
      this.floatingTexts = [];
      this.spawnTimer = 0.25;

      this.resize();
      this.initScenery();
      this.seedInitialBalloons();
      this.bindEvents();
      this.syncUI();

      this.lastFrameTime = performance.now();
      requestAnimationFrame((t) => this.loop(t));
    }

    // ==================== Setup & Resize ====================
    resize() {
      this.width = window.innerWidth;
      this.height = window.innerHeight;
      this.dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.canvas.width = Math.round(this.width * this.dpr);
      this.canvas.height = Math.round(this.height * this.dpr);
      this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

      this.bowX = this.width / 2;
      this.bowY = this.height - clamp(this.height * 0.088, 56, 82);
      this.initFlowers();
    }

    initScenery() {
      this.clouds = [];
      const count = Math.max(4, Math.round(this.width / 260));
      for (let i = 0; i < count; i++) {
        this.clouds.push(new Cloud(this.width, this.height, true));
      }
      this.initFlowers();
    }

    initFlowers() {
      this.flowers = [];
      const flowerColors = ["#ff6b8b", "#ffd43b", "#ffffff", "#ff944d", "#c792ff"];
      const count = Math.max(10, Math.round(this.width / 72));
      for (let i = 0; i < count; i++) {
        const fx = (i + 0.2 + Math.random() * 0.6) * (this.width / count);
        if (Math.abs(fx - this.width / 2) < 92) continue; // clear room around bow mound
        this.flowers.push({
          x: fx,
          yOffset: rand(10, 44),
          size: rand(5.5, 9),
          color: flowerColors[i % flowerColors.length],
          phase: rand(0, Math.PI * 2),
        });
      }
    }

    seedInitialBalloons() {
      this.balloons = [];
      const startCount = Math.min(8, Math.max(5, Math.round(this.width / 145)));
      for (let i = 0; i < startCount; i++) {
        const b = this.createBalloon(true);
        if (b) this.balloons.push(b);
      }
    }

    persist() {
      Storage.save({
        mode: this.mode,
        speed: this.speedKey,
        soundOn: this.sound.enabled,
        voiceOn: this.voice.enabled,
        bestEndless: this.bestScores.endless,
        bestParty: this.bestScores.party,
      });
    }

    // ==================== Event Wiring ====================
    bindEvents() {
      window.addEventListener("resize", () => this.resize());

      // Mode & speed selectors
      this.el.modeEndlessBtn.addEventListener("click", () => {
        this.sound.playClick();
        this.mode = "endless";
        this.persist();
        this.syncUI();
      });

      this.el.modePartyBtn.addEventListener("click", () => {
        this.sound.playClick();
        this.mode = "party";
        this.persist();
        this.syncUI();
      });

      this.el.speedBtns.forEach((btn) => {
        btn.addEventListener("click", () => {
          this.sound.playClick();
          this.speedKey = btn.dataset.speed;
          this.persist();
          this.syncUI();
        });
      });

      // Audio toggles
      this.el.soundBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        this.sound.setEnabled(!this.sound.enabled);
        if (this.sound.enabled) this.sound.playClick();
        this.persist();
        this.syncUI();
      });

      this.el.voiceBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        this.voice.setEnabled(!this.voice.enabled);
        this.sound.playClick();
        if (this.voice.enabled) this.voice.say("Colors on!");
        this.persist();
        this.syncUI();
      });

      // Menu / Overlay buttons
      this.el.playBtn.addEventListener("click", () => {
        this.sound.ensureContext();
        this.sound.playClick();
        this.startGame();
      });

      this.el.menuBtn.addEventListener("click", () => {
        if (this.state === "playing") {
          this.sound.playClick();
          this.pauseGame();
        } else if (this.state === "paused") {
          this.sound.playClick();
          this.resumeGame();
        }
      });

      this.el.resumeBtn.addEventListener("click", () => {
        this.sound.playClick();
        this.resumeGame();
      });

      this.el.restartBtn.addEventListener("click", () => {
        this.sound.playClick();
        this.startGame();
      });

      this.el.homeBtn.addEventListener("click", () => {
        this.sound.playClick();
        this.goToMenu();
      });

      this.el.playAgainBtn.addEventListener("click", () => {
        this.sound.playClick();
        this.startGame();
      });

      this.el.endHomeBtn.addEventListener("click", () => {
        this.sound.playClick();
        this.goToMenu();
      });

      // Canvas Pointer Controls (tap anywhere to shoot OR drag to aim & release!)
      this.canvas.addEventListener("pointerdown", (e) => this.handlePointerDown(e));
      window.addEventListener("pointermove", (e) => this.handlePointerMove(e));
      window.addEventListener("pointerup", (e) => this.handlePointerUp(e));
      window.addEventListener("pointercancel", () => {
        this.isDragging = false;
        this.bowPull = 0;
      });

      // Keyboard Controls
      window.addEventListener("keydown", (e) => {
        if (e.code === "Escape" || e.code === "KeyP") {
          if (this.state === "playing") this.pauseGame();
          else if (this.state === "paused") this.resumeGame();
          return;
        }
        if (this.state !== "playing") {
          if ((e.code === "Space" || e.code === "Enter") && this.state === "menu") {
            e.preventDefault();
            this.startGame();
          }
          return;
        }
        if (e.code === "ArrowLeft" || e.code === "KeyA") this.keys.left = true;
        if (e.code === "ArrowRight" || e.code === "KeyD") this.keys.right = true;
        if (e.code === "Space" || e.code === "Enter" || e.code === "ArrowUp") {
          e.preventDefault();
          this.fireArrow(this.targetAngle);
        }
      });

      window.addEventListener("keyup", (e) => {
        if (e.code === "ArrowLeft" || e.code === "KeyA") this.keys.left = false;
        if (e.code === "ArrowRight" || e.code === "KeyD") this.keys.right = false;
      });
    }

    getCanvasCoords(e) {
      const rect = this.canvas.getBoundingClientRect();
      return {
        x: e.clientX - rect.left,
        y: e.clientY - rect.top,
      };
    }

    aimAtPoint(x, y) {
      const dx = x - this.bowX;
      let dy = y - this.bowY;
      // Ensure taps low on the screen still aim slightly upward
      if (dy > -22) dy = -22;
      const angle = Math.atan2(dy, dx);
      this.targetAngle = clamp(angle, MIN_AIM_ANGLE, MAX_AIM_ANGLE);
    }

    handlePointerDown(e) {
      if (this.state !== "playing") return;
      this.sound.ensureContext();
      const { x, y } = this.getCanvasCoords(e);
      this.pointerActive = true;
      this.isDragging = true;
      this.dragStartX = x;
      this.dragStartY = y;
      this.aimAtPoint(x, y);
      // Snap bow immediately for instant toddler satisfaction
      this.bowAngle = this.targetAngle;
      this.bowPull = 0.8;
    }

    handlePointerMove(e) {
      if (this.state !== "playing") return;
      const { x, y } = this.getCanvasCoords(e);
      this.pointerActive = true;
      this.aimAtPoint(x, y);
      if (this.isDragging) {
        this.bowPull = clamp(0.55 + Math.hypot(x - this.dragStartX, y - this.dragStartY) / 140, 0.55, 1);
      }
    }

    handlePointerUp(e) {
      if (!this.isDragging) return;
      this.isDragging = false;
      if (this.state === "playing") {
        const { x, y } = this.getCanvasCoords(e);
        this.aimAtPoint(x, y);
        this.bowAngle = this.targetAngle;
        this.fireArrow(this.targetAngle);
      }
      this.bowPull = 0;
    }

    // ==================== State Transitions ====================
    startGame() {
      this.state = "playing";
      this.score = 0;
      this.popped = 0;
      this.streak = 0;
      this.bestStreak = 1;
      this.streakTimer = 0;
      this.nextMilestone = 100;
      this.timeLeft = PARTY_DURATION_SEC;
      this.lastTickSec = PARTY_DURATION_SEC;
      this.hasFiredOnce = false;
      this.arrows = [];
      this.particles = [];
      this.popRings = [];
      this.floatingTexts = [];
      this.bowAngle = -Math.PI / 2;
      this.targetAngle = -Math.PI / 2;
      this.bowPull = 0;
      this.spawnTimer = 0.15;

      this.seedInitialBalloons();
      this.el.startScreen.classList.add("hidden");
      this.el.pauseScreen.classList.add("hidden");
      this.el.endScreen.classList.add("hidden");
      this.el.milestoneBanner.classList.add("hidden");
      this.el.tapHint.classList.remove("hidden");
      this.syncUI();
    }

    pauseGame() {
      this.state = "paused";
      this.isDragging = false;
      this.bowPull = 0;
      this.el.pauseScore.textContent = String(this.score);
      this.el.pausePopped.textContent = String(this.popped);
      this.el.pauseScreen.classList.remove("hidden");
      this.syncUI();
    }

    resumeGame() {
      this.state = "playing";
      this.el.pauseScreen.classList.add("hidden");
      this.lastFrameTime = performance.now();
      this.syncUI();
    }

    goToMenu() {
      this.state = "menu";
      this.isDragging = false;
      this.bowPull = 0;
      this.el.pauseScreen.classList.add("hidden");
      this.el.endScreen.classList.add("hidden");
      this.el.tapHint.classList.add("hidden");
      this.el.milestoneBanner.classList.add("hidden");
      this.el.startScreen.classList.remove("hidden");
      this.syncUI();
    }

    finishPartyRound() {
      this.state = "ended";
      this.isDragging = false;
      this.bowPull = 0;
      this.el.tapHint.classList.add("hidden");

      const prevBest = this.bestScores.party;
      const isNewBest = this.score > prevBest;
      if (isNewBest) {
        this.bestScores.party = this.score;
        this.persist();
      }

      // Celebratory confetti burst across the screen
      for (let i = 0; i < 4; i++) {
        this.spawnConfettiBurst(
          rand(this.width * 0.18, this.width * 0.82),
          rand(this.height * 0.18, this.height * 0.48),
          22,
          true
        );
      }
      this.sound.playRoundEnd();

      // Update scorecard UI
      this.el.endScoreValue.textContent = String(this.score);
      this.el.endPoppedValue.textContent = String(this.popped);
      this.el.endStreakValue.textContent = `x${this.bestStreak}`;
      this.el.endBestValue.textContent = String(this.bestScores.party);
      this.el.newBestBadge.classList.toggle("hidden", !isNewBest);

      // Gentle toddler-friendly star rating (always at least 1 bright star!)
      const starsEarned = this.score >= 550 ? 3 : this.score >= 220 ? 2 : 1;
      const slots = this.el.starRating.querySelectorAll(".star-slot");
      slots.forEach((slot, idx) => slot.classList.toggle("dim", idx >= starsEarned));
      this.el.endTitle.textContent =
        starsEarned === 3
          ? "Superstar Popper!"
          : starsEarned === 2
            ? "Awesome Job!"
            : "Yay! So Fun!";

      this.el.endScreen.classList.remove("hidden");
      this.syncUI();
    }

    // ==================== UI Sync ====================
    syncUI() {
      this.el.scoreValue.textContent = String(this.score);
      this.el.poppedValue.textContent = String(this.popped);
      this.el.bestValue.textContent = String(this.bestScores[this.mode]);

      const mult = this.getMultiplier();
      if (this.streak >= 2 && this.state === "playing") {
        this.el.streakPill.classList.remove("hidden");
        this.el.streakValue.textContent = `x${mult}`;
      } else {
        this.el.streakPill.classList.add("hidden");
      }

      const showTimer = this.mode === "party" && this.state !== "menu";
      this.el.timerPill.classList.toggle("hidden", !showTimer);
      const secInt = Math.max(0, Math.ceil(this.timeLeft));
      this.el.timerValue.textContent = String(secInt);
      this.el.timerPill.classList.toggle("urgent", showTimer && secInt <= 10 && secInt > 0);

      // Sound / voice button state
      this.el.soundBtn.textContent = this.sound.enabled ? "🔊" : "🔇";
      this.el.soundBtn.classList.toggle("muted", !this.sound.enabled);
      this.el.voiceBtn.classList.toggle("muted", !this.voice.enabled);
      this.el.menuBtn.style.visibility = this.state === "menu" ? "hidden" : "visible";

      // Start screen selections
      this.el.modeEndlessBtn.classList.toggle("active", this.mode === "endless");
      this.el.modeEndlessBtn.setAttribute("aria-checked", String(this.mode === "endless"));
      this.el.modePartyBtn.classList.toggle("active", this.mode === "party");
      this.el.modePartyBtn.setAttribute("aria-checked", String(this.mode === "party"));

      this.el.speedBtns.forEach((btn) => {
        const active = btn.dataset.speed === this.speedKey;
        btn.classList.toggle("active", active);
        btn.setAttribute("aria-checked", String(active));
      });

      const modeLabel = this.mode === "party" ? "60s Party" : "Endless";
      this.el.startBestSummary.textContent = `Best ${modeLabel} Score: ${this.bestScores[this.mode]}`;
    }

    bumpPill(el) {
      el.classList.remove("bump");
      void el.offsetWidth;
      el.classList.add("bump");
      setTimeout(() => el.classList.remove("bump"), 160);
    }

    showMilestone(text) {
      this.el.milestoneText.textContent = text;
      this.el.milestoneBanner.classList.add("hidden");
      void this.el.milestoneBanner.offsetWidth;
      this.el.milestoneBanner.classList.remove("hidden");
      this.sound.playMilestone();
      this.spawnConfettiBurst(this.width * 0.25, this.height * 0.28, 22, true);
      this.spawnConfettiBurst(this.width * 0.75, this.height * 0.28, 22, true);
    }

    // ==================== Spawning & Shooting ====================
    getMultiplier() {
      if (this.streak < 2) return 1;
      return Math.min(MAX_MULTIPLIER, this.streak);
    }

    createBalloon(anywhereY = false) {
      const preset = SPEED_PRESETS[this.speedKey];
      const padX = Math.min(72, this.width * 0.12);
      const minX = padX;
      const maxX = Math.max(padX + 40, this.width - padX);

      // Try a few positions so balloons stay spread nicely
      let x = rand(minX, maxX);
      for (let attempt = 0; attempt < 6; attempt++) {
        const candidate = rand(minX, maxX);
        const tooClose = this.balloons.some((b) => Math.abs(b.baseX - candidate) < 62 && (!anywhereY ? b.y > this.height * 0.65 : true));
        if (!tooClose) {
          x = candidate;
          break;
        }
      }

      const roll = Math.random();
      let kind = "normal";
      if (roll > 0.92) kind = "gold";
      else if (roll > 0.81) kind = "rainbow";
      else if (roll > 0.62) kind = "smiley";

      const color = BALLOON_COLORS[Math.floor(Math.random() * BALLOON_COLORS.length)];
      const sizeScale = this.width < 520 ? 0.86 : 1;
      const y = anywhereY
        ? rand(this.height * 0.16, this.height * 0.76)
        : this.height + rand(48, 86);
      const speed = rand(46, 78) * preset.riseMult * (kind === "gold" ? 1.12 : kind === "rainbow" ? 1.05 : 1);

      return new Balloon(x, y, kind, color, speed, sizeScale);
    }

    fireArrow(angle) {
      if (this.fireCooldown > 0 || this.arrows.length >= MAX_ACTIVE_ARROWS) return;
      this.fireCooldown = FIRE_COOLDOWN_SEC;

      if (!this.hasFiredOnce) {
        this.hasFiredOnce = true;
        this.el.tapHint.classList.add("hidden");
      }

      const tipColor = ARROW_TIP_COLORS[this.nextTipColorIdx % ARROW_TIP_COLORS.length];
      this.nextTipColorIdx += 1;

      const speed = clamp(Math.max(this.width, this.height) * 0.96, 980, 1420);
      const startOffset = 52;
      const arrow = new Arrow(
        this.bowX + Math.cos(angle) * startOffset,
        this.bowY + Math.sin(angle) * startOffset,
        angle,
        speed,
        tipColor
      );
      this.arrows.push(arrow);
      this.sound.playShoot();

      // Tiny spark puff off the bowstring
      for (let i = 0; i < 4; i++) {
        const a = angle + rand(-0.6, 0.6);
        this.particles.push(
          new Particle(
            this.bowX + Math.cos(angle) * 28,
            this.bowY + Math.sin(angle) * 28,
            Math.cos(a) * rand(40, 110),
            Math.sin(a) * rand(40, 110),
            "#fff8c4",
            rand(3, 5.5),
            "circle",
            40,
            0.28
          )
        );
      }
    }

    // ==================== Popping & Scoring ====================
    spawnConfettiBurst(x, y, count = 16, rainbow = false, baseColor = "#ff556b") {
      const palette = BALLOON_COLORS.map((c) => c.fill);
      for (let i = 0; i < count; i++) {
        const ang = rand(0, Math.PI * 2);
        const spd = rand(110, 340);
        const col = rainbow
          ? palette[i % palette.length]
          : i % 3 === 0
            ? "#ffffff"
            : i % 4 === 0
              ? "#ffe066"
              : baseColor;
        const shape = rainbow && i % 4 === 0 ? "star" : i % 3 === 0 ? "circle" : "confetti";
        this.particles.push(
          new Particle(
            x,
            y,
            Math.cos(ang) * spd,
            Math.sin(ang) * spd - rand(40, 120),
            col,
            rand(4.5, 8.5),
            shape,
            340,
            rand(0.65, 1.15)
          )
        );
      }
    }

    popBalloon(balloon, arrow) {
      balloon.popped = true;
      arrow.pops += 1;

      // Update streak & multiplier
      this.streak = this.streakTimer > 0 ? this.streak + 1 : 1;
      this.streakTimer = STREAK_WINDOW_SEC;
      const mult = this.getMultiplier();
      if (mult > this.bestStreak) this.bestStreak = mult;

      // Calculate score
      const earned = balloon.basePoints * mult;
      this.score += earned;
      this.popped += 1;

      // Update live high score in Endless mode
      if (this.mode === "endless" && this.score > this.bestScores.endless) {
        this.bestScores.endless = this.score;
        this.persist();
      }

      // Milestone celebration every 100 pts in Endless mode
      if (this.mode === "endless" && this.score >= this.nextMilestone) {
        const cheers = ["Super Star!", "Yay! Amazing!", "Rainbow Pop!", "Woohoo!"];
        const msg = `${this.nextMilestone} Points! ${cheers[(this.nextMilestone / 100 - 1) % cheers.length]}`;
        this.nextMilestone += 100;
        this.showMilestone(msg);
      }

      // Sound & voice feedback
      this.sound.playPop(mult, balloon.kind);
      const label =
        balloon.kind === "gold"
          ? "Golden Star!"
          : balloon.kind === "rainbow"
            ? "Rainbow!"
            : balloon.color.name + "!";
      this.voice.say(label);

      // Visual juice
      const ringColor =
        balloon.kind === "gold"
          ? "#ffd438"
          : balloon.kind === "rainbow"
            ? "#ffffff"
            : balloon.color.light;
      this.popRings.push(new PopRing(balloon.x, balloon.y, ringColor, balloon.radius));
      this.spawnConfettiBurst(
        balloon.x,
        balloon.y,
        balloon.kind === "gold" ? 30 : balloon.kind === "rainbow" ? 24 : 15,
        balloon.kind === "rainbow" || balloon.kind === "gold",
        balloon.color.fill
      );

      if (balloon.kind === "gold" || balloon.kind === "rainbow") {
        this.shakeMag = Math.max(this.shakeMag, balloon.kind === "gold" ? 5 : 2.5);
      }

      // Floating score text
      let sub = label;
      if (arrow.pops >= 2) {
        sub = arrow.pops === 2 ? "DOUBLE POP!" : "TRIPLE POP!";
      } else if (mult >= 2) {
        sub = `${label}  x${mult}`;
      }
      const textColor =
        balloon.kind === "gold" ? "#ffe357" : balloon.kind === "rainbow" ? "#ffffff" : "#fffdf2";
      this.floatingTexts.push(
        new FloatingText(
          balloon.x,
          balloon.y - 6,
          `+${earned}`,
          sub,
          textColor,
          balloon.kind === "gold" ? 1.28 : arrow.pops >= 2 ? 1.22 : 1
        )
      );

      this.syncUI();
      this.bumpPill(this.el.scorePill);
      this.bumpPill(this.el.poppedPill);
      if (mult >= 2) this.bumpPill(this.el.streakPill);
    }

    // ==================== Update Loop ====================
    update(dt) {
      this.time += dt;
      if (this.shakeMag > 0) this.shakeMag = Math.max(0, this.shakeMag - dt * 18);
      if (this.fireCooldown > 0) this.fireCooldown = Math.max(0, this.fireCooldown - dt);

      // Clouds always drift calmly
      for (const cloud of this.clouds) cloud.update(dt, this.width);

      if (this.state === "paused") return;

      // Keyboard bow rotation
      if (this.state === "playing") {
        const rotSpeed = 2.1;
        if (this.keys.left) this.targetAngle = clamp(this.targetAngle - rotSpeed * dt, MIN_AIM_ANGLE, MAX_AIM_ANGLE);
        if (this.keys.right) this.targetAngle = clamp(this.targetAngle + rotSpeed * dt, MIN_AIM_ANGLE, MAX_AIM_ANGLE);
      }

      // Smooth bow rotation
      this.bowAngle += (this.targetAngle - this.bowAngle) * clamp(dt * 18, 0, 1);

      // Countdown timer in 60s Party mode
      if (this.state === "playing" && this.mode === "party") {
        this.timeLeft = Math.max(0, this.timeLeft - dt);
        const secInt = Math.ceil(this.timeLeft);
        if (secInt !== this.lastTickSec) {
          this.lastTickSec = secInt;
          if (secInt <= 5 && secInt > 0) this.sound.playTick();
          this.syncUI();
        }
        if (this.timeLeft <= 0) {
          this.finishPartyRound();
        }
      }

      // Combo streak decay
      if (this.state === "playing" && this.streakTimer > 0) {
        this.streakTimer -= dt;
        if (this.streakTimer <= 0) {
          this.streak = 0;
          this.syncUI();
        }
      }

      // Spawn balloons
      const preset = SPEED_PRESETS[this.speedKey];
      const maxCount = this.state === "menu" ? Math.min(8, preset.maxBalloons) : preset.maxBalloons;
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0 && this.balloons.length < maxCount) {
        this.balloons.push(this.createBalloon(false));
        this.spawnTimer = preset.spawnInterval * rand(0.75, 1.25);
      }

      // Update balloons
      for (const b of this.balloons) b.update(dt);
      this.balloons = this.balloons.filter((b) => !b.popped && b.y + b.radius * 2.2 > -40);

      // Update arrows & check generous segment-circle collisions
      for (const a of this.arrows) {
        a.update(dt, this.width, this.height);
        if (!a.alive || this.state !== "playing") continue;

        for (const b of this.balloons) {
          if (b.popped) continue;
          const hitRadius = b.radius * 1.26; // generous toddler hitbox!
          const d = distPointToSegment(b.x, b.y, a.prevX, a.prevY, a.x, a.y);
          if (d <= hitRadius) {
            this.popBalloon(b, a);
          }
        }
      }
      this.arrows = this.arrows.filter((a) => a.alive);

      // Update FX
      for (const p of this.particles) p.update(dt);
      this.particles = this.particles.filter((p) => p.life > 0);

      for (const r of this.popRings) r.update(dt);
      this.popRings = this.popRings.filter((r) => r.life > 0);

      for (const ft of this.floatingTexts) ft.update(dt);
      this.floatingTexts = this.floatingTexts.filter((ft) => ft.life > 0);
    }

    // ==================== Rendering ====================
    drawSkyAndSun(ctx) {
      const w = this.width;
      const h = this.height;

      const skyGrad = ctx.createLinearGradient(0, 0, 0, h);
      skyGrad.addColorStop(0, "#3db4ff");
      skyGrad.addColorStop(0.55, "#87ddff");
      skyGrad.addColorStop(0.88, "#d9f6ff");
      skyGrad.addColorStop(1, "#fff6d6");
      ctx.fillStyle = skyGrad;
      ctx.fillRect(0, 0, w, h);

      // Cheerful smiling sun in upper-left
      const sunX = Math.max(76, w * 0.12);
      const sunY = Math.max(106, h * 0.17);
      const sunR = clamp(Math.min(w, h) * 0.072, 34, 52);

      ctx.save();
      ctx.translate(sunX, sunY);

      // Rotating sunbeams
      ctx.save();
      ctx.rotate(this.time * 0.16);
      const rayCount = 12;
      ctx.fillStyle = "rgba(255, 240, 148, 0.28)";
      for (let i = 0; i < rayCount; i++) {
        ctx.rotate((Math.PI * 2) / rayCount);
        ctx.beginPath();
        ctx.moveTo(-sunR * 0.18, -sunR * 1.12);
        ctx.lineTo(0, -sunR * 1.85);
        ctx.lineTo(sunR * 0.18, -sunR * 1.12);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();

      // Sun glow
      const halo = ctx.createRadialGradient(0, 0, sunR * 0.6, 0, 0, sunR * 1.7);
      halo.addColorStop(0, "rgba(255, 232, 102, 0.7)");
      halo.addColorStop(1, "rgba(255, 232, 102, 0)");
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(0, 0, sunR * 1.7, 0, Math.PI * 2);
      ctx.fill();

      // Sun body
      const sGrad = ctx.createRadialGradient(-sunR * 0.25, -sunR * 0.25, sunR * 0.1, 0, 0, sunR);
      sGrad.addColorStop(0, "#fff8ba");
      sGrad.addColorStop(0.6, "#ffe04d");
      sGrad.addColorStop(1, "#ffbc24");
      ctx.fillStyle = sGrad;
      ctx.beginPath();
      ctx.arc(0, 0, sunR, 0, Math.PI * 2);
      ctx.fill();

      // Friendly blinking eyes & rosy cheeks
      const blinking = Math.sin(this.time * 0.85) > 0.96;
      ctx.fillStyle = "#8a4d00";
      if (blinking) {
        ctx.strokeStyle = "#8a4d00";
        ctx.lineWidth = 3;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(-sunR * 0.34, -sunR * 0.08);
        ctx.lineTo(-sunR * 0.14, -sunR * 0.08);
        ctx.moveTo(sunR * 0.14, -sunR * 0.08);
        ctx.lineTo(sunR * 0.34, -sunR * 0.08);
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.arc(-sunR * 0.24, -sunR * 0.08, sunR * 0.09, 0, Math.PI * 2);
        ctx.arc(sunR * 0.24, -sunR * 0.08, sunR * 0.09, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = "rgba(255, 130, 110, 0.4)";
      ctx.beginPath();
      ctx.ellipse(-sunR * 0.42, sunR * 0.12, sunR * 0.13, sunR * 0.08, 0, 0, Math.PI * 2);
      ctx.ellipse(sunR * 0.42, sunR * 0.12, sunR * 0.13, sunR * 0.08, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = "#8a4d00";
      ctx.lineWidth = 3;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.arc(0, sunR * 0.02, sunR * 0.25, 0.2, Math.PI - 0.2);
      ctx.stroke();

      ctx.restore();
    }

    drawMeadow(ctx) {
      const w = this.width;
      const h = this.height;

      // Distant soft hill
      ctx.fillStyle = "#8de07a";
      ctx.beginPath();
      ctx.moveTo(0, h);
      ctx.lineTo(0, h - 98);
      ctx.quadraticCurveTo(w * 0.24, h - 160, w * 0.54, h - 105);
      ctx.quadraticCurveTo(w * 0.82, h - 62, w, h - 122);
      ctx.lineTo(w, h);
      ctx.closePath();
      ctx.fill();

      // Middle rolling hill
      ctx.fillStyle = "#62cf5e";
      ctx.beginPath();
      ctx.moveTo(0, h);
      ctx.lineTo(0, h - 72);
      ctx.quadraticCurveTo(w * 0.3, h - 110, w * 0.62, h - 68);
      ctx.quadraticCurveTo(w * 0.88, h - 42, w, h - 78);
      ctx.lineTo(w, h);
      ctx.closePath();
      ctx.fill();

      // Foreground lush grass strip
      const grassGrad = ctx.createLinearGradient(0, h - 64, 0, h);
      grassGrad.addColorStop(0, "#49bf4e");
      grassGrad.addColorStop(1, "#2f9e3d");
      ctx.fillStyle = grassGrad;
      ctx.beginPath();
      ctx.moveTo(0, h);
      ctx.lineTo(0, h - 46);
      ctx.quadraticCurveTo(w * 0.5, h - 72, w, h - 46);
      ctx.lineTo(w, h);
      ctx.closePath();
      ctx.fill();

      // Swaying meadow daisies
      for (const f of this.flowers) {
        const sway = Math.sin(this.time * 2 + f.phase) * 2.5;
        const fy = h - f.yOffset;
        ctx.save();
        ctx.translate(f.x + sway, fy);
        // Petals
        ctx.fillStyle = f.color;
        for (let p = 0; p < 5; p++) {
          const a = (p * Math.PI * 2) / 5;
          ctx.beginPath();
          ctx.arc(Math.cos(a) * f.size * 0.72, Math.sin(a) * f.size * 0.72, f.size * 0.45, 0, Math.PI * 2);
          ctx.fill();
        }
        // Flower center
        ctx.fillStyle = "#ffcf33";
        ctx.beginPath();
        ctx.arc(0, 0, f.size * 0.42, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    drawBow(ctx) {
      const x = this.bowX;
      const y = this.bowY;

      // Cute grassy hillock pedestal under the bow
      ctx.save();
      ctx.fillStyle = "#3ba945";
      ctx.beginPath();
      ctx.ellipse(x, this.height - 6, 86, 46, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#5ad160";
      ctx.beginPath();
      ctx.ellipse(x, this.height - 14, 72, 34, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Soft dotted rainbow aim guide while playing
      if (this.state === "playing" && (this.isDragging || this.pointerActive)) {
        const dotColors = ["#ff556b", "#ff922b", "#ffd43b", "#38d462", "#33a3ff", "#a46bff"];
        const maxDots = this.isDragging ? 9 : 5;
        for (let i = 1; i <= maxDots; i++) {
          const dist = 76 + i * 28;
          const dx = x + Math.cos(this.bowAngle) * dist;
          const dy = y + Math.sin(this.bowAngle) * dist;
          ctx.save();
          ctx.globalAlpha = (1 - i / (maxDots + 2)) * (this.isDragging ? 0.85 : 0.45);
          ctx.fillStyle = dotColors[(i - 1) % dotColors.length];
          ctx.beginPath();
          ctx.arc(dx, dy, this.isDragging ? 5.5 : 4.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = "#ffffff";
          ctx.lineWidth = 1.5;
          ctx.stroke();
          ctx.restore();
        }
      }

      // Draw rotated wooden toy bow
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(this.bowAngle);

      const limbSpan = 56;
      const pullBack = this.bowPull * 24;

      // Dynamic bowstring
      ctx.strokeStyle = "#fff9e8";
      ctx.lineWidth = 4;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(-14, -limbSpan);
      ctx.lineTo(-14 - pullBack, 0);
      ctx.lineTo(-14, limbSpan);
      ctx.stroke();

      // Wooden bow curve
      ctx.lineCap = "round";
      ctx.strokeStyle = "#8d5224";
      ctx.lineWidth = 14;
      ctx.beginPath();
      ctx.moveTo(-14, -limbSpan);
      ctx.quadraticCurveTo(32, 0, -14, limbSpan);
      ctx.stroke();

      // Warm wood highlight
      ctx.strokeStyle = "#c98549";
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(-11, -limbSpan + 4);
      ctx.quadraticCurveTo(28, 0, -11, limbSpan - 4);
      ctx.stroke();

      // Cute bow limb end caps
      ctx.fillStyle = "#ff556b";
      ctx.beginPath();
      ctx.arc(-14, -limbSpan, 6.5, 0, Math.PI * 2);
      ctx.arc(-14, limbSpan, 6.5, 0, Math.PI * 2);
      ctx.fill();

      // Colorful grip wrap
      ctx.fillStyle = "#ffcf33";
      ctx.strokeStyle = "#d99b00";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(1, -13, 14, 26, 7);
      ctx.fill();
      ctx.stroke();

      // Nocked ready toy arrow!
      const tipColor = ARROW_TIP_COLORS[this.nextTipColorIdx % ARROW_TIP_COLORS.length];
      ctx.save();
      ctx.translate(54 - pullBack, 0);
      drawArrowGraphic(ctx, 68, tipColor);
      ctx.restore();

      ctx.restore();
    }

    render() {
      const ctx = this.ctx;
      ctx.save();

      // Subtle joyful screen nudge on Golden Star Balloon pops
      if (this.shakeMag > 0.1) {
        ctx.translate(rand(-this.shakeMag, this.shakeMag), rand(-this.shakeMag, this.shakeMag));
      }

      this.drawSkyAndSun(ctx);
      for (const cloud of this.clouds) cloud.draw(ctx);
      for (const b of this.balloons) b.draw(ctx);
      this.drawMeadow(ctx);
      for (const a of this.arrows) a.draw(ctx);
      this.drawBow(ctx);
      for (const r of this.popRings) r.draw(ctx);
      for (const p of this.particles) p.draw(ctx);
      for (const ft of this.floatingTexts) ft.draw(ctx);

      ctx.restore();
    }

    // ==================== Main Animation Loop ====================
    loop(now) {
      const rawDt = (now - this.lastFrameTime) / 1000;
      this.lastFrameTime = now;
      const dt = Math.min(Math.max(rawDt, 0), 0.05);

      this.update(dt);
      this.render();
      requestAnimationFrame((t) => this.loop(t));
    }
  }

  // Launch!
  window.addEventListener("DOMContentLoaded", () => {
    window.balloonPopGame = new BalloonPopGame();
  });
})();
