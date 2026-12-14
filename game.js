"use strict";

(() => {
  const canvas = document.querySelector("#game-canvas");
  const context = canvas.getContext("2d");
  const status = document.querySelector("#game-status");
  const WIDTH = 960;
  const HEIGHT = 600;
  const FLOOR_Y = 540;
  const PROGRESS_KEY = "cobalt-pressure-mine-escape";
  const keys = new Set();
  const reducedMotion = typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const LEVELS = [
    {
      name: "Pressure Training",
      instruction: "Set tank A to 2 bar, then reach the airlock.",
      timeLimit: 100,
      targets: [2],
      valves: [350],
      tanks: [540],
      links: [],
      barriers: [],
      hazards: [],
      platforms: [{ x: 170, y: 430, width: 150 }],
    },
    {
      name: "Barrier Timing",
      instruction: "Set tank A to 3 bar. Cross the timed barrier when it turns cyan.",
      timeLimit: 115,
      targets: [3],
      valves: [330],
      tanks: [500],
      links: [],
      barriers: [{ x: 700, offset: 1.4 }],
      hazards: [],
      platforms: [{ x: 180, y: 445, width: 120 }, { x: 445, y: 465, width: 105 }],
    },
    {
      name: "Linked Tank Network",
      instruction: "Balance both linked tanks at 2 bar before the pressure strain peaks.",
      timeLimit: 140,
      targets: [2, 2],
      valves: [300, 625],
      tanks: [430, 770],
      links: [[0, 1]],
      barriers: [],
      hazards: [],
      platforms: [{ x: 180, y: 455, width: 135 }, { x: 480, y: 425, width: 115 }, { x: 730, y: 465, width: 120 }],
    },
    {
      name: "Magnetic Mine",
      instruction: "Balance both tanks. Jump over loose ore during magnetic tremors.",
      timeLimit: 155,
      targets: [3, 3],
      valves: [285, 620],
      tanks: [410, 770],
      links: [[0, 1]],
      barriers: [{ x: 835, offset: 3.2 }],
      hazards: [{ x: 490, range: 95, speed: 1.7 }, { x: 690, range: 65, speed: 2.2 }],
      platforms: [{ x: 170, y: 460, width: 120 }, { x: 430, y: 430, width: 110 }, { x: 675, y: 455, width: 120 }],
      tremors: true,
    },
    {
      name: "Final Pressure Crisis",
      instruction: "Equalize all three linked tanks and reach the airlock before blowout.",
      timeLimit: 180,
      targets: [2, 3, 3],
      valves: [240, 475, 710],
      tanks: [350, 575, 800],
      links: [[0, 1], [1, 2]],
      barriers: [{ x: 590, offset: 0.7 }, { x: 865, offset: 4.4 }],
      hazards: [{ x: 430, range: 70, speed: 2 }, { x: 750, range: 55, speed: 2.5 }],
      platforms: [{ x: 130, y: 455, width: 120 }, { x: 365, y: 430, width: 110 }, { x: 615, y: 460, width: 110 }],
      tremors: true,
    },
  ];
  const BARRIER_STATES = [
    { name: "RED", color: "#ff5364", duration: 3.2 },
    { name: "AMBER", color: "#f7b84f", duration: 1.4 },
    { name: "CYAN", color: "#4ee2d0", duration: 2.4 },
  ];
  const CYCLE_DURATION = BARRIER_STATES.reduce((sum, item) => sum + item.duration, 0);
  const TREMOR_PERIOD = 9;
  const TREMOR_DURATION = 2;
  const LINK_STRAIN_WARNING = 12;
  const PRESSURE_BLOWOUT_LIMIT = 24;
  const JUMP_BUFFER_TIME = 0.14;
  const COYOTE_TIME = 0.12;
  const ENVIRONMENTS = [
    { top: "#10243b", bottom: "#07111d", minerals: "#132b42", floor: "#172b3b", platform: "#26445b", ledge: "#527184" },
    { top: "#30263d", bottom: "#161522", minerals: "#665043", floor: "#302b34", platform: "#59434a", ledge: "#e0a45f" },
    { top: "#102b3c", bottom: "#07121c", minerals: "#146071", floor: "#1b3943", platform: "#28535e", ledge: "#68bbbd" },
    { top: "#24253b", bottom: "#11121e", minerals: "#53455b", floor: "#262b3c", platform: "#4c5265", ledge: "#b581c8" },
    { top: "#341a28", bottom: "#130d17", minerals: "#6b3336", floor: "#33252f", platform: "#573441", ledge: "#e18b72" },
  ];
  let audioContext = null;

  if (!context) {
    throw new Error("This browser does not support the 2D canvas context.");
  }

  function resizeCanvas() {
    const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(WIDTH * pixelRatio);
    canvas.height = Math.round(HEIGHT * pixelRatio);
    context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
  }

  function readProgress() {
    try {
      const saved = JSON.parse(window.localStorage.getItem(PROGRESS_KEY) || "{}");
      const unlockedLevel = Number(saved.unlockedLevel);
      const unlockIsValid = Number.isInteger(unlockedLevel) && unlockedLevel >= 1 && unlockedLevel <= LEVELS.length;
      return {
        unlockedLevel: unlockIsValid ? unlockedLevel : 1,
        score: Number.isFinite(saved.score) ? Math.max(0, saved.score) : 0,
        bestTimes: Array.from({ length: 5 }, (_, index) => {
          const value = Array.isArray(saved.bestTimes) ? saved.bestTimes[index] : null;
          return Number.isFinite(value) && value > 0 ? value : null;
        }),
        warning: saved.unlockedLevel !== undefined && !unlockIsValid
          ? "Saved sector data was invalid; access reset to sector 1."
          : "",
      };
    } catch (error) {
      return {
        unlockedLevel: 1,
        score: 0,
        bestTimes: Array(5).fill(null),
        warning: `Saved progress could not be read: ${error.message}`,
      };
    }
  }

  const progress = readProgress();
  const state = {
    screen: "title",
    levelIndex: progress.unlockedLevel - 1,
    unlockedLevel: progress.unlockedLevel,
    elapsed: 0,
    score: progress.score,
    bestTimes: progress.bestTimes,
    lastResult: null,
    resetConfirmation: false,
    soundEnabled: Boolean(window.AudioContext || window.webkitAudioContext),
    helpReturnScreen: "playing",
    progressWarning: progress.warning,
    message: "",
    strain: 0,
    player: createPlayer(),
    tanks: [],
    visualPressures: [],
    lastValveAction: null,
    lastHazardHit: -Infinity,
    hitFlashUntil: -Infinity,
  };
  let level = LEVELS[state.levelIndex];
  if (state.progressWarning) announce(state.progressWarning);

  function createPlayer() {
    return {
      x: 70,
      y: FLOOR_Y - 42,
      width: 28,
      height: 42,
      vx: 0,
      vy: 0,
      grounded: true,
      facing: 1,
      walkCycle: 0,
      coyoteTime: COYOTE_TIME,
      jumpBuffer: 0,
    };
  }

  function announce(message) {
    if (status.textContent !== message) status.textContent = message;
  }

  function saveProgress() {
    try {
      window.localStorage.setItem(PROGRESS_KEY, JSON.stringify({
        unlockedLevel: state.unlockedLevel,
        score: state.score,
        bestTimes: state.bestTimes,
      }));
      return true;
    } catch (error) {
      return false;
    }
  }

  function startLevel(index) {
    state.levelIndex = index;
    level = LEVELS[index];
    state.elapsed = 0;
    state.strain = 0;
    state.lastResult = null;
    state.player = createPlayer();
    state.lastValveAction = null;
    state.tanks = level.targets.map((target, tankIndex) => ({
      x: level.tanks[tankIndex],
      y: FLOOR_Y,
      pressure: 0,
      target,
    }));
    state.visualPressures = state.tanks.map(() => 0);
    state.screen = "playing";
    state.message = level.instruction;
    state.lastHazardHit = -Infinity;
    state.hitFlashUntil = -Infinity;
    announce(state.message);
    canvas.focus();
  }

  function handleKeyDown(event) {
    const key = event.key.toLowerCase();
    if (["arrowleft", "arrowright", "arrowup", " "].includes(key)) event.preventDefault();
    if (keys.has(key)) return;
    keys.add(key);

    if (state.screen === "help") {
      if (["?", "escape", "enter"].includes(key)) {
        state.screen = state.helpReturnScreen;
        announce(state.screen === "paused" ? "Paused. Press P or Escape to resume." : level.instruction);
      }
      return;
    }

    if (key === "m") {
      toggleSound();
      return;
    }

    if (key === "?" && ["playing", "paused"].includes(state.screen)) {
      state.helpReturnScreen = state.screen;
      state.screen = "help";
      announce("Field guide open. Press ? or Escape to return.");
      return;
    }

    if (state.screen === "title") {
      if (key === "x") {
        if (state.resetConfirmation) resetProgress();
        else {
          state.resetConfirmation = true;
          announce("Press X again to erase saved campaign progress.");
        }
        return;
      }
      state.resetConfirmation = false;
      if (/^[1-5]$/.test(key) && Number(key) <= state.unlockedLevel) {
        selectLevel(Number(key) - 1);
      } else if (["arrowleft", "a", "arrowright", "d"].includes(key)) {
        const direction = key === "arrowleft" || key === "a" ? -1 : 1;
        const nextIndex = (state.levelIndex + direction + state.unlockedLevel) % state.unlockedLevel;
        selectLevel(nextIndex);
      } else if (key === "enter" || key === " ") {
        startLevel(state.levelIndex);
      }
      return;
    }

    if (state.screen === "playing") {
      if (key === "p" || key === "escape") {
        state.screen = "paused";
        announce("Paused. Press P or Escape to resume.");
      } else if (key === "r") {
        startLevel(state.levelIndex);
      } else if (key === "e") {
        adjustPressure(event.shiftKey ? -1 : 1);
      } else if (
        (key === " " || key === "arrowup" || key === "w") &&
        (state.player.grounded || state.player.coyoteTime > 0)
      ) {
        startJump();
      } else if (key === " " || key === "arrowup" || key === "w") {
        state.player.jumpBuffer = JUMP_BUFFER_TIME;
      }
      return;
    }

    if (state.screen === "paused" && (key === "p" || key === "escape" || key === "enter")) {
      state.screen = "playing";
      announce(level.instruction);
    } else if (state.screen === "level-complete" && key === "enter") {
      startLevel(state.levelIndex + 1);
    } else if (state.screen === "victory" && key === "enter") {
      state.levelIndex = state.unlockedLevel - 1;
      level = LEVELS[state.levelIndex];
      state.screen = "title";
      announce("All mine sectors clear. Press Enter to run another shift.");
    } else if (["level-complete", "game-over"].includes(state.screen) && key === "r") {
      startLevel(state.levelIndex);
    } else if (state.screen === "game-over" && key === "enter") {
      startLevel(state.levelIndex);
    }
  }

  function selectLevel(index) {
    state.levelIndex = index;
    level = LEVELS[index];
    announce(`Selected sector ${index + 1}: ${level.name}. Press Enter to deploy.`);
  }

  function toggleSound() {
    if (!window.AudioContext && !window.webkitAudioContext) {
      state.soundEnabled = false;
      announce("Game audio is not supported in this browser.");
      return;
    }
    state.soundEnabled = !state.soundEnabled;
    announce(`Game sound ${state.soundEnabled ? "enabled" : "muted"}.`);
    if (state.soundEnabled) playTone(740, 0.08);
  }

  function playTone(frequency, duration = 0.08) {
    if (!state.soundEnabled) return;
    try {
      const AudioContextConstructor = window.AudioContext || window.webkitAudioContext;
      if (!audioContext) audioContext = new AudioContextConstructor();
      if (audioContext.state === "suspended") {
        audioContext.resume().catch((error) => {
          state.soundEnabled = false;
          announce(`Game audio was blocked: ${error.message}`);
        });
      }
      const oscillator = audioContext.createOscillator();
      const gain = audioContext.createGain();
      const endTime = audioContext.currentTime + duration;
      oscillator.type = "sine";
      oscillator.frequency.value = frequency;
      gain.gain.setValueAtTime(0.035, audioContext.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, endTime);
      oscillator.connect(gain);
      gain.connect(audioContext.destination);
      oscillator.start();
      oscillator.stop(endTime);
    } catch (error) {
      state.soundEnabled = false;
      announce(`Game audio unavailable: ${error.message}`);
    }
  }

  function resetProgress() {
    try {
      window.localStorage.removeItem(PROGRESS_KEY);
      state.unlockedLevel = 1;
      state.levelIndex = 0;
      state.score = 0;
      state.bestTimes.fill(null);
      state.lastResult = null;
      state.resetConfirmation = false;
      state.progressWarning = "";
      level = LEVELS[0];
      announce("Campaign progress reset. Sector 1 selected.");
    } catch (error) {
      state.resetConfirmation = false;
      announce("Campaign progress could not be reset in this browser.");
    }
  }

  function handleKeyUp(event) {
    keys.delete(event.key.toLowerCase());
  }

  function startJump() {
    state.player.vy = -640;
    state.player.grounded = false;
    state.player.coyoteTime = 0;
    state.player.jumpBuffer = 0;
  }

  function adjustPressure(direction) {
    const playerCenter = state.player.x + state.player.width / 2;
    const valveIndex = level.valves.findIndex((x) => Math.abs(playerCenter - x) <= 68);
    if (valveIndex < 0) {
      announce("Move close to a pressure valve to operate it.");
      return;
    }

    const tank = state.tanks[valveIndex];
    const newPressure = Math.max(0, Math.min(5, tank.pressure + direction));
    if (newPressure === tank.pressure) {
      state.lastValveAction = null;
      const limit = direction > 0 ? "maximum" : "minimum";
      announce(`Tank ${String.fromCharCode(65 + valveIndex)} is already at the ${limit} (${tank.pressure} bar).`);
      return;
    }
    tank.pressure = newPressure;
    state.lastValveAction = { index: valveIndex, direction, time: state.elapsed };
    playTone(direction > 0 ? 520 : 360);
    const linkedStrain = getMaximumLinkedDifference();
    const reading = `Tank ${String.fromCharCode(65 + valveIndex)} set to ${tank.pressure} bar.`;
    if (linkedStrain > 1) {
      state.message = `WARNING: Linked tanks differ by ${linkedStrain} bar. Equalize now!`;
      announce(`${reading} ${state.message}`);
    } else if (areTanksBalanced()) {
      state.message = "Pressure balanced. Reach the airlock.";
      announce(`${reading} ${state.message}`);
    } else {
      state.message = level.instruction;
      announce(reading);
    }
  }

  function areTanksBalanced() {
    return state.tanks.every((tank) => tank.pressure === tank.target);
  }

  function getMaximumLinkedDifference() {
    return level.links.reduce((maximum, [left, right]) =>
      Math.max(maximum, Math.abs(state.tanks[left].pressure - state.tanks[right].pressure)), 0);
  }

  function getBarrierState(barrier) {
    return getBarrierInfo(barrier).state;
  }

  function getBarrierInfo(barrier) {
    let cycleTime = (state.elapsed + barrier.offset) % CYCLE_DURATION;
    for (let index = 0; index < BARRIER_STATES.length; index += 1) {
      if (cycleTime < BARRIER_STATES[index].duration) {
        return {
          state: BARRIER_STATES[index],
          timeRemaining: BARRIER_STATES[index].duration - cycleTime,
        };
      }
      cycleTime -= BARRIER_STATES[index].duration;
    }
    return { state: BARRIER_STATES[0], timeRemaining: BARRIER_STATES[0].duration };
  }

  function getTremorTiming() {
    const cycleTime = state.elapsed % TREMOR_PERIOD;
    if (cycleTime < TREMOR_DURATION) {
      return { active: true, seconds: TREMOR_DURATION - cycleTime };
    }
    return { active: false, seconds: TREMOR_PERIOD - cycleTime };
  }

  function update(delta) {
    if (state.screen !== "playing") return;
    state.elapsed += delta;
    if (state.elapsed >= level.timeLimit) {
      state.screen = "game-over";
      state.message = "Shift timed out. Press R to retry this sector.";
      announce(state.message);
      return;
    }

    const difference = getMaximumLinkedDifference();
    state.strain = difference > 1 ? state.strain + delta : Math.max(0, state.strain - delta * 1.5);
    state.tanks.forEach((tank, index) => {
      const current = state.visualPressures[index];
      const easing = reducedMotion ? 1 : Math.min(1, delta * 6);
      state.visualPressures[index] = current + (tank.pressure - current) * easing;
    });
    if (state.strain >= LINK_STRAIN_WARNING && difference > 1 && !state.message.startsWith("PRESSURE WARNING")) {
      state.message = "PRESSURE WARNING: linked tanks are approaching blowout pressure.";
      announce(state.message);
    }
    if (state.strain >= PRESSURE_BLOWOUT_LIMIT) {
      state.screen = "game-over";
      state.message = "PRESSURE BLOWOUT! Press R to stabilize and retry.";
      announce(state.message);
      playTone(150, 0.35);
      return;
    }

    const player = state.player;
    if (player.grounded) player.coyoteTime = COYOTE_TIME;
    else player.coyoteTime = Math.max(0, player.coyoteTime - delta);
    player.jumpBuffer = Math.max(0, player.jumpBuffer - delta);
    const movingLeft = keys.has("arrowleft") || keys.has("a");
    const movingRight = keys.has("arrowright") || keys.has("d");
    const tremorActive = Boolean(level.tremors) && state.elapsed % TREMOR_PERIOD < TREMOR_DURATION;
    const speed = tremorActive ? 178 : 245;
    player.vx = (Number(movingRight) - Number(movingLeft)) * speed;
    if (player.vx !== 0) {
      player.facing = Math.sign(player.vx);
      player.walkCycle += delta * 10;
    }
    const previousX = player.x;
    player.x += player.vx * delta;
    player.x = Math.max(16, Math.min(WIDTH - player.width - 16, player.x));
    resolveBarrierCollision(previousX);

    const previousBottom = player.y + player.height;
    player.vy = Math.min(player.vy + 1650 * delta, 900);
    player.y += player.vy * delta;
    player.grounded = false;
    if (player.y + player.height >= FLOOR_Y) {
      player.y = FLOOR_Y - player.height;
      player.vy = 0;
      player.grounded = true;
    }
    for (const platform of level.platforms) {
      const bottom = player.y + player.height;
      const horizontalOverlap = player.x + player.width > platform.x && player.x < platform.x + platform.width;
      if (!horizontalOverlap) continue;
      if (player.vy >= 0 && previousBottom <= platform.y && bottom >= platform.y) {
        player.y = platform.y - player.height;
        player.vy = 0;
        player.grounded = true;
      }
    }
    if (player.grounded) {
      player.coyoteTime = COYOTE_TIME;
      if (player.jumpBuffer > 0) startJump();
    }

    resolveOreCollision();
    if (areTanksBalanced() && player.x + player.width >= WIDTH - 58) completeLevel();
  }

  function resolveBarrierCollision(previousX) {
    const player = state.player;
    const barrier = level.barriers.find((item) =>
      getBarrierState(item).name !== "CYAN" &&
      player.x + player.width > item.x &&
      player.x < item.x + 24 &&
      player.y + player.height > FLOOR_Y - 150 &&
      player.y < FLOOR_Y);
    if (!barrier) return;
    player.x = previousX;
    player.vx = 0;
    if (getBarrierState(barrier).name === "RED") {
      state.message = "Barrier RED: hold position until it cycles to cyan.";
    }
  }

  function resolveOreCollision() {
    if (!level.hazards.length || state.elapsed - state.lastHazardHit < 1.2) return;
    const player = state.player;
    const hit = level.hazards.some((hazard, index) => {
      const position = getHazardPosition(hazard, index);
      const horizontal = player.x + player.width > position - 18 && player.x < position + 18;
      const vertical = player.y + player.height > FLOOR_Y - 26;
      return horizontal && vertical;
    });
    if (!hit) return;
    state.elapsed = Math.min(level.timeLimit - 1, state.elapsed + 3);
    state.lastHazardHit = state.elapsed;
    state.hitFlashUntil = state.elapsed + 0.9;
    player.x = Math.max(16, player.x - 96);
    player.y = FLOOR_Y - player.height;
    player.vy = 0;
    player.grounded = true;
    state.message = "Ore tremor! You were knocked back. Jump over loose cobalt.";
    announce(state.message);
  }

  function getHazardPosition(hazard, index) {
    const phase = Math.sin(state.elapsed * hazard.speed + index * 2.4);
    return hazard.x + phase * hazard.range;
  }

  function completeLevel() {
    const elapsedTime = Math.ceil(state.elapsed);
    const remaining = Math.max(0, level.timeLimit - elapsedTime);
    const points = remaining * 10 + state.tanks.reduce((sum, tank) => sum + (tank.pressure === tank.target ? 25 : 0), 0);
    const previousBest = state.bestTimes[state.levelIndex];
    const record = previousBest === null || elapsedTime < previousBest;
    if (record) state.bestTimes[state.levelIndex] = elapsedTime;
    state.lastResult = {
      elapsedTime,
      points,
      bestTime: state.bestTimes[state.levelIndex],
      record,
    };
    state.score += points;
    playTone(880, 0.16);
    state.unlockedLevel = Math.min(5, Math.max(state.unlockedLevel, state.levelIndex + 2));
    const progressSaved = saveProgress();
    if (state.levelIndex === LEVELS.length - 1) {
      state.screen = "victory";
      announce(progressSaved
        ? "Mine escaped! All five sectors complete. Press Enter for the level terminal."
        : "Mine escaped, but progress could not be saved. Keep this tab open.");
    } else {
      state.screen = "level-complete";
      const message = `${level.name} complete. Sector ${state.levelIndex + 2} unlocked. Press Enter to continue.`;
      announce(progressSaved ? message : `${message} Progress could not be saved; keep this tab open.`);
    }
  }

  function draw() {
    const tremorActive = state.screen === "playing" && level.tremors && state.elapsed % TREMOR_PERIOD < TREMOR_DURATION;
    const shakeX = tremorActive && !reducedMotion ? Math.sin(state.elapsed * 41) * 4 : 0;
    const shakeY = tremorActive && !reducedMotion ? Math.cos(state.elapsed * 37) * 3 : 0;
    context.save();
    context.translate(shakeX, shakeY);
    drawMine();
    if (state.screen === "title") drawTitle();
    else {
      drawWorld();
      if (state.screen === "paused") drawOverlay("SHIFT PAUSED", "Take a breath, miner.", "PRESS P TO RESUME");
      if (state.screen === "help") {
        drawOverlay("FIELD GUIDE", "Pressure systems and controls", "PRESS ? / ENTER / ESC TO RETURN");
        drawHelp();
      }
      if (state.screen === "level-complete") drawOverlay("SECTOR CLEAR", `${level.name} complete`, "PRESS ENTER FOR THE NEXT SECTOR");
      if (state.screen === "game-over") drawOverlay("SHIFT FAILED", state.message, "PRESS R TO RETRY THIS SECTOR");
      if (state.screen === "game-over") drawFailureDetails();
      if (state.screen === "victory") drawOverlay("MINE ESCAPED", "All five pressure sectors stabilized.", "PRESS ENTER FOR THE LEVEL TERMINAL");
      if (state.screen === "level-complete" || state.screen === "victory") drawResultDetails();
    }
    context.restore();
  }

  function drawMine() {
    const environment = ENVIRONMENTS[state.levelIndex];
    const gradient = context.createLinearGradient(0, 0, 0, HEIGHT);
    gradient.addColorStop(0, environment.top);
    gradient.addColorStop(1, environment.bottom);
    context.fillStyle = gradient;
    context.fillRect(0, 0, WIDTH, HEIGHT);
    context.fillStyle = environment.minerals;
    for (let i = 0; i < 15; i += 1) {
      const x = (i * 97 + 23) % WIDTH;
      const y = 110 + ((i * 67) % 310);
      context.beginPath();
      context.arc(x, y, 2 + (i % 3), 0, Math.PI * 2);
      context.fill();
    }
  }

  function drawTitle() {
    const prompt = state.resetConfirmation
      ? "PRESS X AGAIN TO RESET · OTHER KEYS CANCEL"
      : `PRESS ENTER TO DEPLOY SECTOR ${state.levelIndex + 1}`;
    drawOverlay("COBALT PRESSURE", "MINE ESCAPE", prompt);
    drawText("ARROWS / A D MOVE  ·  SPACE JUMP  ·  E USE VALVE  ·  SHIFT+E LOWER", WIDTH / 2, HEIGHT / 2 + 87, 13, "#b4c6d6", "center");
    drawText("Balance the U-tube manometers, mind the barriers, escape the mine.", WIDTH / 2, HEIGHT / 2 + 112, 13, "#91a9bf", "center");
    drawText(`CAMPAIGN SCORE  ${state.score}`, WIDTH / 2, HEIGHT / 2 + 132, 12, "#f1c36d", "center");
    drawText("X TWICE: RESET SAVED PROGRESS", WIDTH / 2, HEIGHT / 2 + 149, 10, "#708ba3", "center");
    drawText("SELECT AN UNLOCKED SECTOR", WIDTH / 2, HEIGHT / 2 + 168, 11, "#91a9bf", "center");
    const cardWidth = 142;
    const gap = 12;
    const startX = (WIDTH - (cardWidth * LEVELS.length + gap * (LEVELS.length - 1))) / 2;
    const cardY = HEIGHT / 2 + 180;
    for (let index = 0; index < LEVELS.length; index += 1) {
      const unlocked = index < state.unlockedLevel;
      const selected = index === state.levelIndex;
      const x = startX + index * (cardWidth + gap);
      context.fillStyle = selected ? "#12374a" : unlocked ? "#0e2032" : "#0a121d";
      context.fillRect(x, cardY, cardWidth, 68);
      context.strokeStyle = selected ? "#50e4c2" : unlocked ? "#35546f" : "#1d2b38";
      context.strokeRect(x, cardY, cardWidth, 68);
      drawText(`${index + 1}  ${unlocked ? "OPEN" : "LOCKED"}`, x + cardWidth / 2, cardY + 19, 10,
        unlocked ? "#a4f6e5" : "#738294", "center");
      drawText(LEVELS[index].name.toUpperCase(), x + cardWidth / 2, cardY + 40, 9,
        unlocked ? "#d7e8f4" : "#607080", "center");
      if (unlocked) {
        const bestTime = state.bestTimes[index];
        drawText(bestTime === null ? "NO RECORD" : `BEST ${formatTime(bestTime)}`,
          x + cardWidth / 2, cardY + 58, 8, "#91a9bf", "center");
      }
    }
    if (state.progressWarning) drawText(state.progressWarning, WIDTH / 2, HEIGHT - 7, 9, "#ff9c8b", "center");
  }

  function drawWorld() {
    const environment = ENVIRONMENTS[state.levelIndex];
    context.fillStyle = environment.floor;
    context.fillRect(0, FLOOR_Y, WIDTH, HEIGHT - FLOOR_Y);
    context.fillStyle = environment.ledge;
    context.fillRect(0, FLOOR_Y, WIDTH, 5);

    for (const platform of level.platforms) {
      context.fillStyle = environment.platform;
      context.fillRect(platform.x, platform.y, platform.width, 12);
      context.fillStyle = environment.ledge;
      context.fillRect(platform.x, platform.y, platform.width, 3);
    }

    for (let index = 0; index < state.tanks.length; index += 1) {
      drawTank(state.tanks[index], index);
    }
    drawPressureLinks();
    for (let index = 0; index < level.valves.length; index += 1) drawValve(level.valves[index], index);
    for (const barrier of level.barriers) drawBarrier(barrier);
    for (let index = 0; index < level.hazards.length; index += 1) drawOre(level.hazards[index], index);
    drawExit();
    drawPlayer();
    drawHud();
  }

  function drawTank(tank, index) {
    context.fillStyle = "#183d55";
    context.fillRect(tank.x - 31, tank.y - 100, 62, 100);
    context.strokeStyle = "#56c9e6";
    context.lineWidth = 3;
    context.strokeRect(tank.x - 31, tank.y - 100, 62, 100);
    context.fillStyle = "#0a1927";
    context.fillRect(tank.x - 8, tank.y - 85, 16, 58);
    const fillHeight = (state.visualPressures[index] / 5) * 54;
    context.fillStyle = tank.pressure > 4 ? "#ff5364" : "#36b9d1";
    context.fillRect(tank.x - 6, tank.y - 27 - fillHeight, 12, fillHeight);
    drawText(`TANK ${String.fromCharCode(65 + index)}`, tank.x, tank.y - 107, 10, "#d8efff", "center");
    drawText(`${tank.pressure} / ${tank.target} BAR`, tank.x, tank.y - 10, 10, "#b8cbdc", "center");
  }

  function drawPressureLinks() {
    if (level.links.length) {
      for (let index = 0; index < level.links.length; index += 1) {
        const [left, right] = level.links[index];
        drawManometer(state.visualPressures[left], state.visualPressures[right], 475 + index * 130, 300,
          `LINK ${String.fromCharCode(65 + left)}–${String.fromCharCode(65 + right)}`);
      }
    } else {
      drawManometer(state.visualPressures[0], state.tanks[0].target, 510, 300, "COBALT-ALLOY U-TUBE");
    }
  }

  function drawManometer(leftPressure, rightPressure, x, y, label) {
    const maximumHeight = 60;
    const leftLevel = y - 15 - (leftPressure / 5) * maximumHeight;
    const rightLevel = y - 15 - (rightPressure / 5) * maximumHeight;
    const bottom = y + 18;
    context.strokeStyle = "#8197a9";
    context.lineWidth = 10;
    context.lineCap = "round";
    context.beginPath();
    context.moveTo(x - 30, y - 70);
    context.lineTo(x - 30, y);
    context.quadraticCurveTo(x - 30, bottom, x, bottom);
    context.quadraticCurveTo(x + 30, bottom, x + 30, y);
    context.lineTo(x + 30, y - 70);
    context.stroke();
    context.strokeStyle = "#163c55";
    context.lineWidth = 4;
    context.beginPath();
    context.moveTo(x - 30, y - 68);
    context.lineTo(x - 30, leftLevel);
    context.lineTo(x - 22, bottom);
    context.lineTo(x + 22, bottom);
    context.lineTo(x + 30, rightLevel);
    context.lineTo(x + 30, y - 68);
    context.stroke();
    const difference = leftPressure - rightPressure;
    const balanced = difference === 0;
    context.fillStyle = balanced ? "#55e0c1" : "#f2b860";
    context.fillRect(x - 36, leftLevel - 2, 12, 4);
    context.fillRect(x + 24, rightLevel - 2, 12, 4);
    drawText(label, x, y - 87, 10, "#b8cbdc", "center");
    drawText(`ΔP ${difference > 0 ? "+" : ""}${difference} BAR`, x, bottom + 24, 11,
      balanced ? "#55e0c1" : "#f2b860", "center");
  }

  function drawValve(x, index) {
    const y = FLOOR_Y;
    const nearby = Math.abs(state.player.x + state.player.width / 2 - x) <= 68;
    const recentlyChanged = state.lastValveAction &&
      state.lastValveAction.index === index &&
      state.elapsed >= state.lastValveAction.time &&
      state.elapsed - state.lastValveAction.time < 0.9;

    if (nearby) {
      context.fillStyle = "rgba(80, 228, 194, 0.33)";
      context.beginPath();
      const ringSize = reducedMotion ? 23 : 23 + Math.sin(state.elapsed * 8) * 2;
      context.arc(x, y - 48, ringSize, 0, Math.PI * 2);
      context.fill();
    }
    context.strokeStyle = "#8eb2c7";
    context.lineWidth = 5;
    context.beginPath();
    context.moveTo(x, y);
    context.lineTo(x, y - 42);
    context.stroke();
    context.fillStyle = nearby ? "#50e4c2" : "#f0ac51";
    context.beginPath();
    context.arc(x, y - 48, 14, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = "#1a2834";
    context.fillRect(x - 9, y - 50, 18, 4);
    drawText(`VALVE ${String.fromCharCode(65 + index)}`, x, y - 72, 10, nearby ? "#a4f6e5" : "#f5d6a5", "center");
    if (nearby) drawText("E INCREASE · SHIFT+E LOWER", x, y - 91, 9, "#a4f6e5", "center");
    if (recentlyChanged) {
      const direction = state.lastValveAction.direction > 0 ? "+" : "";
      drawText(`${direction}${state.lastValveAction.direction} BAR`, x, y - 111, 12, "#e5f2ff", "center");
    }
  }

  function drawBarrier(barrier) {
    const { state: barrierState, timeRemaining } = getBarrierInfo(barrier);
    const top = FLOOR_Y - 150;
    const pulse = reducedMotion ? 0.86 : 0.78 + (Math.sin(state.elapsed * 7) + 1) * 0.08;
    context.globalAlpha = pulse;
    context.fillStyle = barrierState.color;
    context.fillRect(barrier.x, top, 24, 150);
    context.globalAlpha = 1;
    if (barrierState.name === "RED") {
      context.fillStyle = "rgba(255, 255, 255, 0.3)";
      for (let stripeY = top + 12; stripeY < FLOOR_Y; stripeY += 28) {
        context.fillRect(barrier.x, stripeY, 24, 5);
      }
    } else if (barrierState.name === "AMBER") {
      context.strokeStyle = "rgba(20, 32, 45, 0.55)";
      context.lineWidth = 3;
      for (let stripeY = top + 8; stripeY < FLOOR_Y; stripeY += 24) {
        context.beginPath();
        context.moveTo(barrier.x + 2, stripeY);
        context.lineTo(barrier.x + 22, stripeY + 18);
        context.stroke();
      }
    } else {
      context.fillStyle = "rgba(9, 23, 37, 0.55)";
      for (let dotY = top + 12; dotY < FLOOR_Y; dotY += 26) {
        context.beginPath();
        context.arc(barrier.x + 12, dotY, 3, 0, Math.PI * 2);
        context.fill();
      }
    }
    const highlightY = reducedMotion ? top + 71 : top + (state.elapsed * 65) % 142;
    context.fillStyle = "rgba(255, 255, 255, 0.24)";
    context.fillRect(barrier.x + 4, highlightY, 16, 3);
    context.fillStyle = "#091725";
    context.fillRect(barrier.x - 7, top - 8, 38, 8);
    context.fillRect(barrier.x - 7, FLOOR_Y, 38, 8);
    const pattern = barrierState.name === "RED" ? "|||" : barrierState.name === "AMBER" ? "///" : "ooo";
    drawText(`${barrierState.name} ${pattern} ${timeRemaining.toFixed(1)}S`,
      barrier.x + 12, top - 18, 10, barrierState.color, "center");
  }

  function drawOre(hazard, index) {
    const x = getHazardPosition(hazard, index);
    context.fillStyle = "#71869a";
    context.beginPath();
    context.moveTo(x - 18, FLOOR_Y);
    context.lineTo(x - 13, FLOOR_Y - 20);
    context.lineTo(x + 2, FLOOR_Y - 28);
    context.lineTo(x + 19, FLOOR_Y - 13);
    context.lineTo(x + 17, FLOOR_Y);
    context.closePath();
    context.fill();
    context.fillStyle = "#45a9ca";
    context.fillRect(x - 4, FLOOR_Y - 14, 8, 5);
  }

  function drawExit() {
    const unlocked = areTanksBalanced();
    context.strokeStyle = unlocked ? "#50e4c2" : "#596b79";
    context.lineWidth = 4;
    context.strokeRect(WIDTH - 58, FLOOR_Y - 95, 36, 95);
    context.fillStyle = unlocked ? "#50e4c2" : "#8798a5";
    context.beginPath();
    context.arc(WIDTH - 31, FLOOR_Y - 47, 3, 0, Math.PI * 2);
    context.fill();
    drawText("EXIT", WIDTH - 40, FLOOR_Y - 106, 11, "#c8dae8", "center");
  }

  function drawPlayer() {
    const player = state.player;
    const stride = reducedMotion ? 0 : player.grounded ? Math.sin(player.walkCycle) * 4 : -2;
    const armSwing = reducedMotion ? 0 : player.grounded ? Math.cos(player.walkCycle) * 2 : -3;
    const footY = player.y + player.height - 7;
    const recentlyHit = state.elapsed < state.hitFlashUntil;
    context.globalAlpha = recentlyHit ? 0.68 : 1;

    context.fillStyle = "#f2b860";
    context.fillRect(player.x + 5, player.y + 2, 19, 14);
    context.fillStyle = "#ffd88e";
    context.fillRect(player.x + 3, player.y, 21, 6);
    context.fillStyle = "#55d2e8";
    const visorX = player.facing > 0 ? player.x + 19 : player.x + 6;
    context.fillRect(visorX, player.y + 8, 4, 4);

    context.fillStyle = "#233e54";
    context.fillRect(player.x + 5, player.y + 16, 18, 17);
    context.fillRect(player.x + 1, player.y + 19 + armSwing, 5, 13);
    context.fillRect(player.x + 22, player.y + 19 - armSwing, 5, 13);
    context.fillRect(player.x + 5 + stride, footY - Math.max(0, stride), 7, 9);
    context.fillRect(player.x + 16 - stride, footY - Math.max(0, -stride), 7, 9);
    context.fillStyle = "#111d29";
    context.fillRect(player.x + 4 + stride, footY + 6 - Math.max(0, stride), 9, 3);
    context.fillRect(player.x + 15 - stride, footY + 6 - Math.max(0, -stride), 9, 3);
    context.globalAlpha = 1;
    if (recentlyHit) {
      context.strokeStyle = "#fff0c2";
      context.lineWidth = 2;
      context.strokeRect(player.x - 3, player.y - 3, player.width + 6, player.height + 6);
    }
  }

  function drawHud() {
    context.fillStyle = "#091725e8";
    context.fillRect(0, 0, WIDTH, 76);
    drawText(`SECTOR ${state.levelIndex + 1} / 5`, 25, 27, 12, "#6fd5ed");
    drawText(level.name.toUpperCase(), 25, 51, 16, "#e5f2ff");
    drawText(`TANKS BALANCED  ${state.tanks.filter((tank) => tank.pressure === tank.target).length}/${state.tanks.length}`,
      410, 28, 12, areTanksBalanced() ? "#50e4c2" : "#f1c36d");
    drawText(`TIME  ${formatTime(Math.max(0, level.timeLimit - state.elapsed))}`, 805, 28, 13, "#e5f2ff");
    drawText(`SCORE  ${state.score}`, 805, 52, 11, "#91a9bf");
    if (level.barriers.length) {
      const states = level.barriers.map((barrier) => getBarrierState(barrier).name);
      drawText(`BARRIERS  ${states.join(" / ")}`, 410, 51, 11, "#f2b860");
    } else {
      drawText(state.message, 410, 51, 11, "#91a9bf");
    }
    if (level.links.length) {
      drawText(`LINK STRAIN  ${Math.ceil(state.strain)} / ${PRESSURE_BLOWOUT_LIMIT}`,
        660, 51, 11, state.strain >= LINK_STRAIN_WARNING ? "#ff6d68" : "#91a9bf");
    }
    if (level.tremors) {
      const tremor = getTremorTiming();
      const label = tremor.active
        ? `TREMOR ACTIVE ${tremor.seconds.toFixed(1)}S`
        : `TREMOR IN ${tremor.seconds.toFixed(1)}S`;
      const color = tremor.active ? "#ff966d" : tremor.seconds < 2 ? "#f1c36d" : "#91a9bf";
      drawText(label, 658, 68, 9, color);
    }
    drawText(state.soundEnabled ? "SOUND ON · M" : "SOUND OFF · M",
      WIDTH - 24, 68, 9, state.soundEnabled ? "#91a9bf" : "#f1c36d", "right");
    if (level.links.length && state.strain >= LINK_STRAIN_WARNING) drawPressureWarning();
  }

  function drawPressureWarning() {
    const pulse = reducedMotion ? 0.18 : 0.12 + (Math.sin(state.elapsed * 8) + 1) * 0.07;
    context.globalAlpha = pulse;
    context.fillStyle = "#ff5364";
    context.fillRect(0, 76, WIDTH, 5);
    context.fillRect(0, HEIGHT - 5, WIDTH, 5);
    context.fillRect(0, 81, 5, HEIGHT - 86);
    context.fillRect(WIDTH - 5, 81, 5, HEIGHT - 86);
    context.globalAlpha = 1;
    drawText("CRITICAL LINK PRESSURE", WIDTH / 2, 101, 12, "#ff8c86", "center");
    drawText(state.message, WIDTH / 2, HEIGHT - 23, 12, "#b8cbdc", "center");
  }

  function drawOverlay(title, subtitle, prompt) {
    context.fillStyle = "#040a12c9";
    context.fillRect(0, 0, WIDTH, HEIGHT);
    drawText(title, WIDTH / 2, HEIGHT / 2 - 60, 34, "#e7f6ff", "center", 800);
    drawText(subtitle, WIDTH / 2, HEIGHT / 2 - 19, 17, "#55d2e8", "center", 600);
    drawText(prompt, WIDTH / 2, HEIGHT / 2 + 38, 13, "#f1c36d", "center", 700);
  }

  function drawResultDetails() {
    if (!state.lastResult) return;
    const { elapsedTime, points, bestTime, record } = state.lastResult;
    const label = record ? "NEW SECTOR RECORD" : `BEST ${formatTime(bestTime)}`;
    drawText(`TIME ${formatTime(elapsedTime)}  ·  +${points} POINTS  ·  ${label}`,
      WIDTH / 2, HEIGHT / 2 + 76, 13, "#b8cbdc", "center");
  }

  function drawFailureDetails() {
    const readings = state.tanks.map((tank, index) =>
      `${String.fromCharCode(65 + index)} ${tank.pressure}/${tank.target} BAR`).join("  ·  ");
    const bestTime = state.bestTimes[state.levelIndex];
    drawText(readings, WIDTH / 2, HEIGHT / 2 + 77, 12, "#d0dfec", "center");
    drawText(`TIME ${formatTime(Math.max(0, level.timeLimit - state.elapsed))} LEFT  ·  SCORE ${state.score}`,
      WIDTH / 2, HEIGHT / 2 + 101, 11, "#91a9bf", "center");
    if (level.links.length) {
      drawText(`LINK STRAIN ${Math.ceil(state.strain)} / ${PRESSURE_BLOWOUT_LIMIT}`,
        WIDTH / 2, HEIGHT / 2 + 124, 11, "#ff9c8b", "center");
    }
    if (bestTime !== null) {
      drawText(`SECTOR BEST ${formatTime(bestTime)}`, WIDTH / 2, HEIGHT / 2 + 147, 11, "#f1c36d", "center");
    }
  }

  function drawHelp() {
    const lines = [
      "MOVE  —  LEFT / RIGHT ARROWS OR A / D",
      "JUMP  —  SPACE, UP ARROW, OR W",
      "VALVES  —  E RAISES PRESSURE; SHIFT+E LOWERS IT",
      "MANOMETERS  —  MATCH EVERY TANK'S TARGET; WATCH LINK STRAIN",
      "BARRIERS  —  RED AND AMBER BLOCK; CROSS DURING CYAN",
      "ORE  —  JUMP OVER MOVING ROCKS; R RESTARTS THIS SECTOR",
    ];
    lines.forEach((line, index) => {
      drawText(line, WIDTH / 2, HEIGHT / 2 + 70 + index * 23, 12, "#d0dfec", "center");
    });
  }

  function drawText(text, x, y, size, color, align = "left", weight = 600) {
    context.fillStyle = color;
    context.font = `${weight} ${size}px "Segoe UI", system-ui, sans-serif`;
    context.textAlign = align;
    context.fillText(text, x, y, WIDTH - 32);
  }

  function formatTime(seconds) {
    const wholeSeconds = Math.ceil(seconds);
    return `${Math.floor(wholeSeconds / 60)}:${String(wholeSeconds % 60).padStart(2, "0")}`;
  }

  function clearInput() {
    keys.clear();
  }

  function handleVisibilityChange() {
    if (!document.hidden || state.screen !== "playing") return;
    clearInput();
    state.screen = "paused";
    announce("Paused while this tab was hidden. Press P or Enter to resume.");
  }

  function bindTouchControls() {
    const controls = {
      left: "arrowleft",
      right: "arrowright",
      jump: " ",
      interact: "e",
      pause: "p",
      sound: "m",
    };

    for (const button of document.querySelectorAll(".touch-control")) {
      const key = controls[button.dataset.control];
      if (!key) continue;

      if (key === "arrowleft" || key === "arrowright") {
        button.addEventListener("pointerdown", (event) => {
          event.preventDefault();
          if (button.setPointerCapture) button.setPointerCapture(event.pointerId);
          keys.add(key);
        });
        for (const eventName of ["pointerup", "pointercancel", "lostpointercapture"]) {
          button.addEventListener(eventName, () => keys.delete(key));
        }
      } else {
        button.addEventListener("click", () => {
          const event = { key, shiftKey: false, preventDefault() {} };
          handleKeyDown(event);
          handleKeyUp(event);
        });
      }
    }
  }

  let lastFrame = 0;
  function frame(timestamp) {
    const delta = lastFrame ? Math.min((timestamp - lastFrame) / 1000, 0.05) : 0;
    lastFrame = timestamp;
    update(delta);
    draw();
    window.requestAnimationFrame(frame);
  }

  window.addEventListener("keydown", handleKeyDown);
  window.addEventListener("keyup", handleKeyUp);
  window.addEventListener("blur", clearInput);
  window.addEventListener("resize", resizeCanvas);
  document.addEventListener("visibilitychange", handleVisibilityChange);
  bindTouchControls();
  canvas.addEventListener("pointerdown", () => canvas.focus());
  resizeCanvas();
  window.requestAnimationFrame(frame);
})();
