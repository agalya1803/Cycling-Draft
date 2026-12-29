/**
 * Cycling Draft - HTML5 Canvas Game Environment & Structure
 */

const GAME_CONFIG = {
  width: 900,
  height: 540,
  roadTop: 70,
  roadBottom: 470,
  laneCount: 4,
  baseSpeed: 32, // km/h equivalent
  minSpeed: 18,
  maxSpeed: 54,
  sprintBonus: 14,
  draftDistanceX: 170,
  draftToleranceY: 36,
};

const GAME_STATE = {
  MENU: "menu",
  PLAYING: "playing",
  PAUSED: "paused",
  GAMEOVER: "gameover",
};

class CyclingDraftGame {
  constructor() {
    this.canvas = document.getElementById("game-canvas");
    this.ctx = this.canvas.getContext("2d");

    // UI Elements
    this.hudSpeed = document.getElementById("hud-speed");
    this.hudDistance = document.getElementById("hud-distance");
    this.hudDraft = document.getElementById("hud-draft");
    this.hudStaminaFill = document.getElementById("hud-stamina-fill");
    this.statusText = document.getElementById("status-text");

    this.menuOverlay = document.getElementById("menu-overlay");
    this.pauseOverlay = document.getElementById("pause-overlay");
    this.gameoverOverlay = document.getElementById("gameover-overlay");
    this.finalDistance = document.getElementById("final-distance");
    this.finalDraftTime = document.getElementById("final-draft-time");

    // Game State
    this.state = GAME_STATE.MENU;
    this.lastTime = 0;
    this.roadOffset = 0;
    this.distance = 0;
    this.draftTime = 0;
    this.isDrafting = false;
    this.keys = new Set();

    // Entities
    this.player = null;
    this.rivals = [];

    this.setupCanvas();
    this.initEntities();
    this.bindEvents();
    this.render();
    requestAnimationFrame((ts) => this.loop(ts));
  }

  setupCanvas() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = GAME_CONFIG.width * dpr;
    this.canvas.height = GAME_CONFIG.height * dpr;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  initEntities() {
    const laneHeight =
      (GAME_CONFIG.roadBottom - GAME_CONFIG.roadTop) / GAME_CONFIG.laneCount;

    this.player = {
      x: 200,
      y: GAME_CONFIG.roadTop + laneHeight * 1.5,
      width: 44,
      height: 22,
      speed: GAME_CONFIG.baseSpeed,
      stamina: 100,
      color: "#38bdf8",
    };

    const rivalColors = ["#f43f5e", "#f59e0b", "#a855f7", "#10b981"];
    this.rivals = rivalColors.map((color, index) => ({
      x: 380 + index * 140,
      y: GAME_CONFIG.roadTop + laneHeight * (index + 0.5),
      width: 44,
      height: 22,
      speed: 28 + (index % 3) * 3,
      color,
    }));

    this.roadOffset = 0;
    this.distance = 0;
    this.draftTime = 0;
    this.isDrafting = false;
    this.updateHUD();
  }

  bindEvents() {
    window.addEventListener("keydown", (e) => {
      const code = e.code;
      if (
        ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(code)
      ) {
        e.preventDefault();
      }
      this.keys.add(code);

      if ((code === "KeyP" || code === "Escape") && this.state === GAME_STATE.PLAYING) {
        this.setState(GAME_STATE.PAUSED);
      } else if ((code === "KeyP" || code === "Escape") && this.state === GAME_STATE.PAUSED) {
        this.setState(GAME_STATE.PLAYING);
      }
    });

    window.addEventListener("keyup", (e) => {
      this.keys.delete(e.code);
    });

    document.getElementById("start-btn").addEventListener("click", () => {
      this.startRace();
    });

    document.getElementById("resume-btn").addEventListener("click", () => {
      this.setState(GAME_STATE.PLAYING);
    });

    document.getElementById("restart-pause-btn").addEventListener("click", () => {
      this.startRace();
    });

    document.getElementById("restart-btn").addEventListener("click", () => {
      this.startRace();
    });
  }

  startRace() {
    this.initEntities();
    this.setState(GAME_STATE.PLAYING);
    this.statusText.textContent = "Race in progress";
  }

  setState(nextState) {
    this.state = nextState;
    this.menuOverlay.classList.toggle("hidden", nextState !== GAME_STATE.MENU);
    this.pauseOverlay.classList.toggle("hidden", nextState !== GAME_STATE.PAUSED);
    this.gameoverOverlay.classList.toggle("hidden", nextState !== GAME_STATE.GAMEOVER);

    if (nextState === GAME_STATE.PAUSED) {
      this.statusText.textContent = "Paused";
    } else if (nextState === GAME_STATE.PLAYING) {
      this.statusText.textContent = "Race in progress";
    } else if (nextState === GAME_STATE.GAMEOVER) {
      this.finalDistance.textContent = `${Math.floor(this.distance)} m`;
      this.finalDraftTime.textContent = `${this.draftTime.toFixed(1)} s`;
      this.statusText.textContent = "Race finished";
    }
  }

  loop(timestamp) {
    if (!this.lastTime) this.lastTime = timestamp;
    const dt = Math.min((timestamp - this.lastTime) / 1000, 0.05);
    this.lastTime = timestamp;

    if (this.state === GAME_STATE.PLAYING) {
      this.update(dt);
    }

    this.render();
    requestAnimationFrame((ts) => this.loop(ts));
  }

  update(dt) {
    const p = this.player;
    const lateralSpeed = 240;
    const forwardAccel = 28;

    // Vertical steering (lane movement)
    if (this.keys.has("ArrowUp") || this.keys.has("KeyW")) {
      p.y -= lateralSpeed * dt;
    }
    if (this.keys.has("ArrowDown") || this.keys.has("KeyS")) {
      p.y += lateralSpeed * dt;
    }

    // Clamp cyclist inside road bounds
    const padY = 24;
    p.y = Math.max(
      GAME_CONFIG.roadTop + padY,
      Math.min(GAME_CONFIG.roadBottom - padY, p.y)
    );

    // Pace / speed control
    const isSprinting = this.keys.has("Space") && p.stamina > 2;
    if (this.keys.has("ArrowRight") || this.keys.has("KeyD")) {
      p.speed = Math.min(GAME_CONFIG.maxSpeed, p.speed + forwardAccel * dt);
    } else if (this.keys.has("ArrowLeft") || this.keys.has("KeyA")) {
      p.speed = Math.max(GAME_CONFIG.minSpeed, p.speed - forwardAccel * dt);
    } else {
      // Gently return toward base cruising speed
      p.speed += (GAME_CONFIG.baseSpeed - p.speed) * Math.min(1, dt * 1.8);
    }

    const effectiveSpeed = p.speed + (isSprinting ? GAME_CONFIG.sprintBonus : 0);

    // Check if drafting behind any rival
    this.isDrafting = this.rivals.some((r) => {
      const dx = r.x - p.x;
      const dy = Math.abs(r.y - p.y);
      return dx > 30 && dx < GAME_CONFIG.draftDistanceX && dy < GAME_CONFIG.draftToleranceY;
    });

    if (this.isDrafting) {
      this.draftTime += dt;
      p.stamina = Math.min(100, p.stamina + (isSprinting ? -10 : 12) * dt);
    } else if (isSprinting) {
      p.stamina = Math.max(0, p.stamina - 24 * dt);
    } else {
      p.stamina = Math.max(0, Math.min(100, p.stamina - 1.5 * dt));
    }

    // Update road scroll and distance
    const worldPixelsPerSec = effectiveSpeed * 9;
    this.roadOffset = (this.roadOffset + worldPixelsPerSec * dt) % 120;
    this.distance += (effectiveSpeed / 3.6) * dt;

    // Move rivals relative to player speed
    for (const r of this.rivals) {
      const relSpeed = (r.speed - effectiveSpeed) * 9;
      r.x += relSpeed * dt;

      if (r.x < -80) {
        r.x = GAME_CONFIG.width + 60 + Math.random() * 140;
        const laneHeight =
          (GAME_CONFIG.roadBottom - GAME_CONFIG.roadTop) / GAME_CONFIG.laneCount;
        const lane = Math.floor(Math.random() * GAME_CONFIG.laneCount);
        r.y = GAME_CONFIG.roadTop + laneHeight * (lane + 0.5);
      } else if (r.x > GAME_CONFIG.width + 260) {
        r.x = -60;
      }
    }

    this.updateHUD(effectiveSpeed);
  }

  updateHUD(displaySpeed = this.player ? this.player.speed : 0) {
    this.hudSpeed.textContent = `${Math.round(displaySpeed)} km/h`;
    this.hudDistance.textContent = `${Math.floor(this.distance)} m`;
    this.hudDraft.textContent = this.isDrafting ? "ACTIVE" : "OFF";
    this.hudDraft.classList.toggle("active", this.isDrafting);
    if (this.player) {
      this.hudStaminaFill.style.width = `${Math.max(0, Math.min(100, this.player.stamina))}%`;
    }
  }

  render() {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, GAME_CONFIG.width, GAME_CONFIG.height);

    this.drawBackground();
    this.drawRoad();
    this.drawSlipstreams();
    this.drawRivals();
    this.drawPlayer();
  }

  drawBackground() {
    const ctx = this.ctx;
    // Grass shoulders
    ctx.fillStyle = "#14532d";
    ctx.fillRect(0, 0, GAME_CONFIG.width, GAME_CONFIG.height);

    // Subtle turf stripes scrolling with the road
    ctx.fillStyle = "rgba(255, 255, 255, 0.03)";
    for (let x = -this.roadOffset; x < GAME_CONFIG.width; x += 120) {
      ctx.fillRect(x, 0, 60, GAME_CONFIG.roadTop);
      ctx.fillRect(x, GAME_CONFIG.roadBottom, 60, GAME_CONFIG.height - GAME_CONFIG.roadBottom);
    }
  }

  drawRoad() {
    const ctx = this.ctx;
    const roadHeight = GAME_CONFIG.roadBottom - GAME_CONFIG.roadTop;

    // Asphalt
    ctx.fillStyle = "#1f2937";
    ctx.fillRect(0, GAME_CONFIG.roadTop, GAME_CONFIG.width, roadHeight);

    // Outer white boundary lines
    ctx.fillStyle = "#e2e8f0";
    ctx.fillRect(0, GAME_CONFIG.roadTop, GAME_CONFIG.width, 4);
    ctx.fillRect(0, GAME_CONFIG.roadBottom - 4, GAME_CONFIG.width, 4);

    // Dashed lane dividers
    const laneHeight = roadHeight / GAME_CONFIG.laneCount;
    ctx.strokeStyle = "rgba(226, 232, 240, 0.45)";
    ctx.lineWidth = 2;
    ctx.setLineDash([28, 32]);
    ctx.lineDashOffset = this.roadOffset;

    for (let i = 1; i < GAME_CONFIG.laneCount; i++) {
      const y = GAME_CONFIG.roadTop + laneHeight * i;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(GAME_CONFIG.width, y);
      ctx.stroke();
    }
    ctx.setLineDash([]);
  }

  drawSlipstreams() {
    const ctx = this.ctx;
    for (const r of this.rivals) {
      const grad = ctx.createLinearGradient(
        r.x - GAME_CONFIG.draftDistanceX,
        r.y,
        r.x - 16,
        r.y
      );
      grad.addColorStop(0, "rgba(34, 197, 94, 0)");
      grad.addColorStop(1, "rgba(34, 197, 94, 0.22)");

      ctx.fillStyle = grad;
      ctx.fillRect(
        r.x - GAME_CONFIG.draftDistanceX,
        r.y - 24,
        GAME_CONFIG.draftDistanceX - 16,
        48
      );
    }
  }

  drawCyclist(x, y, color, isPlayer = false) {
    const ctx = this.ctx;
    ctx.save();
    ctx.translate(x, y);

    // Shadow
    ctx.fillStyle = "rgba(0, 0, 0, 0.3)";
    ctx.beginPath();
    ctx.ellipse(0, 6, 22, 9, 0, 0, Math.PI * 2);
    ctx.fill();

    // Bike wheels
    ctx.fillStyle = "#0f172a";
    ctx.fillRect(-20, -2, 12, 4);
    ctx.fillRect(8, -2, 12, 4);

    // Bike frame
    ctx.strokeStyle = "#cbd5e1";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-14, 0);
    ctx.lineTo(14, 0);
    ctx.stroke();

    // Rider torso
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.ellipse(-2, 0, 11, 7, 0, 0, Math.PI * 2);
    ctx.fill();

    // Helmet
    ctx.fillStyle = isPlayer ? "#f8fafc" : "#e2e8f0";
    ctx.beginPath();
    ctx.arc(8, 0, 6, 0, Math.PI * 2);
    ctx.fill();

    // Draft indicator ring on player
    if (isPlayer && this.isDrafting) {
      ctx.strokeStyle = "#22c55e";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.ellipse(0, 0, 28, 16, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.restore();
  }

  drawRivals() {
    for (const r of this.rivals) {
      this.drawCyclist(r.x, r.y, r.color, false);
    }
  }

  drawPlayer() {
    if (!this.player) return;
    this.drawCyclist(this.player.x, this.player.y, this.player.color, true);
  }
}

window.addEventListener("DOMContentLoaded", () => {
  new CyclingDraftGame();
});
