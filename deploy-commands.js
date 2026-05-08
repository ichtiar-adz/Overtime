require("dotenv").config();
const { REST, Routes, SlashCommandBuilder } = require("discord.js");

const commands = [
  new SlashCommandBuilder()
    .setName("overtime")
    .setDescription("OVERTIME: Corporate Battle")
    .addSubcommand(sub =>
      sub.setName("start")
        .setDescription("Bikin ruangan baru")
    )
    .addSubcommand(sub =>
      sub.setName("join")
        .setDescription("Join lemburan")
    )
    .addSubcommand(sub =>
      sub.setName("list")
        .setDescription("Lihat daftar karyawan")
    )
    .addSubcommand(sub =>
      sub.setName("begin")
        .setDescription("Mulai lembur (assign role)")
    )
].map(cmd => cmd.toJSON());

const rest = new REST({ version: "10" }).setToken(process.env.TOKEN);

(async () => {
  try {
    console.log("Deploying slash command...");
    await rest.put(
      // GANTI JADI guild untuk testing cepat
      Routes.applicationGuildCommands(process.env.CLIENT_ID, process.env.GUILD_ID),
      { body: commands }
    );
    console.log("Slash command siap dipakai 🔥");
  } catch (err) {
    console.error(err);
  }
})();
