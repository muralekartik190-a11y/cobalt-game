"use strict";

(() => {
  const canvas = document.querySelector("#game-canvas");
  const context = canvas.getContext("2d");
  const status = document.querySelector("#game-status");
  const WIDTH = canvas.width;
  const HEIGHT = canvas.height;
  const FLOOR_Y = 540;
  const keys = new Set();

  if (!context) {
    throw new Error("This browser does not support the 2D canvas context.");
  }

  const level = {
    name: "Pressure Training",
    instruction: "Set the tank to 2 bar, then reach the exit.",
    timeLimit: 90,
    target: 2,
    valve: { x: 390, y: FLOOR_Y },
    tank: { x: 550, y: FLOOR_Y, pressure: 0 },
    platforms: [
      { x: 170, y: 430, width: 150 },
      { x: 650, y: 455, width: 145 },
    ],
  };

  const state = {
    screen: "title",
    elapsed: 0,
    score: 0,
    message: "",
    player: createPlayer(),
  };

  function createPlayer() {
    return { x: 70, y: FLOOR_Y - 42, width: 28, height: 42, vx: 0, vy: 0, grounded: true };
  }

  function announce(message) {
    if (status.textContent !== message) status.textContent = message;
  }

  function resetLevel() {
    state.elapsed = 0;
    state.player = createPlayer();
    level.tank.pressure = 0;
    state.screen = "playing";
    state.message = level.instruction;
    announce(state.message);
  }

  function begin() {
    resetLevel();
  }

  function handleKeyDown(event) {
    const key = event.key.toLowerCase();
    if (["arrowleft", "arrowright", "arrowup", " "].includes(key)) event.preventDefault();
    if (keys.has(key)) return;
    keys.add(key);

    if (state.screen === "title" && (key === "enter" || key === " ")) {
      begin();
      return;
    }

    if (state.screen === "playing") {
      if (key === "p" || key === "escape") {
        state.screen = "paused";
        announce("Paused. Press P or Escape to resume.");
      } else if (key === "r") {
        resetLevel();
      } else if (key === "e") {
        adjustPressure(event.shiftKey ? -1 : 1);
      } else if ((key === " " || key === "arrowup" || key === "w") && state.player.grounded) {
        state.player.vy = -620;
        state.player.grounded = false;
      }
    } else if (state.screen === "paused" && (key === "p" || key === "escape" || key === "enter")) {
      state.screen = "playing";
      announce(level.instruction);
    } else if (["level-complete", "game-over"].includes(state.screen) && (key === "enter" || key === "r")) {
      begin();
    }
  }

  function handleKeyUp(event) {
    keys.delete(event.key.toLowerCase());
  }

  function adjustPressure(direction) {
    const player = state.player;
    if (Math.abs(player.x + player.width / 2 - level.valve.x) > 65) {
      announce("Move close to the pressure valve to operate it.");
      return;
    }
    level.tank.pressure = Math.max(0, Math.min(5, level.tank.pressure + direction));
    announce(`Tank pressure set to ${level.tank.pressure} bar.`);
    if (level.tank.pressure === level.target) {
      state.message = "Pressure equalized. Reach the airlock.";
      announce(state.message);
    } else {
      state.message = level.instruction;
    }
  }

  function update(delta) {
    if (state.screen !== "playing") return;
    state.elapsed += delta;
    if (state.elapsed >= level.timeLimit) {
      state.screen = "game-over";
      announce("Shift timed out. Press R to retry.");
      return;
    }

    const player = state.player;
    const movingLeft = keys.has("arrowleft") || keys.has("a");
    const movingRight = keys.has("arrowright") || keys.has("d");
    player.vx = (Number(movingRight) - Number(movingLeft)) * 245;
    player.x += player.vx * delta;
    player.x = Math.max(16, Math.min(WIDTH - player.width - 16, player.x));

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
      if (
        player.vy >= 0 &&
        previousBottom <= platform.y &&
        bottom >= platform.y &&
        player.x + player.width > platform.x &&
        player.x < platform.x + platform.width
      ) {
        player.y = platform.y - player.height;
        player.vy = 0;
        player.grounded = true;
      }
    }

    if (level.tank.pressure === level.target && player.x + player.width >= WIDTH - 58) {
      state.screen = "level-complete";
      state.score += Math.max(0, Math.ceil(level.timeLimit - state.elapsed));
      announce("Pressure Training complete. Press Enter to play again.");
    }
  }

  function draw() {
    drawMine();
    if (state.screen === "title") drawOverlay("COBALT PRESSURE", "MINE ESCAPE", "PRESS ENTER TO START");
    else {
      drawWorld();
      if (state.screen === "paused") drawOverlay("SHIFT PAUSED", "Take a breath, miner.", "PRESS P TO RESUME");
      if (state.screen === "level-complete") drawOverlay("LEVEL CLEAR", "Pressure Training complete", "PRESS ENTER TO RESTART");
      if (state.screen === "game-over") drawOverlay("SHIFT FAILED", "The mine is still waiting.", "PRESS R TO RETRY");
    }
  }

  function drawMine() {
    const gradient = context.createLinearGradient(0, 0, 0, HEIGHT);
    gradient.addColorStop(0, "#10243b");
    gradient.addColorStop(1, "#07111d");
    context.fillStyle = gradient;
    context.fillRect(0, 0, WIDTH, HEIGHT);

    context.fillStyle = "#132b42";
    for (let i = 0; i < 15; i += 1) {
      const x = (i * 97 + 23) % WIDTH;
      const y = 110 + ((i * 67) % 310);
      context.beginPath();
      context.arc(x, y, 2 + (i % 3), 0, Math.PI * 2);
      context.fill();
    }
  }

  function drawWorld() {
    context.fillStyle = "#172b3b";
    context.fillRect(0, FLOOR_Y, WIDTH, HEIGHT - FLOOR_Y);
    context.fillStyle = "#527184";
    context.fillRect(0, FLOOR_Y, WIDTH, 5);

    for (const platform of level.platforms) {
      context.fillStyle = "#26445b";
      context.fillRect(platform.x, platform.y, platform.width, 12);
      context.fillStyle = "#527184";
      context.fillRect(platform.x, platform.y, platform.width, 3);
    }

    drawTank(level.tank);
    drawManometer(level.tank.pressure, level.target, 500, 300);
    drawValve(level.valve.x, level.valve.y);
    drawExit();
    drawPlayer();
    drawHud();
  }

  function drawTank(tank) {
    context.fillStyle = "#183d55";
    context.fillRect(tank.x - 34, tank.y - 112, 68, 112);
    context.strokeStyle = "#56c9e6";
    context.lineWidth = 3;
    context.strokeRect(tank.x - 34, tank.y - 112, 68, 112);
    context.fillStyle = "#0a1927";
    context.fillRect(tank.x - 8, tank.y - 95, 16, 68);
    const fillHeight = (tank.pressure / 5) * 64;
    context.fillStyle = "#36b9d1";
    context.fillRect(tank.x - 6, tank.y - 29 - fillHeight, 12, fillHeight);
    drawText(`${tank.pressure} BAR`, tank.x, tank.y - 119, 12, "#d8efff", "center");
  }

  function drawManometer(leftPressure, referencePressure, x, y) {
    const maximumHeight = 66;
    const leftLevel = y - 15 - (leftPressure / 5) * maximumHeight;
    const rightLevel = y - 15 - (referencePressure / 5) * maximumHeight;
    const bottom = y + 18;

    context.strokeStyle = "#8197a9";
    context.lineWidth = 12;
    context.lineCap = "round";
    context.beginPath();
    context.moveTo(x - 34, y - 78);
    context.lineTo(x - 34, y);
    context.quadraticCurveTo(x - 34, bottom, x, bottom);
    context.quadraticCurveTo(x + 34, bottom, x + 34, y);
    context.lineTo(x + 34, y - 78);
    context.stroke();

    context.strokeStyle = "#163c55";
    context.lineWidth = 5;
    context.beginPath();
    context.moveTo(x - 34, y - 75);
    context.lineTo(x - 34, leftLevel);
    context.lineTo(x - 25, bottom);
    context.lineTo(x + 25, bottom);
    context.lineTo(x + 34, rightLevel);
    context.lineTo(x + 34, y - 75);
    context.stroke();

    context.fillStyle = leftPressure === referencePressure ? "#55e0c1" : "#f2b860";
    context.fillRect(x - 41, leftLevel - 2, 14, 4);
    context.fillRect(x + 27, rightLevel - 2, 14, 4);
    drawText("COBALT-ALLOY U-TUBE", x, y - 98, 11, "#b8cbdc", "center");
    const difference = leftPressure - referencePressure;
    drawText(`ΔP ${difference > 0 ? "+" : ""}${difference} BAR`, x, bottom + 32, 12,
      difference === 0 ? "#55e0c1" : "#f2b860", "center");
  }

  function drawValve(x, y) {
    context.strokeStyle = "#8eb2c7";
    context.lineWidth = 5;
    context.beginPath();
    context.moveTo(x, y);
    context.lineTo(x, y - 45);
    context.stroke();
    context.fillStyle = "#f0ac51";
    context.beginPath();
    context.arc(x, y - 51, 15, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = "#1a2834";
    context.fillRect(x - 10, y - 53, 20, 4);
    drawText("E  VALVE", x, y - 78, 11, "#f5d6a5", "center");
  }

  function drawExit() {
    context.strokeStyle = level.tank.pressure === level.target ? "#50e4c2" : "#596b79";
    context.lineWidth = 4;
    context.strokeRect(WIDTH - 58, FLOOR_Y - 95, 36, 95);
    context.fillStyle = level.tank.pressure === level.target ? "#50e4c2" : "#8798a5";
    context.beginPath();
    context.arc(WIDTH - 31, FLOOR_Y - 47, 3, 0, Math.PI * 2);
    context.fill();
    drawText("EXIT", WIDTH - 40, FLOOR_Y - 106, 11, "#c8dae8", "center");
  }

  function drawPlayer() {
    const player = state.player;
    context.fillStyle = "#f2b860";
    context.fillRect(player.x + 5, player.y, 19, 18);
    context.fillStyle = "#233e54";
    context.fillRect(player.x, player.y + 17, player.width, player.height - 17);
    context.fillStyle = "#d9efff";
    context.fillRect(player.x + 18, player.y + 6, 3, 3);
  }

  function drawHud() {
    context.fillStyle = "#091725e8";
    context.fillRect(0, 0, WIDTH, 76);
    drawText("LEVEL 1 / 5", 26, 29, 13, "#6fd5ed");
    drawText(level.name.toUpperCase(), 26, 53, 17, "#e5f2ff");
    drawText(`TARGET  ${level.target} BAR`, 410, 31, 13, "#f1c36d");
    drawText(`TIME  ${formatTime(Math.max(0, level.timeLimit - state.elapsed))}`, 806, 31, 14, "#e5f2ff");
    drawText(`SCORE  ${state.score}`, 806, 55, 12, "#91a9bf");
    drawText(level.tank.pressure === level.target ? "PRESSURE BALANCED" : "PRESSURE DIFFERENCE", 410, 54, 12,
      level.tank.pressure === level.target ? "#50e4c2" : "#9bb0c4");
    drawText(state.message, WIDTH / 2, HEIGHT - 23, 13, "#b8cbdc", "center");
  }

  function drawOverlay(title, subtitle, prompt) {
    context.fillStyle = "#040a12c9";
    context.fillRect(0, 0, WIDTH, HEIGHT);
    drawText(title, WIDTH / 2, HEIGHT / 2 - 60, 36, "#e7f6ff", "center", 800);
    drawText(subtitle, WIDTH / 2, HEIGHT / 2 - 19, 18, "#55d2e8", "center", 600);
    drawText(prompt, WIDTH / 2, HEIGHT / 2 + 38, 14, "#f1c36d", "center", 700);
    if (state.screen === "title") {
      drawText("ARROWS / A D MOVE  ·  SPACE JUMP  ·  E USE VALVE", WIDTH / 2, HEIGHT / 2 + 87, 13, "#b4c6d6", "center");
      drawText("Match the tank pressure, then make it to the airlock.", WIDTH / 2, HEIGHT / 2 + 112, 13, "#91a9bf", "center");
    }
  }

  function drawText(text, x, y, size, color, align = "left", weight = 600) {
    context.fillStyle = color;
    context.font = `${weight} ${size}px "Segoe UI", system-ui, sans-serif`;
    context.textAlign = align;
    context.fillText(text, x, y);
  }

  function formatTime(seconds) {
    const wholeSeconds = Math.ceil(seconds);
    return `${Math.floor(wholeSeconds / 60)}:${String(wholeSeconds % 60).padStart(2, "0")}`;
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
  canvas.addEventListener("pointerdown", () => canvas.focus());
  window.requestAnimationFrame(frame);
})();
