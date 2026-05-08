module.exports = {
  isRunning: false,
  lobbyOpen: false,
  phase: null,
  channelId: null,

  players: [],
  bootlickerKills: 0,

  nightActions: {
    bootlickerTarget: null,
    bestieTarget: null,
    hrTargets: []
  },

  votes: {},
  tieCandidates: [],

  statusMessageId: null
};