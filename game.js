"use strict";

const canvas = document.querySelector("#game-canvas");
const context = canvas.getContext("2d");

if (!context) {
  throw new Error("This browser does not support the 2D canvas context.");
}

function update() {
  // Game state updates will be added in a later phase.
}

function render() {
  context.clearRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = "#0b1c30";
  context.fillRect(0, 0, canvas.width, canvas.height);
}

function gameLoop() {
  update();
  render();
  window.requestAnimationFrame(gameLoop);
}

gameLoop();
