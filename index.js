require("dotenv").config();
const { Client, GatewayIntentBits, Events,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle
} = require("discord.js");

const gameData = require("./gameData");
const gameState = require("./gameState");
const ROLES = ["Bootlicker", "HR Analyst", "Manager", "Bestie"];
const { checkWinCondition } = require("./winCondition");

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.DirectMessages
  ],
  partials: ["CHANNEL"] // wajib kalo mau DM
});

/* ================= UI Status ================= */

const { EmbedBuilder } = require("discord.js");

async function updateStatusBoard(channel) {
  const alive = gameState.players.filter(p => p.alive);
  const dead = gameState.players.filter(p => !p.alive);

  const embed = new EmbedBuilder()
    .setTitle("Status Karyawan")
    .setColor(0x2b2b2b)
    .setDescription(
      `**Fase:** ${gameState.phase}\n` +
      `**Masih kerja:** ${alive.length}\n` +
      `**Korban Gosip:** ${gameState.bootlickerKills}`
    )
    .addFields({
      name: "Players",
      value: gameState.players
        .map(p => `${p.alive ? "🟢" : "🔴"} ${p.username}`)
        .join("\n")
    })
    .setFooter({ text: "Lemburan tetap jalan." });

  // first time → send
  if (!gameState.statusMessageId) {
    const msg = await channel.send({ embeds: [embed] });
    gameState.statusMessageId = msg.id;
    return;
  }

  // update
  const msg = await channel.messages.fetch(gameState.statusMessageId);
  await msg.edit({ embeds: [embed] });
}

/* ================= UTIL ================= */

const shuffle = arr => arr.sort(() => Math.random() - 0.5);
const randomPick = arr => arr[Math.floor(Math.random() * arr.length)];
const findPlayer = id => gameState.players.find(p => p.id === id);
const getAlivePlayers = (except = null) =>
  gameState.players.filter(p => p.alive && p.id !== except);

/* ================= ROLE ================= */

function assignRoles(players) {
  let pool = [...ROLES];
  while (pool.length < players.length) pool.push("Worker");
  shuffle(pool);
  players.forEach((p, i) => p.role = pool[i]);
}

function getRoleDM(role) {
  return {
    Bootlicker: `🐍 **THE BOOTLICKER**
"Gue cuma nyamperin info kok."

Tujuan lo: 
👉 Pecat 2 orang lewat gosip malam.
👉 Jangan sampe ketauan.

Tips:
- Ngomong yakin.
- Lempar isu.
- Playing victim works.`,

    "HR Analyst": `📊 **HR ANALYST**
"Data gak pernah bohong, tapi bisa disembunyiin."

Setiap malam:
👉 Pilih 2 orang buat dianalisa.

Lo gak tau siapa Bootlicker-nya,
tapi lo tau kapan kantor mulai busuk.`,

    Manager: `🧑‍💼 **MANAGER**
"Gue gak mutusin, gue cuma ngarahin."

Power:
👉 Vote siang lo nilainya 2.
👉 Kalo seri, lo penentunya.

No night action.
Pressure tinggi, kuasa palsu. Yhaaa.`,

    Bestie: `🛡️ **BESTIE**
"Selama gue ada, dia aman."

Setiap malam:
👉 Belain 1 orang biar ga dipecat.
👉 Bisa lindungi diri sendiri (CUMA SEKALI).

Pilihannya selalu nyakitin.`,

    Worker: `🧾 **WORKER**
"Gue cuma kerja, bayar kos, pulang capek."

Lo gak punya power.
Modal lo cuma omongan dan insting.

Salah nuduh = beban dosa.`
  }[role];
}

/* ================= BUTTON HELPER ================= */

async function disableButtons(interaction) {
  const rows = interaction.message.components.map(row => {
    const r = ActionRowBuilder.from(row);
    r.components = row.components.map(b =>
      ButtonBuilder.from(b).setDisabled(true)
    );
    return r;
  });
  await interaction.message.edit({ components: rows });
}

function startCountdown(channel, seconds, label, onFinish) {
  let time = seconds;

  const interval = setInterval(async () => {
    time--;

    if (time <= 0) {
      clearInterval(interval);
      await channel.send(`⏱️ ${label} selesai.`);
      if (onFinish) onFinish();
    }
  }, 1000);
}

/* ================= NIGHT ================= */

async function sendNightDM(player) {
  const user = await client.users.fetch(player.id);

  if (["Manager", "Worker"].includes(player.role)) {
    return user.send("🌙 Tidur dulu. Besok ribut lagi.");
  }

  let targets = getAlivePlayers(player.id);
  if (player.role === "Bestie") targets = getAlivePlayers();

  const map = {
    Bootlicker: "kill",
    "HR Analyst": "hr",
    Bestie: "save"
  };

  const buttons = targets.map(p =>
    new ButtonBuilder()
      .setCustomId(`${map[player.role]}_${p.id}`)
      .setLabel(p.username)
      .setStyle(
        player.role === "Bootlicker"
          ? ButtonStyle.Danger
          : player.role === "Bestie"
          ? ButtonStyle.Success
          : ButtonStyle.Secondary
      )
  );

  const rows = [];
  while (buttons.length)
    rows.push(new ActionRowBuilder().addComponents(buttons.splice(0, 5)));

  await user.send({
    content: `🌙 **${player.role} Action**`,
    components: rows
  });
}

async function startNightPhase(channel) {
  gameState.phase = "night";

  await channel.send("🌙 **WAKTU LEMBUR TIBA**");
  await updateStatusBoard(channel);
  await channel.send(randomPick(gameData.nightStart));

  for (const p of gameState.players) {
    if (p.alive) await sendNightDM(p);
  }

  startCountdown(
    channel,
    60,
    "Tetap waspada...",
    async () => {
      if (gameState.phase === "night") {
        await resolveNight(client, channel);
        await updateStatusBoard(channel);
      }
    }
  );
}

async function resolveNight(client, channel) {
  const { bootlickerTarget, bestieTarget, hrTargets } = gameState.nightActions;

  let firedPlayer = null;
  let saved = false;

  if (bootlickerTarget) {
    if (bootlickerTarget === bestieTarget) {
      saved = true;
    } else {
      firedPlayer = findPlayer(bootlickerTarget);
      if (firedPlayer) {
        firedPlayer.alive = false;
        gameState.bootlickerKills++;
      }
    }
  }

  await channel.send("🌙 **HASIL LEMBUR**");

  if (firedPlayer) {
    await channel.send(randomPick(gameData.nightFired));
  } else if (saved) {
    await channel.send(randomPick(gameData.bestieSaved));
  } else {
    await channel.send(randomPick(gameData.noKillNight));
  }

  const hr = gameState.players.find(p => p.role === "HR Analyst" && p.alive);
  if (hr && hrTargets.length === 2) {
    const containsBootlicker = hrTargets.some(id => {
      const pl = findPlayer(id);
      return pl && pl.role === "Bootlicker";
    });
    try {
      const hrUser = await client.users.fetch(hr.id);
      await hrUser.send(
        containsBootlicker
          ? randomPick(gameData.hrResultPositive)
          : randomPick(gameData.hrResultNegative)
      );
    } catch (e) {
      console.log("Gagal kirim hasil HR");
    }
  }

  gameState.nightActions = { bootlickerTarget: null, bestieTarget: null, hrTargets: [] };

  if (!checkWinCondition(channel)) {
    // masuk day phase kalo belum ada pemenang
    gameState.phase = "day";
    await startDayPhase(channel);
  }
}

/* ================= DAY & VOTE ================= */

async function startDayPhase(channel) {
  gameState.phase = "discussion";

  await channel.send("☀️ **HARI BARU**");
  await channel.send(randomPick(gameData.discussionOpen));

  startCountdown(
    channel,
    120,
    "Diskusi",
    () => startVotingPhase(channel)
  );
}

async function startVotingPhase(channel) {
  gameState.phase = "voting";
  gameState.votes = {};

  await channel.send(randomPick(gameData.votingStart));

  startCountdown(
    channel,
    60,
    "Voting",
    () => resolveVoting(channel)
  );
}

async function resolveVoting(channel) {
  const tally = {};

  Object.values(gameState.votes).forEach(v => {
    tally[v.target] = (tally[v.target] || 0) + v.weight;
  });

  if (Object.keys(tally).length === 0) {
    await channel.send(randomPick(gameData.noVoteResult));
    await updateStatusBoard(channel);
    return startNightPhase(channel);
  }

  const maxVote = Math.max(...Object.values(tally));
  const top = Object.keys(tally).filter(id => tally[id] === maxVote);

  // TIDAK SERI
  if (top.length === 1) {
    const fired = findPlayer(top[0]);
    fired.alive = false;
    await channel.send(randomPick(gameData.dayFired));
    await updateStatusBoard(channel);
    return;
  }

  const manager = gameState.players.find(p => p.role === "Manager" && p.alive);
  if (!manager) {
    await channel.send(randomPick(gameData.tieNoManager));
    await updateStatusBoard(channel);
    return startNightPhase(channel);
  }

  gameState.phase = "manager_decision";
  gameState.tieCandidates = top;

  await channel.send(randomPick(gameData.tieManagerDecision));
  await updateStatusBoard(channel);

  const user = await client.users.fetch(manager.id);

  const buttons = top.map(id => {
    const p = findPlayer(id);
    return new ButtonBuilder()
      .setCustomId(`decide_${id}`)
      .setLabel(p.username)
      .setStyle(ButtonStyle.Danger);
  });

  const rows = [];
  while (buttons.length) {
    rows.push(new ActionRowBuilder().addComponents(buttons.splice(0, 5)));
  }

  await user.send({
    content: "Pilih siapa yang harus lo depak:",
    components: rows
  });
}

/* ================= INTERACTION ================= */

client.on(Events.InteractionCreate, async interaction => {
  if (interaction.isChatInputCommand()) {
    if (interaction.commandName !== "overtime") return;

    const sub = interaction.options.getSubcommand();

    if (sub === "start") {
      gameState.players = [];
      gameState.lobbyOpen = true;
      gameState.channelId = interaction.channelId;
      return interaction.reply("📂 Ruangan dibuka. Yang mau lembur silakan join.");
    }

    if (sub === "join") {
      if (gameState.players.some(p => p.id === interaction.user.id))
        return interaction.reply({ content: "Udah join, gausah ribet.", ephemeral: true });

      gameState.players.push({
        id: interaction.user.id,
        username: interaction.user.username,
        alive: true,
        role: null
      });

      return interaction.reply("Siap lembur, nih. Semangat.");
    }

    if (sub === "list") {
      if (gameState.players.length === 0) {
      return interaction.reply("Belum ada yang join, nih. Masih sepi.");
      }

      return interaction.reply(
      "📋 **Daftar Karyawan:**\n" +
      gameState.players
      .map((p, i) => `**${i + 1}.** ${p.username}`)
      .join("\n")
      );
}

    if (sub === "begin") {
      await interaction.deferReply();

      await interaction.editReply(
       `DEBUG:
        lobbyOpen: ${gameState.lobbyOpen}
        players: ${gameState.players.length}`
      );

      if (!gameState.lobbyOpen || gameState.players.length === 0) {
        return interaction.editReply("Belum boleh lembur, bos.");
      }

     if (gameState.players.length < 4) {
       return interaction.editReply("Minimal 4 orang biar ga sepi amat.");
     }

  gameState.isRunning = true;
  gameState.lobbyOpen = false;

  assignRoles(gameState.players);

  for (const p of gameState.players) {
    try {
      const u = await client.users.fetch(p.id);
      await u.send(getRoleDM(p.role));
    } catch (e) {
      console.log("Gagal DM", p.username);
    }
  }

  const channel = await client.channels.fetch(gameState.channelId);

  await interaction.editReply("🚨 **AYO LEMBUR**");
  await channel.send("🎭 Role udah dibagi. Cek DM lo pada.");

  gameState.phase = "night";
  startNightPhase(channel);
}


}

  if (interaction.isButton()) {
    const player = findPlayer(interaction.user.id);
    if (!player || !player.alive) return;

    const [type, targetId] = interaction.customId.split("_");

    if (gameState.phase === "night") {
      if (type === "kill" && player.role === "Bootlicker")
        gameState.nightActions.bootlickerTarget = targetId;

      if (type === "save" && player.role === "Bestie")
        gameState.nightActions.bestieTarget = targetId;

      if (type === "hr" && player.role === "HR Analyst") {
        const arr = gameState.nightActions.hrTargets;
        if (!arr.includes(targetId)) arr.push(targetId);
        if (arr.length > 2) arr.shift();
      }

      await interaction.deferUpdate();
      await disableButtons(interaction);
    }

    if (gameState.phase === "voting" && type === "vote") {
      if (gameState.votes[player.id]) return;
        gameState.votes[player.id] = {
        target: targetId,
        weight: player.role === "Manager" ? 2 : 1
      };
      await interaction.deferUpdate();
      await disableButtons(interaction);
    }


    if (gameState.phase === "manager_decision" && type === "decide") {
      findPlayer(targetId).alive = false;
      await interaction.deferUpdate();
      await disableButtons(interaction);
      const channel = await client.channels.fetch(gameState.channelId);
      await channel.send(randomPick(gameData.dayFired));
      startNightPhase(channel);
    }
  }
  if (!interaction.isButton()) return;
  const { customId, user } = interaction;

  if (customId.startsWith("decide_") && gameState.phase === "manager_decision") {
    const manager = gameState.players.find(
     p => p.role === "Manager" && p.id === user.id && p.alive
    );

    if (!manager) return interaction.reply({ content: "Bukan urusan lo.", ephemeral: true });

    const targetId = customId.split("_")[1];
    const fired = findPlayer(targetId);
    fired.alive = false;

    await interaction.reply({ content: "Keputusan dicatat.", ephemeral: true });
    const channel = await client.channels.fetch(gameState.channelId);
    await channel.send(randomPick(gameData.dayFired));

    gameState.tieCandidates = [];

    if (!checkWinCondition(channel)) {
      startNightPhase(channel);
    }
  }
});

client.once(Events.ClientReady, () =>
  console.log(`🤖 OVERTIME siap mengacau`)
);

client.login(process.env.TOKEN);