const gameState = require("./gameState");
const gameData = require("./gameData");

function checkWinCondition(channel) {
  const bootlicker = gameState.players.find(
    p => p.role === "Bootlicker" && p.alive
  );
  const aliveWorkers = gameState.players.filter(
    p => p.alive && p.role !== "Bootlicker"
  );

  // === BOOTLICKER MENANG ===
  if (!aliveWorkers.length || gameState.bootlickerKills >= 2) {
    channel.send("🐍 **BOOTLICKER MENANG!**");
    channel.send(randomPick(gameData.bootlickerWin));

    endGame(channel);
    return true;
  }

  // === WORKERS MENANG ===
  if (!bootlicker) {
    channel.send("🧾 **WORKERS MENANG!**");
    channel.send(randomPick(gameData.workerWin));

    endGame(channel);
    return true;
  }

  return false;
}

// ===== END GAME + AUTO RESET =====
function endGame(channel) {
  gameState.isRunning = false;

  setTimeout(() => {
    resetGameState();
    channel.send("♻️ Game di-reset. Ketik `/overtime start` buat main lagi.");
  }, 5000);
}

function resetGameState() {
  gameState.lobbyOpen = false;
  gameState.phase = null;
  gameState.channelId = null;

  gameState.players.length = 0;
  gameState.bootlickerKills = 0;

  gameState.nightActions.bootlickerTarget = null;
  gameState.nightActions.bestieTarget = null;
  gameState.nightActions.hrTargets = [];

  gameState.votes = {};
  gameState.tieCandidates = [];
}

function randomPick(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

module.exports = { checkWinCondition };