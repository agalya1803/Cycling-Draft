/**
 * Cycling Draft - HTML5 Canvas Game Environment & Structure
 */

const GAME_CONFIG = {
  width: 900,
  height: 540,
  roadTop: 118,
  roadBottom: 438,
  laneCount: 4,
  baseSpeed: 32, // km/h equivalent
  minSpeed: 18,
  maxSpeed: 54,
  sprintBonus: 14,
  draftDistanceX: 175,
  draftToleranceY: 36,
  draftSpeedBonus: 4.5,
  minEnergy: 0,
  maxEnergy: 100,
  energyDrainNormal: 3.2,
  energyDrainSprint: 26,
  energyDraftMaintain: 8,
  energyDraftSprintDrain: 6,
  lowEnergyThreshold: 25,
  level1DraftTarget: 500,
};

const LEVEL_CONFIG = {
  1: {
    name: "Level 1: Training",
    badge: "LEVEL 1: TRAINING  ·  NO TIMER",
    draftTarget: 500,
    timeLimit: null,
    hasHazards: false,
    hasBlockers: false,
    hasWindRain: false,
    rivals: [
      { color: "#f43f5e", lane: 0, x: 430, baseSpeed: 27, speedAmp: 1.0 },
      { color: "#f59e0b", lane: 1, x: 610, baseSpeed: 26, speedAmp: 0.9 },
      { color: "#10b981", lane: 3, x: 520, baseSpeed: 28, speedAmp: 1.0 },
    ],
    weaveAmp: 3,
    weaveSpeed: 0.85,
    laneChangeBase: 7,
    respawnSpeedMin: 26,
    respawnSpeedRange: 4,
  },
  2: {
    name: "Level 2: Crosswind Pack",
    badge: "LEVEL 2: ADVANCED  ·  WET & WINDY",
    draftTarget: 1000,
    timeLimit: 45,
    hasHazards: true,
    hasBlockers: true,
    hasWindRain: true,
    rivals: [
      { color: "#f43f5e", lane: 0, x: 400, baseSpeed: 35, speedAmp: 2.8 },
      { color: "#f59e0b", lane: 1, x: 540, baseSpeed: 38, speedAmp: 2.5 },
      { color: "#a855f7", lane: 2, x: 340, baseSpeed: 34, speedAmp: 3.0 },
      { color: "#10b981", lane: 3, x: 650, baseSpeed: 40, speedAmp: 2.4 },
      { color: "#ec4899", lane: 1, x: 800, baseSpeed: 36, speedAmp: 2.8 },
    ],
    weaveAmp: 7,
    weaveSpeed: 1.45,
    laneChangeBase: 3.2,
    respawnSpeedMin: 33,
    respawnSpeedRange: 8,
  },
};

const GAME_STATE = {
  MENU: "menu",
  PLAYING: "playing",
  PAUSED: "paused",
  GAMEOVER: "gameover",
};

class SoundManager {
  constructor() {
    this.ctx = null;
  }

  unlock() {
    if (!this.ctx && (window.AudioContext || window.webkitAudioContext)) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AudioCtx();
    }
    if (this.ctx && this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
  }

  tone(freq, duration, type = "sine", volume = 0.08, endFreq = null) {
    if (!this.ctx || this.ctx.state !== "running") return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + duration);
    }
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + duration);
  }

  playDraftEnter() {
    this.tone(420, 0.14, "sine", 0.07, 680);
  }

  playCollision() {
    this.tone(160, 0.18, "sawtooth", 0.09, 55);
  }

  playWin() {
    this.tone(523.25, 0.14, "triangle", 0.08);
    setTimeout(() => this.tone(659.25, 0.14, "triangle", 0.08), 110);
    setTimeout(() => this.tone(783.99, 0.28, "triangle", 0.09), 220);
  }

  playLose() {
    this.tone(300, 0.2, "sawtooth", 0.06, 180);
    setTimeout(() => this.tone(220, 0.32, "sawtooth", 0.06, 110), 180);
  }

  playClick() {
    this.tone(520, 0.05, "sine", 0.04, 620);
  }
}

class CyclingDraftGame {
  constructor() {
    this.canvas = document.getElementById("game-canvas");
    this.ctx = this.canvas.getContext("2d");

    // UI Elements
    this.hudLevel = document.getElementById("hud-level");
    this.hudSpeed = document.getElementById("hud-speed");
    this.hudDistance = document.getElementById("hud-distance");
    this.hudTimer = document.getElementById("hud-timer");
    this.hudScore = document.getElementById("hud-score");
    this.hudDraft = document.getElementById("hud-draft");
    this.hudEnergyPct = document.getElementById("hud-energy-pct");
    this.hudStaminaFill = document.getElementById("hud-stamina-fill");
    this.pauseToggleBtn = document.getElementById("pause-toggle-btn");
    this.headerRestartBtn = document.getElementById("header-restart-btn");
    this.headerNextBtn = document.getElementById("header-next-btn");
    this.statusText = document.getElementById("status-text");

    this.menuOverlay = document.getElementById("menu-overlay");
    this.pauseOverlay = document.getElementById("pause-overlay");
    this.gameoverOverlay = document.getElementById("gameover-overlay");
    this.gameoverCard = this.gameoverOverlay.querySelector(".overlay-card");
    this.gameoverEyebrow = document.getElementById("gameover-eyebrow");
    this.gameoverTitle = document.getElementById("gameover-title");
    this.gameoverSubtitle = document.getElementById("gameover-subtitle");
    this.nextLevelBtn = document.getElementById("next-level-btn");
    this.finalScore = document.getElementById("final-score");
    this.finalDraftScore = document.getElementById("final-draft-score");
    this.finalDistance = document.getElementById("final-distance");
    this.finalDraftTime = document.getElementById("final-draft-time");

    // Game State
    this.level = 1;
    this.state = GAME_STATE.MENU;
    this.lastTime = 0;
    this.roadOffset = 0;
    this.bgFarOffset = 0;
    this.bgMidOffset = 0;
    this.distance = 0;
    this.score = 0;
    this.draftScore = 0;
    this.draftTime = 0;
    this.timeRemaining = null;
    this.levelFailed = false;
    this.isDrafting = false;
    this.activeDraftRival = null;
    this.slipstreamTime = 0;
    this.draftPulse = 0;
    this.sound = new SoundManager();
    this.collisionCooldown = 0;
    this.hitFlashTimer = 0;
    this.shakeTimer = 0;
    this.hitPopup = null;
    this.hazards = [];
    this.blockers = [];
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
    const cfg = LEVEL_CONFIG[this.level];

    this.player = {
      x: 200,
      y: GAME_CONFIG.roadTop + laneHeight * 1.5,
      vx: 0,
      vy: 0,
      width: 56,
      height: 28,
      speed: GAME_CONFIG.baseSpeed,
      stamina: 100,
      color: "#38bdf8",
      pedalPhase: 0,
      wheelAngle: 0,
      isSprinting: false,
      lean: 0,
    };

    this.rivals = cfg.rivals.map((rc, index) => {
      const targetY = GAME_CONFIG.roadTop + laneHeight * (rc.lane + 0.5);
      return {
        x: rc.x,
        y: targetY,
        lane: rc.lane,
        targetY,
        vy: 0,
        width: 56,
        height: 28,
        baseSpeed: rc.baseSpeed,
        speed: rc.baseSpeed,
        speedAmp: rc.speedAmp,
        speedPhase: index * 1.1,
        weavePhase: index * 1.7,
        weaveAmp: cfg.weaveAmp + (index % 2) * 2,
        weaveSpeed: cfg.weaveSpeed + (index % 2) * 0.25,
        laneChangeTimer: cfg.laneChangeBase + index * 1.8,
        color: rc.color,
        pedalPhase: index * 1.4,
        wheelAngle: index * 0.9,
        isSprinting: false,
        lean: 0,
      };
    });

    // Challenging road hazards (wet puddles) for Level 2
    this.hazards = cfg.hasHazards
      ? [0, 1, 2].map((i) => {
          const lane = (i * 2) % GAME_CONFIG.laneCount;
          return {
            x: 520 + i * 280,
            y: GAME_CONFIG.roadTop + laneHeight * (lane + 0.5),
            rx: 42,
            ry: 18,
          };
        })
      : [];

    // Moving road blockers (sweeping hazard barriers) for Level 2
    this.blockers = cfg.hasBlockers
      ? [0, 1, 2].map((i) => {
          const baseY = GAME_CONFIG.roadTop + laneHeight * ((i + 0.5) % GAME_CONFIG.laneCount);
          return {
            x: 680 + i * 320,
            y: baseY,
            baseY,
            width: 34,
            height: 46,
            phase: i * 2.1,
            moveAmp: 62 + (i % 2) * 26,
            moveSpeed: 1.8 + i * 0.35,
            extraSpeed: 40 + i * 15,
          };
        })
      : [];

    this.roadOffset = 0;
    this.bgFarOffset = 0;
    this.bgMidOffset = 0;
    this.distance = 0;
    this.score = 0;
    this.draftScore = 0;
    this.draftTime = 0;
    this.timeRemaining = cfg.timeLimit;
    this.levelFailed = false;
    this.isDrafting = false;
    this.activeDraftRival = null;
    this.collisionCooldown = 0;
    this.hitFlashTimer = 0;
    this.shakeTimer = 0;
    this.hitPopup = null;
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
      this.startRace(this.level);
    });

    if (this.nextLevelBtn) {
      this.nextLevelBtn.addEventListener("click", () => {
        this.startRace(2);
      });
    }

    if (this.pauseToggleBtn) {
      this.pauseToggleBtn.addEventListener("click", () => {
        if (this.state === GAME_STATE.PLAYING) {
          this.setState(GAME_STATE.PAUSED);
        } else if (this.state === GAME_STATE.PAUSED) {
          this.setState(GAME_STATE.PLAYING);
        }
      });
    }

    if (this.headerRestartBtn) {
      this.headerRestartBtn.addEventListener("click", () => {
        this.startRace(this.level);
      });
    }

    if (this.headerNextBtn) {
      this.headerNextBtn.addEventListener("click", () => {
        const next = this.level === 1 ? 2 : 1;
        this.startRace(next);
      });
    }
  }

  startRace(level = this.level) {
    this.sound.unlock();
    this.sound.playClick();
    this.level = level;
    this.initEntities();
    this.setState(GAME_STATE.PLAYING);
    this.statusText.textContent = `${LEVEL_CONFIG[this.level].name} in progress`;
  }

  setState(nextState) {
    this.state = nextState;
    this.menuOverlay.classList.toggle("hidden", nextState !== GAME_STATE.MENU);
    this.pauseOverlay.classList.toggle("hidden", nextState !== GAME_STATE.PAUSED);
    this.gameoverOverlay.classList.toggle("hidden", nextState !== GAME_STATE.GAMEOVER);

    if (this.pauseToggleBtn) {
      const canPause =
        nextState === GAME_STATE.PLAYING || nextState === GAME_STATE.PAUSED;
      this.pauseToggleBtn.disabled = !canPause;
      this.pauseToggleBtn.textContent =
        nextState === GAME_STATE.PAUSED ? "Resume" : "Pause";
    }
    if (this.headerNextBtn) {
      this.headerNextBtn.textContent =
        this.level === 1 ? "Next Level" : "Level 1";
    }

    if (nextState === GAME_STATE.PAUSED) {
      this.statusText.textContent = "Paused";
    } else if (nextState === GAME_STATE.PLAYING) {
      this.statusText.textContent = "Race in progress";
    } else if (nextState === GAME_STATE.GAMEOVER) {
      const cfg = LEVEL_CONFIG[this.level];
      const isLevel1 = this.level === 1;
      const failed = this.levelFailed;
      if (this.gameoverCard) {
        this.gameoverCard.classList.toggle("win", !failed);
        this.gameoverCard.classList.toggle("lose", failed);
      }
      if (this.gameoverEyebrow) {
        this.gameoverEyebrow.textContent = failed
          ? "Objective Failed"
          : "Objective Completed";
      }
      if (this.gameoverTitle) {
        this.gameoverTitle.textContent = failed
          ? "Time's Up!"
          : isLevel1
            ? "Level 1 Complete!"
            : "Level 2 Complete!";
      }
      if (this.gameoverSubtitle) {
        this.gameoverSubtitle.textContent = failed
          ? "You ran out of time before reaching the drafting target. Stay in the slipstream and try again!"
          : isLevel1
            ? "Victory! You mastered the training slipstream. Ready for the Level 2 challenge?"
            : "Champion! You conquered the fast, windy Level 2 peloton and beat the clock!";
      }
      if (this.nextLevelBtn) {
        this.nextLevelBtn.classList.toggle("hidden", !isLevel1 || failed);
      }
      if (this.finalDraftScore) {
        this.finalDraftScore.textContent = `${Math.floor(this.draftScore)} / ${cfg.draftTarget}`;
      }
      if (this.finalScore) {
        this.finalScore.textContent = `${Math.floor(this.score)}`;
      }
      this.finalDistance.textContent = `${Math.floor(this.distance)} m`;
      this.finalDraftTime.textContent = `${this.draftTime.toFixed(1)} s`;
      this.statusText.textContent = failed
        ? "Time expired"
        : isLevel1
          ? "Level 1 Complete!"
          : "Level 2 Complete!";
      if (failed) {
        this.sound.playLose();
      } else {
        this.sound.playWin();
      }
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
    const maxLateralSpeed = 290;
    const maxHorizontalSpeed = 270;
    const accel = 1800;
    const damping = 12;

    // Input axes (Arrow keys and WASD)
    let inputX = 0;
    let inputY = 0;
    if (this.keys.has("ArrowLeft") || this.keys.has("KeyA")) inputX -= 1;
    if (this.keys.has("ArrowRight") || this.keys.has("KeyD")) inputX += 1;
    if (this.keys.has("ArrowUp") || this.keys.has("KeyW")) inputY -= 1;
    if (this.keys.has("ArrowDown") || this.keys.has("KeyS")) inputY += 1;

    // Smooth horizontal movement (left / right)
    if (inputX !== 0) {
      p.vx += inputX * accel * dt;
      p.vx = Math.max(-maxHorizontalSpeed, Math.min(maxHorizontalSpeed, p.vx));
    } else {
      p.vx -= p.vx * Math.min(1, damping * dt);
      if (Math.abs(p.vx) < 2) p.vx = 0;
    }

    // Smooth vertical steering (lane movement)
    if (inputY !== 0) {
      p.vy += inputY * accel * dt;
      p.vy = Math.max(-maxLateralSpeed, Math.min(maxLateralSpeed, p.vy));
    } else {
      p.vy -= p.vy * Math.min(1, damping * dt);
      if (Math.abs(p.vy) < 2) p.vy = 0;
    }

    p.x += p.vx * dt;
    p.y += p.vy * dt;

    // Restrict player strictly within road boundaries
    const padX = 42;
    const padY = 26;
    if (p.x < padX) {
      p.x = padX;
      p.vx = 0;
    } else if (p.x > GAME_CONFIG.width - padX) {
      p.x = GAME_CONFIG.width - padX;
      p.vx = 0;
    }

    if (p.y < GAME_CONFIG.roadTop + padY) {
      p.y = GAME_CONFIG.roadTop + padY;
      p.vy = 0;
    } else if (p.y > GAME_CONFIG.roadBottom - padY) {
      p.y = GAME_CONFIG.roadBottom - padY;
      p.vy = 0;
    }

    // Responsive lean based on actual vertical velocity
    const targetLean = (p.vy / maxLateralSpeed) * 0.1;
    p.lean += (targetLean - p.lean) * Math.min(1, dt * 14);

    // Pace / speed control synced smoothly with left/right movement & sprint
    const isSprinting = this.keys.has("Space") && p.stamina > 2;
    p.isSprinting = isSprinting;
    const targetSpeed =
      GAME_CONFIG.baseSpeed +
      inputX * 6 +
      (isSprinting ? 0 : 0);
    p.speed += (targetSpeed - p.speed) * Math.min(1, dt * 5);
    p.speed = Math.max(GAME_CONFIG.minSpeed, Math.min(GAME_CONFIG.maxSpeed, p.speed));

    // Advance slipstream animation timer
    this.slipstreamTime += dt;

    // Detect if player is inside any AI cyclist's drafting zone (pick closest)
    let closestRival = null;
    let closestDist = Infinity;
    for (const r of this.rivals) {
      const dx = r.x - p.x;
      const dy = Math.abs(r.y - p.y);
      if (dx > 28 && dx < GAME_CONFIG.draftDistanceX && dy < GAME_CONFIG.draftToleranceY) {
        if (dx < closestDist) {
          closestDist = dx;
          closestRival = r;
        }
      }
    }

    // Continuously evaluate drafting zone membership; disable immediately when outside
    const wasDrafting = this.isDrafting;
    this.activeDraftRival = closestRival;
    this.isDrafting = closestRival !== null;
    if (this.isDrafting && !wasDrafting) {
      this.draftPulse = 1;
      this.sound.playDraftEnter();
    }
    if (this.draftPulse > 0) {
      this.draftPulse = Math.max(0, this.draftPulse - dt * 2.2);
    }

    // Activate drafting mechanic: speed bonus + reduced energy consumption
    const draftBonus = this.isDrafting ? GAME_CONFIG.draftSpeedBonus : 0;
    const effectiveSpeed = p.speed + (isSprinting ? GAME_CONFIG.sprintBonus : 0) + draftBonus;

    // Advance player cycling animations (pedaling & wheel spin)
    p.pedalPhase = (p.pedalPhase + effectiveSpeed * 0.34 * dt) % (Math.PI * 2);
    p.wheelAngle = (p.wheelAngle + effectiveSpeed * 0.65 * dt) % (Math.PI * 2);

    // Energy/stamina management (strictly clamped within [minEnergy, maxEnergy])
    this.updateEnergy(dt, isSprinting);

    // Update road scroll, parallax background layers, distance, and score
    const worldPixelsPerSec = effectiveSpeed * 9;
    this.roadOffset = (this.roadOffset + worldPixelsPerSec * dt) % 600;
    this.bgMidOffset = (this.bgMidOffset + worldPixelsPerSec * 0.72 * dt) % 360;
    this.bgFarOffset = (this.bgFarOffset + worldPixelsPerSec * 0.42 * dt) % 480;
    const deltaDist = (effectiveSpeed / 3.6) * dt;
    this.distance += deltaDist;

    // Award points: base distance points + drafting score for current level objective
    const levelCfg = LEVEL_CONFIG[this.level];
    this.score += deltaDist * 2;
    if (this.isDrafting) {
      const draftPts = (isSprinting ? 160 : 120) * dt;
      this.score += draftPts;
      this.draftScore += draftPts;

      if (this.draftScore >= levelCfg.draftTarget) {
        this.draftScore = levelCfg.draftTarget;
        this.updateHUD(effectiveSpeed);
        this.setState(GAME_STATE.GAMEOVER);
        return;
      }
    }

    // Subtle crosswind & wet road hazards in Level 2
    if (levelCfg.hasWindRain) {
      p.y += Math.sin(this.slipstreamTime * 1.6) * 16 * dt;
      p.y = Math.max(GAME_CONFIG.roadTop + 26, Math.min(GAME_CONFIG.roadBottom - 26, p.y));
    }

    for (const h of this.hazards) {
      h.x -= effectiveSpeed * 9 * dt;
      if (h.x < -80) {
        h.x = GAME_CONFIG.width + 80 + Math.random() * 200;
        const lane = Math.floor(Math.random() * GAME_CONFIG.laneCount);
        const lh = (GAME_CONFIG.roadBottom - GAME_CONFIG.roadTop) / GAME_CONFIG.laneCount;
        h.y = GAME_CONFIG.roadTop + lh * (lane + 0.5);
      }
      // If player rides over a wet puddle, slight slowdown & extra drain
      if (Math.abs(p.x - h.x) < h.rx && Math.abs(p.y - h.y) < h.ry) {
        p.speed = Math.max(GAME_CONFIG.minSpeed, p.speed - 10 * dt);
        p.stamina = Math.max(GAME_CONFIG.minEnergy, p.stamina - 8 * dt);
      }
    }

    // Update moving blockers with smooth lateral oscillation
    for (const b of this.blockers) {
      b.x -= (effectiveSpeed * 8 + b.extraSpeed) * dt;
      b.phase += dt * b.moveSpeed;
      const targetY = b.baseY + Math.sin(b.phase) * b.moveAmp;
      b.y = Math.max(
        GAME_CONFIG.roadTop + 26,
        Math.min(GAME_CONFIG.roadBottom - 26, targetY)
      );

      if (b.x < -80) {
        b.x = GAME_CONFIG.width + 120 + Math.random() * 240;
        const lane = Math.floor(Math.random() * GAME_CONFIG.laneCount);
        const lh = (GAME_CONFIG.roadBottom - GAME_CONFIG.roadTop) / GAME_CONFIG.laneCount;
        b.baseY = GAME_CONFIG.roadTop + lh * (lane + 0.5);
        b.phase = Math.random() * Math.PI * 2;
      }
    }

    // Move AI cyclists with realistic automatic peloton behavior
    const laneHeight =
      (GAME_CONFIG.roadBottom - GAME_CONFIG.roadTop) / GAME_CONFIG.laneCount;
    for (const r of this.rivals) {
      // Natural pace surges and easing
      r.speedPhase += dt * 0.85;
      r.speed = r.baseSpeed + Math.sin(r.speedPhase) * r.speedAmp;
      r.isSprinting = r.speed > r.baseSpeed + r.speedAmp * 0.72;

      // Occasional smooth lane change
      r.laneChangeTimer -= dt;
      if (r.laneChangeTimer <= 0) {
        const dir = Math.random() < 0.5 ? -1 : 1;
        const nextLane = Math.max(0, Math.min(GAME_CONFIG.laneCount - 1, r.lane + dir));
        r.lane = nextLane;
        r.targetY = GAME_CONFIG.roadTop + laneHeight * (nextLane + 0.5);
        r.laneChangeTimer = 3.5 + Math.random() * 4.5;
      }

      // Smooth lateral weave within the lane + easing toward target lane
      r.weavePhase += dt * r.weaveSpeed;
      const desiredY = r.targetY + Math.sin(r.weavePhase) * r.weaveAmp;
      const prevY = r.y;
      r.y += (desiredY - r.y) * Math.min(1, dt * 3.2);
      r.y = Math.max(
        GAME_CONFIG.roadTop + 26,
        Math.min(GAME_CONFIG.roadBottom - 26, r.y)
      );

      // Velocity-based lean for realistic steering look
      r.vy = dt > 0 ? (r.y - prevY) / dt : 0;
      const targetRivalLean = Math.max(-0.1, Math.min(0.1, (r.vy / 220) * 0.1));
      r.lean += (targetRivalLean - r.lean) * Math.min(1, dt * 10);

      // Horizontal movement relative to player speed
      const relSpeed = (r.speed - effectiveSpeed) * 9;
      r.x += relSpeed * dt;

      // Sync pedaling and wheel rotation to each AI rider's actual speed
      r.pedalPhase = (r.pedalPhase + r.speed * 0.34 * dt) % (Math.PI * 2);
      r.wheelAngle = (r.wheelAngle + r.speed * 0.65 * dt) % (Math.PI * 2);

      // Respawn cleanly when leaving the screen
      if (r.x < -90) {
        r.x = GAME_CONFIG.width + 70 + Math.random() * 180;
        r.lane = Math.floor(Math.random() * GAME_CONFIG.laneCount);
        r.targetY = GAME_CONFIG.roadTop + laneHeight * (r.lane + 0.5);
        r.y = r.targetY;
        r.baseSpeed = levelCfg.respawnSpeedMin + Math.random() * levelCfg.respawnSpeedRange;
        r.laneChangeTimer = levelCfg.laneChangeBase + Math.random() * 4;
      } else if (r.x > GAME_CONFIG.width + 280) {
        r.x = -70;
      }
    }

    // Countdown timer for Level 2
    if (this.timeRemaining !== null) {
      this.timeRemaining = Math.max(0, this.timeRemaining - dt);
      if (this.timeRemaining <= 0) {
        this.levelFailed = true;
        this.updateHUD(effectiveSpeed);
        this.setState(GAME_STATE.GAMEOVER);
        return;
      }
    }

    // Check collisions between player and AI cyclists
    this.checkCollisions(dt);

    this.updateHUD(effectiveSpeed);
  }

  checkCollisions(dt) {
    if (this.collisionCooldown > 0) this.collisionCooldown = Math.max(0, this.collisionCooldown - dt);
    if (this.hitFlashTimer > 0) this.hitFlashTimer = Math.max(0, this.hitFlashTimer - dt);
    if (this.shakeTimer > 0) this.shakeTimer = Math.max(0, this.shakeTimer - dt);
    if (this.hitPopup) {
      this.hitPopup.timer -= dt;
      this.hitPopup.y -= 36 * dt;
      if (this.hitPopup.timer <= 0) this.hitPopup = null;
    }

    const p = this.player;
    const hitW = 46;
    const hitH = 20;

    for (const r of this.rivals) {
      const dx = p.x - r.x;
      const dy = p.y - r.y;
      if (Math.abs(dx) < hitW && Math.abs(dy) < hitH) {
        // Gentle separation so riders don't stay stuck overlapping
        const pushDirY = dy >= 0 ? 1 : -1;
        p.y = Math.max(
          GAME_CONFIG.roadTop + 26,
          Math.min(GAME_CONFIG.roadBottom - 26, p.y + pushDirY * 14)
        );
        p.vy = pushDirY * 140;

        if (this.collisionCooldown <= 0) {
          const penalty = 15;
          p.stamina = Math.max(GAME_CONFIG.minEnergy, p.stamina - penalty);
          p.speed = Math.max(GAME_CONFIG.minSpeed, p.speed - 6);
          this.collisionCooldown = 0.75;
          this.hitFlashTimer = 0.28;
          this.shakeTimer = 0.22;
          this.sound.playCollision();
          this.hitPopup = {
            x: p.x,
            y: p.y - 26,
            text: `-${penalty} ENERGY`,
            timer: 0.75,
          };
          this.statusText.textContent = "Collision! Energy penalty";
        }
        break;
      }
    }

    // Check collisions with moving road blockers
    for (const b of this.blockers) {
      const dx = p.x - b.x;
      const dy = p.y - b.y;
      if (Math.abs(dx) < b.width * 0.5 + 22 && Math.abs(dy) < b.height * 0.5 + 10) {
        const pushDirY = dy >= 0 ? 1 : -1;
        p.y = Math.max(
          GAME_CONFIG.roadTop + 26,
          Math.min(GAME_CONFIG.roadBottom - 26, p.y + pushDirY * 20)
        );
        p.vy = pushDirY * 180;

        if (this.collisionCooldown <= 0) {
          const penalty = 20;
          p.stamina = Math.max(GAME_CONFIG.minEnergy, p.stamina - penalty);
          p.speed = Math.max(GAME_CONFIG.minSpeed, p.speed - 9);
          this.collisionCooldown = 0.85;
          this.hitFlashTimer = 0.34;
          this.shakeTimer = 0.28;
          this.sound.playCollision();
          this.hitPopup = {
            x: p.x,
            y: p.y - 28,
            text: `BLOCKER! -${penalty}`,
            timer: 0.85,
          };
          this.statusText.textContent = "Hit a moving blocker! -20 energy";
        }
        break;
      }
    }
  }

  updateEnergy(dt, isSprinting) {
    const p = this.player;

    if (this.isDrafting) {
      this.draftTime += dt;
      const delta = isSprinting
        ? -GAME_CONFIG.energyDraftSprintDrain
        : GAME_CONFIG.energyDraftMaintain;
      p.stamina += delta * dt;
      this.statusText.textContent = isSprinting
        ? "Drafting + Sprinting (low energy drain)"
        : "Drafting efficiently (maintaining energy)";
    } else if (isSprinting) {
      p.stamina -= GAME_CONFIG.energyDrainSprint * dt;
      this.statusText.textContent = "Sprinting (high energy drain)";
    } else {
      p.stamina -= GAME_CONFIG.energyDrainNormal * dt;
      this.statusText.textContent =
        p.stamina <= GAME_CONFIG.lowEnergyThreshold
          ? "Low energy! Tuck behind a rider to draft"
          : "Normal cycling (draining energy)";
    }

    // Strictly clamp energy within [minEnergy, maxEnergy]
    p.stamina = Math.max(
      GAME_CONFIG.minEnergy,
      Math.min(GAME_CONFIG.maxEnergy, p.stamina)
    );
  }

  updateHUD(displaySpeed = this.player ? this.player.speed : 0) {
    if (this.hudLevel) {
      this.hudLevel.textContent = this.level === 2 ? "L2 · Race" : "L1 · Train";
    }
    this.hudSpeed.textContent = `${Math.round(displaySpeed)} km/h`;
    this.hudDistance.textContent = `${Math.floor(this.distance)} m`;
    if (this.hudTimer) {
      if (this.timeRemaining === null) {
        this.hudTimer.textContent = "∞";
        this.hudTimer.style.color = "";
      } else {
        this.hudTimer.textContent = `${this.timeRemaining.toFixed(1)}s`;
        if (this.timeRemaining <= 8) {
          this.hudTimer.style.color = "#f43f5e";
        } else if (this.timeRemaining <= 15) {
          this.hudTimer.style.color = "#f59e0b";
        } else {
          this.hudTimer.style.color = "#38bdf8";
        }
      }
    }
    if (this.hudScore) {
      this.hudScore.textContent = `${Math.floor(this.score)}`;
    }
    this.hudDraft.textContent = this.isDrafting ? "ACTIVE" : "OFF";
    this.hudDraft.classList.toggle("active", this.isDrafting);
    if (this.player) {
      const pct = Math.max(
        GAME_CONFIG.minEnergy,
        Math.min(GAME_CONFIG.maxEnergy, this.player.stamina)
      );
      this.hudStaminaFill.style.width = `${pct}%`;
      if (this.hudEnergyPct) {
        this.hudEnergyPct.textContent = `${Math.round(pct)}%`;
      }
      if (pct <= GAME_CONFIG.lowEnergyThreshold) {
        this.hudStaminaFill.style.background = "#f43f5e";
      } else if (this.isDrafting) {
        this.hudStaminaFill.style.background = "#22c55e";
      } else {
        this.hudStaminaFill.style.background =
          "linear-gradient(90deg, #f59e0b, #22c55e)";
      }
    }
  }

  render() {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, GAME_CONFIG.width, GAME_CONFIG.height);

    ctx.save();
    if (this.shakeTimer > 0) {
      const mag = (this.shakeTimer / 0.22) * 5;
      const ox = (Math.random() - 0.5) * mag * 2;
      const oy = (Math.random() - 0.5) * mag * 2;
      ctx.translate(ox, oy);
    }

    this.drawBackground();
    this.drawRoad();
    this.drawHazards();
    this.drawBlockers();
    this.drawSlipstreams();
    this.drawRivals();
    this.drawPlayer();
    this.drawWeatherOverlay();
    this.drawDraftFeedback();
    this.drawCollisionFeedback();
    this.drawTrainingBanner();
    ctx.restore();
  }

  drawHazards() {
    if (!this.hazards || this.hazards.length === 0) return;
    const ctx = this.ctx;
    ctx.save();
    for (const h of this.hazards) {
      ctx.fillStyle = "rgba(56, 189, 248, 0.28)";
      ctx.beginPath();
      ctx.ellipse(h.x, h.y, h.rx, h.ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "rgba(186, 230, 253, 0.45)";
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
    ctx.restore();
  }

  drawBlockers() {
    if (!this.blockers || this.blockers.length === 0) return;
    const ctx = this.ctx;
    const blink = Math.sin(this.slipstreamTime * 10) > 0;

    for (const b of this.blockers) {
      ctx.save();
      ctx.translate(b.x, b.y);

      // Shadow
      ctx.fillStyle = "rgba(0, 0, 0, 0.35)";
      ctx.beginPath();
      ctx.roundRect(-b.width / 2 + 2, -b.height / 2 + 5, b.width, b.height, 6);
      ctx.fill();

      // Barrier body (orange & white hazard stripes)
      ctx.fillStyle = "#f97316";
      ctx.beginPath();
      ctx.roundRect(-b.width / 2, -b.height / 2, b.width, b.height, 5);
      ctx.fill();

      ctx.fillStyle = "#f8fafc";
      ctx.fillRect(-b.width / 2 + 3, -b.height / 2 + 8, b.width - 6, 8);
      ctx.fillRect(-b.width / 2 + 3, b.height / 2 - 16, b.width - 6, 8);

      // Dark border
      ctx.strokeStyle = "#7c2d12";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(-b.width / 2, -b.height / 2, b.width, b.height, 5);
      ctx.stroke();

      // Pulsing amber beacon on center
      ctx.fillStyle = blink ? "#fde047" : "#f59e0b";
      ctx.beginPath();
      ctx.arc(0, 0, 5, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }
  }

  drawWeatherOverlay() {
    if (!LEVEL_CONFIG[this.level].hasWindRain) return;
    const ctx = this.ctx;
    ctx.save();
    // Subtle overcast tint
    ctx.fillStyle = "rgba(15, 23, 42, 0.16)";
    ctx.fillRect(0, 0, GAME_CONFIG.width, GAME_CONFIG.height);

    // Light diagonal rain / wind streaks
    ctx.strokeStyle = "rgba(186, 230, 253, 0.25)";
    ctx.lineWidth = 1.2;
    const t = this.slipstreamTime * 420;
    for (let i = 0; i < 28; i++) {
      const rx = ((i * 97 - t) % (GAME_CONFIG.width + 60) + GAME_CONFIG.width + 60) % (GAME_CONFIG.width + 60) - 30;
      const ry = ((i * 61 + t * 0.55) % GAME_CONFIG.height);
      ctx.beginPath();
      ctx.moveTo(rx, ry);
      ctx.lineTo(rx - 14, ry + 10);
      ctx.stroke();
    }
    ctx.restore();
  }

  drawTrainingBanner() {
    if (this.state !== GAME_STATE.PLAYING) return;
    const ctx = this.ctx;
    ctx.save();

    const cfg = LEVEL_CONFIG[this.level];

    // Top-left level badge
    ctx.fillStyle = "rgba(15, 23, 42, 0.78)";
    ctx.beginPath();
    ctx.roundRect(14, 14, 235, 26, 8);
    ctx.fill();
    ctx.fillStyle = this.level === 2 ? "#f59e0b" : "#38bdf8";
    ctx.font = "bold 11px system-ui, sans-serif";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(cfg.badge, 24, 27);

    // Top-right Level Drafting Objective progress bar
    const target = cfg.draftTarget;
    const current = Math.min(target, Math.floor(this.draftScore));
    const pct = Math.max(0, Math.min(1, this.draftScore / target));
    const barX = GAME_CONFIG.width - 234;
    const barY = 14;
    const barW = 220;

    ctx.fillStyle = "rgba(15, 23, 42, 0.82)";
    ctx.beginPath();
    ctx.roundRect(barX, barY, barW, 40, 8);
    ctx.fill();

    ctx.fillStyle = "#e2e8f0";
    ctx.font = "bold 10px system-ui, sans-serif";
    ctx.textAlign = "left";
    ctx.fillText("DRAFT OBJECTIVE", barX + 10, barY + 13);
    ctx.textAlign = "right";
    ctx.fillStyle = "#86efac";
    ctx.fillText(`${current} / ${target}`, barX + barW - 10, barY + 13);

    ctx.fillStyle = "#0f172a";
    ctx.beginPath();
    ctx.roundRect(barX + 10, barY + 23, barW - 20, 8, 4);
    ctx.fill();

    if (pct > 0) {
      ctx.fillStyle = "#22c55e";
      ctx.beginPath();
      ctx.roundRect(barX + 10, barY + 23, (barW - 20) * pct, 8, 4);
      ctx.fill();
    }

    // Subtle bottom instruction bar with basic drafting steps
    const tip = this.isDrafting
      ? "Great! Stay inside the green cone to save energy and earn bonus points."
      : "Tip: Use Arrow keys to tuck behind a rider's green slipstream zone.";
    ctx.fillStyle = "rgba(15, 23, 42, 0.75)";
    ctx.beginPath();
    ctx.roundRect(GAME_CONFIG.width / 2 - 235, GAME_CONFIG.height - 38, 470, 26, 13);
    ctx.fill();
    ctx.fillStyle = this.isDrafting ? "#86efac" : "#e2e8f0";
    ctx.font = "600 11px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(tip, GAME_CONFIG.width / 2, GAME_CONFIG.height - 25);

    ctx.restore();
  }

  drawCollisionFeedback() {
    const ctx = this.ctx;

    if (this.hitFlashTimer > 0) {
      const alpha = (this.hitFlashTimer / 0.28) * 0.45;
      ctx.save();
      ctx.strokeStyle = `rgba(244, 63, 94, ${alpha + 0.2})`;
      ctx.lineWidth = 10;
      ctx.strokeRect(5, 5, GAME_CONFIG.width - 10, GAME_CONFIG.height - 10);
      ctx.fillStyle = `rgba(244, 63, 94, ${alpha * 0.35})`;
      ctx.fillRect(0, 0, GAME_CONFIG.width, GAME_CONFIG.height);
      ctx.restore();
    }

    if (this.hitPopup) {
      ctx.save();
      const alpha = Math.min(1, this.hitPopup.timer / 0.3);
      ctx.globalAlpha = alpha;
      ctx.font = "bold 13px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#ffe4e6";
      ctx.strokeStyle = "#9f1239";
      ctx.lineWidth = 3;
      ctx.strokeText(this.hitPopup.text, this.hitPopup.x, this.hitPopup.y);
      ctx.fillText(this.hitPopup.text, this.hitPopup.x, this.hitPopup.y);
      ctx.restore();
    }
  }

  drawDraftFeedback() {
    const ctx = this.ctx;

    // Expanding activation ring when first entering a slipstream zone
    if (this.draftPulse > 0 && this.player) {
      const progress = 1 - this.draftPulse;
      ctx.save();
      ctx.strokeStyle = `rgba(74, 222, 128, ${this.draftPulse * 0.85})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(
        this.player.x,
        this.player.y,
        28 + progress * 34,
        16 + progress * 22,
        0,
        0,
        Math.PI * 2
      );
      ctx.stroke();
      ctx.restore();
    }

    if (!this.isDrafting || this.state !== GAME_STATE.PLAYING) return;
    const pulse = 0.5 + 0.5 * Math.sin(this.slipstreamTime * 8);

    // Subtle green slipstream edge glow
    ctx.save();
    ctx.strokeStyle = `rgba(34, 197, 94, ${0.22 + pulse * 0.25})`;
    ctx.lineWidth = 8;
    ctx.strokeRect(4, 4, GAME_CONFIG.width - 8, GAME_CONFIG.height - 8);

    // Floating compact indicator near top-center of track
    ctx.fillStyle = "rgba(21, 128, 61, 0.88)";
    ctx.beginPath();
    ctx.roundRect(GAME_CONFIG.width / 2 - 78, GAME_CONFIG.roadTop + 12, 156, 26, 13);
    ctx.fill();
    ctx.fillStyle = "#ecfdf5";
    ctx.font = "bold 11px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("SLIPSTREAM ACTIVE", GAME_CONFIG.width / 2, GAME_CONFIG.roadTop + 25);
    ctx.restore();
  }

  drawBackground() {
    const ctx = this.ctx;
    const w = GAME_CONFIG.width;
    const h = GAME_CONFIG.height;
    const topEdge = GAME_CONFIG.roadTop;
    const bottomEdge = GAME_CONFIG.roadBottom;

    // 1. Base mowed grass infield & apron
    ctx.fillStyle = "#166534";
    ctx.fillRect(0, 0, w, h);

    // Mowed lawn stripes scrolling with road
    ctx.fillStyle = "rgba(255, 255, 255, 0.045)";
    for (let x = -(this.roadOffset % 120); x < w; x += 120) {
      ctx.fillRect(x, 0, 60, topEdge);
      ctx.fillRect(x, bottomEdge, 60, h - bottomEdge);
    }

    // 2. Top Sports Complex / Grandstands (far parallax)
    const standHeight = 58;
    ctx.fillStyle = "#1e293b";
    ctx.fillRect(0, 0, w, standHeight);

    // Stadium roof overhang
    ctx.fillStyle = "#0f172a";
    ctx.fillRect(0, 0, w, 12);

    // Tiered seating rows
    const rowColors = ["#334155", "#273549", "#1e293b"];
    for (let r = 0; r < 3; r++) {
      ctx.fillStyle = rowColors[r];
      ctx.fillRect(0, 12 + r * 15, w, 15);
    }

    // Scrolling grandstand pillars & spectator crowd dots
    const crowdColors = ["#f8fafc", "#38bdf8", "#f43f5e", "#facc15", "#22c55e", "#fb923c"];
    const farTile = 480;
    for (let base = -this.bgFarOffset; base < w + farTile; base += farTile) {
      // Concrete support pillars
      ctx.fillStyle = "#475569";
      ctx.fillRect(base, 0, 12, standHeight);
      ctx.fillRect(base + 240, 0, 12, standHeight);

      // Deterministic crowd dots across the 3 rows
      for (let i = 0; i < 36; i++) {
        const px = base + 20 + ((i * 37) % 440);
        const row = i % 3;
        const py = 19 + row * 15;
        ctx.fillStyle = crowdColors[(i * 7 + row) % crowdColors.length];
        ctx.beginPath();
        ctx.arc(px, py, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 3. Midground Trees & Light Poles along top park strip
    const midTile = 360;
    for (let base = -this.bgMidOffset; base < w + midTile; base += midTile) {
      // Decorative trees/hedges between stands and track barrier
      ctx.fillStyle = "#15803d";
      ctx.beginPath();
      ctx.arc(base + 80, topEdge - 36, 18, 0, Math.PI * 2);
      ctx.arc(base + 100, topEdge - 32, 14, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#22c55e";
      ctx.beginPath();
      ctx.arc(base + 77, topEdge - 39, 10, 0, Math.PI * 2);
      ctx.fill();

      // Stadium floodlight pole
      ctx.fillStyle = "#94a3b8";
      ctx.fillRect(base + 260, 10, 5, topEdge - 34);
      ctx.fillStyle = "#e2e8f0";
      ctx.fillRect(base + 252, 8, 21, 7);
    }

    // 4. Sponsor Barrier Boards (Top & Bottom)
    const sponsors = [
      { bg: "#0284c7", accent: "#f8fafc", label: "VELO PRO" },
      { bg: "#dc2626", accent: "#fef08a", label: "AERO+" },
      { bg: "#0f172a", accent: "#38bdf8", label: "DRAFT GP" },
      { bg: "#059669", accent: "#ecfdf5", label: "CYCLE 360" },
    ];
    const boardW = 150;
    const boardH = 18;
    const boardPeriod = boardW * sponsors.length; // 600px, matches roadOffset % 600

    for (let base = -this.roadOffset; base < w + boardPeriod; base += boardPeriod) {
      sponsors.forEach((s, idx) => {
        const bx = base + idx * boardW;

        // Top sponsor board
        ctx.fillStyle = s.bg;
        ctx.fillRect(bx, topEdge - boardH - 12, boardW - 2, boardH);
        ctx.fillStyle = s.accent;
        ctx.font = "bold 10px system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(s.label, bx + boardW / 2, topEdge - boardH / 2 - 12);

        // Bottom sponsor board
        ctx.fillStyle = s.bg;
        ctx.fillRect(bx, bottomEdge + 12, boardW - 2, boardH);
        ctx.fillStyle = s.accent;
        ctx.fillText(s.label, bx + boardW / 2, bottomEdge + 12 + boardH / 2);
      });
    }

    // Bottom spectator terrace & safety walkway
    ctx.fillStyle = "#334155";
    ctx.fillRect(0, bottomEdge + 30, w, 12);
    ctx.fillStyle = "#14532d";
    ctx.fillRect(0, bottomEdge + 42, w, h - (bottomEdge + 42));

    // Bottom bushes/flags for extra depth
    for (let base = -this.bgMidOffset; base < w + midTile; base += midTile) {
      ctx.fillStyle = "#15803d";
      ctx.beginPath();
      ctx.arc(base + 140, bottomEdge + 72, 19, 0, Math.PI * 2);
      ctx.arc(base + 166, bottomEdge + 76, 15, 0, Math.PI * 2);
      ctx.fill();

      // Team flag pole
      ctx.fillStyle = "#cbd5e1";
      ctx.fillRect(base + 300, bottomEdge + 44, 3, 44);
      ctx.fillStyle = "#f43f5e";
      ctx.beginPath();
      ctx.moveTo(base + 303, bottomEdge + 46);
      ctx.lineTo(base + 324, bottomEdge + 54);
      ctx.lineTo(base + 303, bottomEdge + 62);
      ctx.closePath();
      ctx.fill();
    }

    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
  }

  drawRoad() {
    const ctx = this.ctx;
    const w = GAME_CONFIG.width;
    const top = GAME_CONFIG.roadTop;
    const bottom = GAME_CONFIG.roadBottom;
    const roadHeight = bottom - top;
    const laneHeight = roadHeight / GAME_CONFIG.laneCount;

    // 1. Gravel/tarmac run-off shoulders behind rumble curbs
    ctx.fillStyle = "#334155";
    ctx.fillRect(0, top - 12, w, 12);
    ctx.fillRect(0, bottom, w, 12);

    // 2. Red & white racing rumble curbs
    const curbSeg = 30;
    const curbOffset = this.roadOffset % (curbSeg * 2);
    for (let x = -curbOffset; x < w + curbSeg; x += curbSeg) {
      const isRed = Math.floor((x + curbOffset) / curbSeg) % 2 === 0;
      ctx.fillStyle = isRed ? "#ef4444" : "#f8fafc";
      ctx.fillRect(x, top - 8, curbSeg, 8);
      ctx.fillRect(x, bottom, curbSeg, 8);
    }

    // 3. Asphalt base with subtle lane-by-lane tint for clarity
    for (let i = 0; i < GAME_CONFIG.laneCount; i++) {
      ctx.fillStyle = i % 2 === 0 ? "#1f2937" : "#243041";
      ctx.fillRect(0, top + laneHeight * i, w, laneHeight);
    }

    // 4. Subtle painted forward chevrons & lane numbers scrolling every 600px
    const tile = 600;
    for (let base = -this.roadOffset; base < w + tile; base += tile) {
      // Painted lane numbers
      ctx.fillStyle = "rgba(226, 232, 240, 0.14)";
      ctx.font = "bold 22px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      for (let i = 0; i < GAME_CONFIG.laneCount; i++) {
        const ly = top + laneHeight * (i + 0.5);
        ctx.fillText(String(i + 1), base + 120, ly);

        // Direction chevron arrow
        ctx.strokeStyle = "rgba(56, 189, 248, 0.16)";
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(base + 380, ly - 10);
        ctx.lineTo(base + 394, ly);
        ctx.lineTo(base + 380, ly + 10);
        ctx.stroke();
      }

      // Faint cross-road timing/distance line
      ctx.fillStyle = "rgba(255, 255, 255, 0.08)";
      ctx.fillRect(base + 540, top, 6, roadHeight);
    }
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";

    // 5. Solid outer white track lines
    ctx.fillStyle = "#f8fafc";
    ctx.fillRect(0, top, w, 4);
    ctx.fillRect(0, bottom - 4, w, 4);

    // 6. Dashed lane dividers
    ctx.strokeStyle = "rgba(248, 250, 252, 0.55)";
    ctx.lineWidth = 2.5;
    ctx.setLineDash([34, 26]);
    ctx.lineDashOffset = this.roadOffset % 60;

    for (let i = 1; i < GAME_CONFIG.laneCount; i++) {
      const y = top + laneHeight * i;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }
    ctx.setLineDash([]);
  }

  drawSlipstreams() {
    const ctx = this.ctx;
    const len = GAME_CONFIG.draftDistanceX;
    const t = this.slipstreamTime;

    for (const r of this.rivals) {
      const isActive = r === this.activeDraftRival;
      const startX = r.x - 24;
      const endX = r.x - len;
      const halfRear = isActive ? 30 : 25;
      const halfFront = 15;

      // Tapered aerodynamic slipstream cone
      const grad = ctx.createLinearGradient(endX, r.y, startX, r.y);
      if (isActive) {
        grad.addColorStop(0, "rgba(34, 197, 94, 0.08)");
        grad.addColorStop(1, "rgba(34, 197, 94, 0.36)");
      } else {
        grad.addColorStop(0, "rgba(34, 197, 94, 0.02)");
        grad.addColorStop(1, "rgba(34, 197, 94, 0.2)");
      }

      ctx.save();
      ctx.beginPath();
      ctx.moveTo(startX, r.y - halfFront);
      ctx.lineTo(endX, r.y - halfRear);
      ctx.lineTo(endX, r.y + halfRear);
      ctx.lineTo(startX, r.y + halfFront);
      ctx.closePath();
      ctx.fillStyle = grad;
      ctx.fill();

      // Dashed zone boundary indicator
      ctx.strokeStyle = isActive
        ? "rgba(74, 222, 128, 0.85)"
        : "rgba(34, 197, 94, 0.28)";
      ctx.lineWidth = isActive ? 2 : 1;
      ctx.setLineDash([8, 6]);
      ctx.lineDashOffset = t * 42;
      ctx.stroke();
      ctx.setLineDash([]);

      // Animated flowing wind lines inside the zone
      ctx.strokeStyle = isActive
        ? "rgba(187, 247, 208, 0.8)"
        : "rgba(134, 239, 172, 0.45)";
      ctx.lineWidth = isActive ? 2 : 1.3;
      for (let i = -1; i <= 1; i++) {
        const ly = r.y + i * 11;
        const progress = (t * 2.2 + (i + 1) * 0.33) % 1;
        const segX = startX - progress * (len - 48);
        ctx.beginPath();
        ctx.moveTo(segX, ly);
        ctx.lineTo(segX - 20, ly);
        ctx.stroke();
      }

      // Active draft badge
      if (isActive) {
        ctx.fillStyle = "rgba(21, 128, 61, 0.92)";
        ctx.beginPath();
        ctx.roundRect(startX - 66, r.y - halfFront - 20, 48, 16, 4);
        ctx.fill();
        ctx.fillStyle = "#ecfdf5";
        ctx.font = "bold 9px system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("DRAFT", startX - 42, r.y - halfFront - 12);
      }

      ctx.restore();
    }
  }

  drawCyclist(cyclist, isPlayer = false) {
    const ctx = this.ctx;
    const { x, y, color, pedalPhase = 0, wheelAngle = 0, isSprinting = false, lean = 0 } = cyclist;
    const bob = Math.sin(pedalPhase * 2) * (isSprinting ? 1.8 : 0.9);
    const kneeShiftL = Math.sin(pedalPhase) * 4.5;
    const kneeShiftR = Math.sin(pedalPhase + Math.PI) * 4.5;

    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(lean);

    // Ground shadow
    ctx.fillStyle = "rgba(0, 0, 0, 0.34)";
    ctx.beginPath();
    ctx.ellipse(0, 8, 28, 9, 0, 0, Math.PI * 2);
    ctx.fill();

    // Draft indicator ring on player
    if (isPlayer && this.isDrafting) {
      ctx.strokeStyle = "#22c55e";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.ellipse(0, 0, 34, 18, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Helper for spinning wheels (top-down angled view)
    const drawWheel = (wx, wy) => {
      ctx.save();
      ctx.translate(wx, wy);
      ctx.fillStyle = "#0f172a";
      ctx.beginPath();
      ctx.roundRect(-10, -2.5, 20, 5, 2.5);
      ctx.fill();
      // Tire tread / spoke shimmer
      const spokePos = Math.sin(wheelAngle) * 6;
      ctx.fillStyle = "#94a3b8";
      ctx.fillRect(spokePos - 1.5, -1.5, 3, 3);
      ctx.restore();
    };

    // Rear & front wheels
    drawWheel(-17, 0);
    drawWheel(17, 0);

    // Bike frame (top tube, fork & drop handlebars)
    ctx.strokeStyle = isPlayer ? "#e2e8f0" : "#cbd5e1";
    ctx.lineWidth = 3;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(-16, 0);
    ctx.lineTo(14, 0);
    ctx.stroke();

    // Drop handlebars
    ctx.strokeStyle = "#334155";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(11, -8);
    ctx.lineTo(13, 0);
    ctx.lineTo(11, 8);
    ctx.stroke();

    // Animated legs / pedaling knees
    ctx.fillStyle = "#0f172a";
    ctx.beginPath();
    ctx.ellipse(-3 + kneeShiftL, -7, 6.5, 3.2, 0.12, 0, Math.PI * 2);
    ctx.ellipse(-3 + kneeShiftR, 7, 6.5, 3.2, -0.12, 0, Math.PI * 2);
    ctx.fill();

    // Cycling shoes peeking forward on downstroke
    ctx.fillStyle = isPlayer ? "#38bdf8" : "#f8fafc";
    ctx.beginPath();
    ctx.arc(3 + kneeShiftL, -7.2, 2.2, 0, Math.PI * 2);
    ctx.arc(3 + kneeShiftR, 7.2, 2.2, 0, Math.PI * 2);
    ctx.fill();

    // Rider arms reaching to handlebars
    ctx.strokeStyle = "#f1c27d";
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(1, -6 + bob * 0.4);
    ctx.lineTo(11, -7.5);
    ctx.moveTo(1, 6 + bob * 0.4);
    ctx.lineTo(11, 7.5);
    ctx.stroke();

    // Rider jersey torso
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.ellipse(-3, bob * 0.4, 12.5, 8.2, 0, 0, Math.PI * 2);
    ctx.fill();

    // Racing jersey stripe
    ctx.fillStyle = "rgba(255, 255, 255, 0.85)";
    ctx.fillRect(-10, -1.6 + bob * 0.4, 12, 3.2);

    // Subtle sprint wind lines behind player
    if (isPlayer && isSprinting) {
      ctx.strokeStyle = "rgba(56, 189, 248, 0.65)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-34, -8);
      ctx.lineTo(-24, -8);
      ctx.moveTo(-38, 0);
      ctx.lineTo(-28, 0);
      ctx.moveTo(-34, 8);
      ctx.lineTo(-24, 8);
      ctx.stroke();
    }

    // Aero helmet with visor
    ctx.fillStyle = isPlayer ? "#f8fafc" : "#e2e8f0";
    ctx.beginPath();
    ctx.ellipse(8.5, bob * 0.3, 6.8, 5.6, 0, 0, Math.PI * 2);
    ctx.fill();

    // Helmet vent stripe
    ctx.fillStyle = color;
    ctx.fillRect(4, -1.2 + bob * 0.3, 8, 2.4);

    // Sunglasses / aero visor at front of helmet
    ctx.fillStyle = "#0f172a";
    ctx.beginPath();
    ctx.arc(13.2, bob * 0.3, 2.6, -Math.PI * 0.5, Math.PI * 0.5);
    ctx.fill();

    ctx.restore();
  }

  drawRivals() {
    for (const r of this.rivals) {
      this.drawCyclist(r, false);
    }
  }

  drawPlayer() {
    if (!this.player) return;
    this.drawCyclist(this.player, true);
  }
}

window.addEventListener("DOMContentLoaded", () => {
  new CyclingDraftGame();
});
