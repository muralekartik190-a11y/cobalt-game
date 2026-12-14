"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const gameSource = fs.readFileSync(path.join(__dirname, "..", "game.js"), "utf8");

function createGame(storage = new Map(), options = {}) {
  const listeners = new Map();
  const scheduledFrames = [];
  const renderedText = new Set();
  const lastFrameText = new Set();
  const lastFramePalette = [];
  const rectangles = [];
  const rectangleColors = [];
  const strokeColors = [];
  const documentListeners = new Map();
  const touchListeners = new Map();
  const status = { textContent: "Ready for your shift." };
  let documentHidden = false;
  const audioStats = { contexts: 0, started: 0, stopped: 0 };
  let timestamp = 0;
  const context = {
    createLinearGradient() {
      lastFrameText.clear();
      lastFramePalette.length = 0;
      return {
        addColorStop(offset, color) {
          lastFramePalette.push(color);
        },
      };
    },
    fillRect(...coordinates) {
      rectangles.push(coordinates);
      rectangleColors.push(this.fillStyle);
    },
    strokeRect() {
      strokeColors.push(this.strokeStyle);
    },
    clearRect() {},
    beginPath() {},
    arc() {},
    fill() {},
    stroke() {},
    moveTo() {},
    lineTo() {},
    quadraticCurveTo() {},
    closePath() {},
    save() {},
    restore() {},
    translate() {},
    setTransform() {},
    fillText(text) {
      renderedText.add(String(text));
      lastFrameText.add(String(text));
    },
  };
  const canvas = {
    width: 960,
    height: 600,
    getContext: () => context,
    addEventListener() {},
    focus() {},
  };
  const touchControls = ["left", "right", "jump", "interact", "pause", "sound"].map((control) => {
    const listeners = new Map();
    touchListeners.set(control, listeners);
    return {
      dataset: { control },
      addEventListener(name, callback) {
        listeners.set(name, callback);
      },
      setPointerCapture() {},
    };
  });
  const localStorage = {
    getItem(key) {
      if (options.storageReadError) throw new Error("storage unavailable");
      return storage.has(key) ? storage.get(key) : null;
    },
    setItem(key, value) {
      if (options.storageWriteError) throw new Error("storage quota exceeded");
      storage.set(key, value);
    },
    removeItem(key) {
      if (options.storageWriteError) throw new Error("storage unavailable");
      storage.delete(key);
    },
  };
  class MockAudioContext {
    constructor() {
      audioStats.contexts += 1;
      this.currentTime = 0;
      this.destination = {};
      this.state = "running";
    }

    createOscillator() {
      return {
        frequency: { value: 0 },
        connect() {},
        start() {
          audioStats.started += 1;
        },
        stop() {
          audioStats.stopped += 1;
        },
      };
    }

    createGain() {
      return {
        gain: {
          setValueAtTime() {},
          exponentialRampToValueAtTime() {},
        },
        connect() {},
      };
    }
  }
  const window = {
    devicePixelRatio: 2,
    localStorage,
    matchMedia() {
      return { matches: Boolean(options.reducedMotion) };
    },
    addEventListener(name, callback) {
      listeners.set(name, callback);
    },
    requestAnimationFrame(callback) {
      scheduledFrames.push(callback);
    },
  };
  if (options.audio) window.AudioContext = MockAudioContext;
  const document = {
    get hidden() {
      return documentHidden;
    },
    addEventListener(name, callback) {
      documentListeners.set(name, callback);
    },
    querySelector(selector) {
      return selector === "#game-canvas" ? canvas : status;
    },
    querySelectorAll() {
      return touchControls;
    },
  };

  vm.runInNewContext(gameSource, { document, window });

  function advance(milliseconds) {
    const steps = Math.ceil(milliseconds / 20);
    const stepDuration = milliseconds / steps;
    for (let index = 0; index < steps; index += 1) {
      const callback = scheduledFrames.shift();
      assert.ok(callback, "game loop should schedule the next frame");
      timestamp += stepDuration;
      callback(timestamp);
    }
  }

  function keyDown(key, shiftKey = false) {
    listeners.get("keydown")({
      key,
      shiftKey,
      preventDefault() {},
    });
  }

  function keyUp(key) {
    listeners.get("keyup")({ key });
  }

  function press(key, shiftKey = false) {
    keyDown(key, shiftKey);
    keyUp(key);
  }

  function move(key, milliseconds) {
    keyDown(key);
    advance(milliseconds);
    keyUp(key);
  }

  function setHidden(hidden) {
    documentHidden = hidden;
    documentListeners.get("visibilitychange")();
  }

  function touch(control, eventName) {
    const listener = touchListeners.get(control).get(eventName);
    assert.ok(listener, `${control} should have a ${eventName} handler`);
    listener({ pointerId: 1, preventDefault() {} });
  }

  return {
    advance,
    audioStats,
    canvas,
    keyDown,
    keyUp,
    lastFrameText,
    lastFramePalette,
    move,
    press,
    rectangleColors,
    rectangles,
    renderedText,
    setHidden,
    status,
    storage,
    strokeColors,
    touch,
  };
}

test("campaign unlocks sequentially and persists progress", () => {
  const storage = new Map();
  const game = createGame(storage);
  assert.equal(game.canvas.width, 1920);
  assert.equal(game.canvas.height, 1200);
  game.advance(20);
  assert.ok(game.renderedText.has("COBALT PRESSURE"));

  game.press("5");
  game.press("Enter");
  assert.match(game.status.textContent, /Set tank A to 2 bar/);

  game.move("ArrowRight", 1000);
  game.press("e");
  game.press("e", true);
  game.press("e");
  game.press("e");
  assert.match(game.status.textContent, /Pressure balanced/);

  game.press("p");
  assert.match(game.status.textContent, /Paused/);
  game.advance(120000);
  assert.match(game.status.textContent, /Paused/);
  game.press("p");
  game.press("r");
  assert.match(game.status.textContent, /Set tank A to 2 bar/);

  game.move("ArrowRight", 1000);
  game.press("e");
  game.press("e");
  game.move("ArrowRight", 2400);
  assert.match(game.status.textContent, /Sector 2 unlocked/);
  assert.equal(JSON.parse(storage.get("cobalt-pressure-mine-escape")).unlockedLevel, 2);

  const returningPlayer = createGame(storage);
  returningPlayer.advance(20);
  assert.ok(returningPlayer.renderedText.has("2  OPEN"));
  assert.ok(returningPlayer.renderedText.has("5  LOCKED"));
  returningPlayer.press("5");
  returningPlayer.press("Enter");
  assert.match(returningPlayer.status.textContent, /Set tank A to 3 bar/);
  returningPlayer.advance(20);
  assert.ok([...returningPlayer.renderedText].some((text) => text.startsWith("BARRIERS")));
});

test("linked pressure blowout is announced after sustained imbalance", () => {
  const storage = new Map([
    ["cobalt-pressure-mine-escape", JSON.stringify({ unlockedLevel: 3, score: 0 })],
  ]);
  const game = createGame(storage);
  game.press("Enter");
  game.move("ArrowRight", 900);
  game.press("e");
  game.press("e");
  game.advance(25000);
  assert.match(game.status.textContent, /PRESSURE BLOWOUT/);
  assert.ok([...game.lastFrameText].some((text) => text.includes("A 2/2 BAR")));
  assert.ok([...game.lastFrameText].some((text) => text.startsWith("LINK STRAIN")));
  assert.ok(game.lastFrameText.has("CRITICAL LINK PRESSURE"));
});

test("miner gait animates and facing changes with movement direction", () => {
  const game = createGame();
  game.press("Enter");
  game.keyDown("ArrowRight");
  game.advance(300);
  const walkingFrame = game.rectangles.slice(-11, -1);
  game.advance(150);
  const nextWalkingFrame = game.rectangles.slice(-11, -1);
  assert.notEqual(
    walkingFrame[6][0] - walkingFrame[3][0],
    nextWalkingFrame[6][0] - nextWalkingFrame[3][0],
  );

  game.keyUp("ArrowRight");
  game.keyDown("ArrowLeft");
  game.advance(20);
  const leftFacingFrame = game.rectangles.slice(-11, -1);
  assert.notEqual(
    nextWalkingFrame[2][0] - nextWalkingFrame[3][0],
    leftFacingFrame[2][0] - leftFacingFrame[3][0],
  );
});

test("nearby valves and pressure changes have visible guidance", () => {
  const game = createGame();
  game.press("Enter");
  game.move("ArrowRight", 1000);
  game.advance(20);
  assert.ok(game.renderedText.has("E INCREASE · SHIFT+E LOWER"));

  game.press("e");
  game.advance(20);
  assert.ok(game.renderedText.has("+1 BAR"));
  game.press("e", true);
  game.advance(20);
  assert.ok(game.renderedText.has("-1 BAR"));
});

test("tank fluid display eases toward the selected pressure", () => {
  const game = createGame();
  game.press("Enter");
  game.move("ArrowRight", 1000);
  game.press("e");
  game.press("e");

  function fluidHeight() {
    let height = 0;
    for (let index = 0; index < game.rectangles.length; index += 1) {
      if (game.rectangleColors[index] === "#36b9d1") height = game.rectangles[index][3];
    }
    return height;
  }

  game.advance(20);
  const initialFlowHeight = fluidHeight();
  game.advance(200);
  assert.ok(fluidHeight() > initialFlowHeight);
});

test("barriers show their color state and countdown through each phase", () => {
  const storage = new Map([
    ["cobalt-pressure-mine-escape", JSON.stringify({ unlockedLevel: 2, score: 0 })],
  ]);
  const game = createGame(storage);
  game.press("Enter");
  game.advance(20);
  assert.ok([...game.lastFrameText].some((text) => /^RED \|\|\|/.test(text)));

  game.advance(2000);
  assert.ok([...game.lastFrameText].some((text) => /^AMBER \/\/\//.test(text)));
  game.advance(1600);
  assert.ok([...game.lastFrameText].some((text) => /^CYAN ooo/.test(text)));
});

test("switching tabs pauses the active shift until the player resumes", () => {
  const game = createGame();
  game.press("Enter");
  game.keyDown("ArrowRight");
  game.setHidden(true);
  assert.match(game.status.textContent, /Paused while this tab was hidden/);

  game.advance(120000);
  game.setHidden(false);
  game.press("Enter");
  assert.match(game.status.textContent, /Set tank A to 2 bar/);
});

test("touch controls move the miner and operate nearby valves", () => {
  const game = createGame();
  game.press("Enter");
  game.touch("right", "pointerdown");
  game.advance(1000);
  game.touch("right", "pointerup");
  game.touch("interact", "click");
  assert.match(game.status.textContent, /Tank A set to 1 bar/);
});

test("title-sector cards navigate only through unlocked sectors", () => {
  const storage = new Map([
    ["cobalt-pressure-mine-escape", JSON.stringify({ unlockedLevel: 2, score: 0 })],
  ]);
  const game = createGame(storage);
  game.press("ArrowLeft");
  assert.match(game.status.textContent, /Selected sector 1/);
  game.press("Enter");
  assert.match(game.status.textContent, /Set tank A to 2 bar/);
});

test("sector results report personal best time and persist score", () => {
  const storage = new Map();
  const game = createGame(storage);
  game.press("Enter");
  game.advance(5000);
  game.move("ArrowRight", 1000);
  game.press("e");
  game.press("e");
  game.move("ArrowRight", 2400);
  const firstResult = JSON.parse(storage.get("cobalt-pressure-mine-escape"));
  const firstBest = firstResult.bestTimes[0];
  assert.ok(firstBest > 4);
  assert.ok(firstResult.score > 0);

  game.press("r");
  game.move("ArrowRight", 1000);
  game.press("e");
  game.press("e");
  game.move("ArrowRight", 2400);
  const improvedResult = JSON.parse(storage.get("cobalt-pressure-mine-escape"));
  assert.ok(improvedResult.bestTimes[0] < firstBest);
  assert.ok([...game.renderedText].some((text) => text.includes("NEW SECTOR RECORD")));

  const sectorTerminal = createGame(storage);
  sectorTerminal.advance(20);
  assert.ok(sectorTerminal.renderedText.has(`BEST 0:${String(improvedResult.bestTimes[0]).padStart(2, "0")}`));
});

test("campaign reset requires confirmation and clears saved unlocks", () => {
  const storage = new Map([
    ["cobalt-pressure-mine-escape", JSON.stringify({ unlockedLevel: 4, score: 1200 })],
  ]);
  const game = createGame(storage);
  game.press("x");
  assert.match(game.status.textContent, /Press X again/);
  assert.equal(JSON.parse(storage.get("cobalt-pressure-mine-escape")).unlockedLevel, 4);
  game.press("ArrowRight");
  game.press("x");
  game.press("x");
  assert.equal(storage.has("cobalt-pressure-mine-escape"), false);
  assert.match(game.status.textContent, /progress reset/);
  game.press("Enter");
  assert.match(game.status.textContent, /Set tank A to 2 bar/);
});

test("storage failures are reported without preventing a playable session", () => {
  const malformedStorage = new Map([
    ["cobalt-pressure-mine-escape", "{broken json"],
  ]);
  const unreadable = createGame(malformedStorage);
  assert.match(unreadable.status.textContent, /Saved progress could not be read/);
  unreadable.press("Enter");
  assert.match(unreadable.status.textContent, /Set tank A to 2 bar/);

  const unwritable = createGame(new Map(), { storageWriteError: true });
  unwritable.press("Enter");
  unwritable.move("ArrowRight", 1000);
  unwritable.press("e");
  unwritable.press("e");
  unwritable.move("ArrowRight", 2400);
  assert.match(unwritable.status.textContent, /Progress could not be saved/);
});

test("invalid saved unlock values cannot bypass sequential progression", () => {
  const storage = new Map([
    ["cobalt-pressure-mine-escape", JSON.stringify({ unlockedLevel: 99, score: -10 })],
  ]);
  const game = createGame(storage);
  assert.match(game.status.textContent, /invalid; access reset to sector 1/);
  game.advance(20);
  assert.ok(game.lastFrameText.has("1  OPEN"));
  assert.ok(game.lastFrameText.has("2  LOCKED"));
  game.press("Enter");
  assert.match(game.status.textContent, /Set tank A to 2 bar/);
});

test("pressure valves report limits instead of implying a change", () => {
  const game = createGame();
  game.press("Enter");
  game.move("ArrowRight", 1000);
  game.press("e", true);
  assert.match(game.status.textContent, /already at the minimum \(0 bar\)/);
  for (let index = 0; index < 5; index += 1) game.press("e");
  game.press("e");
  assert.match(game.status.textContent, /already at the maximum \(5 bar\)/);
  game.advance(20);
  assert.ok(![...game.lastFrameText].some((text) => /[+-]1 BAR/.test(text)));
  game.press("e", true);
  assert.match(game.status.textContent, /Tank A set to 4 bar/);
});

test("ore collisions apply a brief, visible knockback effect", () => {
  const storage = new Map([
    ["cobalt-pressure-mine-escape", JSON.stringify({ unlockedLevel: 4, score: 0 })],
  ]);
  const game = createGame(storage);
  game.press("Enter");
  game.move("ArrowRight", 2100);
  assert.match(game.status.textContent, /Ore tremor/);
  assert.ok(game.strokeColors.includes("#fff0c2"));
});

test("field guide suspends gameplay and returns to the previous screen", () => {
  const game = createGame();
  game.press("Enter");
  game.press("?");
  assert.match(game.status.textContent, /Field guide open/);
  game.advance(120000);
  game.press("Escape");
  assert.match(game.status.textContent, /Set tank A to 2 bar/);

  game.press("p");
  game.press("?");
  game.press("Escape");
  assert.match(game.status.textContent, /Paused/);
});

test("jump input just before landing is buffered into the next jump", () => {
  const game = createGame();
  game.press("Enter");
  game.press(" ");
  game.advance(700);
  game.press(" ");
  game.advance(120);
  const playerTorso = game.rectangles.slice(-11, -1)[3];
  assert.ok(playerTorso[1] < 514, "buffered jump should already be rising after landing");
});

test("reduced-motion preference removes gait movement without disabling play", () => {
  const game = createGame(new Map(), { reducedMotion: true });
  game.press("Enter");
  game.keyDown("ArrowRight");
  game.advance(300);
  const firstFrame = game.rectangles.slice(-11, -1);
  game.advance(150);
  const nextFrame = game.rectangles.slice(-11, -1);
  assert.equal(firstFrame[6][0] - firstFrame[3][0], nextFrame[6][0] - nextFrame[3][0]);
  assert.ok(nextFrame[3][0] > firstFrame[3][0]);
});

test("magnetic sectors show a live tremor countdown", () => {
  const storage = new Map([
    ["cobalt-pressure-mine-escape", JSON.stringify({ unlockedLevel: 4, score: 0 })],
  ]);
  const game = createGame(storage);
  game.press("Enter");
  game.advance(20);
  assert.ok([...game.lastFrameText].some((text) => text.startsWith("TREMOR ACTIVE")));

  game.advance(2500);
  assert.ok([...game.lastFrameText].some((text) => text.startsWith("TREMOR IN")));
});

test("each sector uses a distinct cave environment palette", () => {
  const storage = new Map([
    ["cobalt-pressure-mine-escape", JSON.stringify({ unlockedLevel: 2, score: 0 })],
  ]);
  const game = createGame(storage);
  game.advance(20);
  const barrierSectorPalette = [...game.lastFramePalette];
  game.press("ArrowLeft");
  game.advance(20);
  assert.notDeepEqual(game.lastFramePalette, barrierSectorPalette);
});

test("sound effects can be muted and re-enabled", () => {
  const game = createGame(new Map(), { audio: true });
  game.press("Enter");
  game.move("ArrowRight", 1000);
  game.press("e");
  assert.equal(game.audioStats.started, 1);

  game.press("m");
  assert.match(game.status.textContent, /muted/);
  game.press("e");
  assert.equal(game.audioStats.started, 1);
  game.touch("sound", "click");
  assert.match(game.status.textContent, /enabled/);
  assert.equal(game.audioStats.started, 2);
});
