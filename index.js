
require("dotenv").config();

const {
  Client,
  GatewayIntentBits,
  REST,
  Routes,
  SlashCommandBuilder,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle
} = require("discord.js");

const { LavalinkManager } = require("lavalink-client");

// ================================
// ENV CHECK
// ================================

const required = [
  "DISCORD_TOKEN",
  "CLIENT_ID",
  "LAVALINK_HOST",
  "LAVALINK_PORT",
  "LAVALINK_PASSWORD"
];

for (const key of required) {
  if (!process.env[key]) {
    console.error(`Missing environment variable: ${key}`);
    process.exit(1);
  }
}

const PREFIX = process.env.PREFIX || "ش";

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildVoiceStates,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent
  ]
});

// ================================
// STORAGE
// ================================

const panels = new Map();

// ================================
// LAVALINK MANAGER
// ================================

client.lavalink = new LavalinkManager({
  nodes: [
    {
      id: "SAVA-LAVALINK",
      host: process.env.LAVALINK_HOST,
      port: Number(process.env.LAVALINK_PORT),
      authorization: process.env.LAVALINK_PASSWORD,
      secure: String(process.env.LAVALINK_SECURE ?? "true").toLowerCase() === "true"
    }
  ],

  sendToShard: (guildId, payload) => {
    const guild = client.guilds.cache.get(guildId);
    if (!guild) return;

    guild.shard.send(payload);
  },

  client: {
    id: process.env.CLIENT_ID,
    username: "SAVA"
  },

  autoSkip: true,

  playerOptions: {
    defaultSearchPlatform: "ytmsearch",
    onDisconnect: {
      autoReconnect: true,
      destroyPlayer: false
    },
    onEmptyQueue: {
      destroyAfterMs: 60000
    }
  },

  queueOptions: {
    maxPreviousTracks: 20
  }
});

// ================================
// LAVALINK EVENTS
// ================================

client.lavalink.on("nodeConnect", node => {
  console.log(`[LAVALINK] Connected: ${node.id}`);
});

client.lavalink.on("nodeDisconnect", (node, reason) => {
  console.error(`[LAVALINK] Disconnected: ${node.id}`, reason);
});

client.lavalink.on("nodeError", (node, error) => {
  console.error(`[LAVALINK] Node error: ${node.id}`);
  console.error(error);
});

// ================================
// SLASH COMMANDS
// ================================

const slashCommands = [
  new SlashCommandBuilder()
    .setName("join")
    .setDescription("يدخل SAVA إلى رومك الصوتي"),

  new SlashCommandBuilder()
    .setName("leave")
    .setDescription("يخرج SAVA من الروم الصوتي")
].map(command => command.toJSON());

// ================================
// HELPERS
// ================================

function duration(ms) {
  if (!Number.isFinite(ms) || ms <= 0) return "مباشر";

  const total = Math.floor(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;

  return h
    ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`
    : `${m}:${String(s).padStart(2, "0")}`;
}

function currentTrack(player) {
  return player?.queue?.current ||
    player?.queue?.tracks?.[0] ||
    null;
}

// ================================
// MUSIC CONTROL PANEL
// ================================

function controlRows(player) {
  const paused = Boolean(player?.paused);

  return [
    new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId("sava:pause")
        .setEmoji(paused ? "▶️" : "⏸️")
        .setStyle(ButtonStyle.Primary),

      new ButtonBuilder()
        .setCustomId("sava:skip")
        .setEmoji("⏭️")
        .setStyle(ButtonStyle.Secondary),

      new ButtonBuilder()
        .setCustomId("sava:stop")
        .setEmoji("⏹️")
        .setStyle(ButtonStyle.Danger),

      new ButtonBuilder()
        .setCustomId("sava:vol_down")
        .setEmoji("🔉")
        .setStyle(ButtonStyle.Secondary),

      new ButtonBuilder()
        .setCustomId("sava:vol_up")
        .setEmoji("🔊")
        .setStyle(ButtonStyle.Secondary)
    )
  ];
}

function panelEmbed(player, track, requester) {
  const title =
    track?.info?.title ||
    track?.title ||
    "لا توجد أغنية تعمل الآن";

  const author =
    track?.info?.author ||
    track?.author ||
    "SAVA Music";

  const uri = track?.info?.uri || track?.uri;

  const length =
    track?.info?.length ||
    track?.duration ||
    0;

  const embed = new EmbedBuilder()
    .setColor(0x7654C8)
    .setAuthor({ name: "SAVA • MUSIC PLAYER" })
    .setTitle(title.slice(0, 250))
    .setDescription(
      `**الفنان:** ${author}\n` +
      `**المدة:** ${duration(length)}\n` +
      `**الصوت:** ${player?.volume ?? 100}%\n` +
      `**الحالة:** ${
        player?.paused
          ? "متوقف مؤقتاً"
          : track
            ? "يعمل الآن"
            : "بانتظار أغنية"
      }`
    )
    .setFooter({
      text: requester
        ? `طلبها ${requester}`
        : "اكتب ش ثم اسم الأغنية للتشغيل"
    });

  if (uri) embed.setURL(uri);

  const artwork =
    track?.info?.artworkUrl ||
    track?.info?.artwork ||
    track?.artworkUrl;

  if (artwork) embed.setThumbnail(artwork);

  return embed;
}

async function updatePanel(guild, player, track, requester) {
  const saved = panels.get(guild.id);

  if (saved) {
    const channel = guild.channels.cache.get(saved.channelId);

    if (channel?.isTextBased()) {
      try {
        const message = await channel.messages.fetch(saved.messageId);

        await message.edit({
          embeds: [panelEmbed(player, track, requester)],
          components: controlRows(player)
        });

        return message;
      } catch {
        panels.delete(guild.id);
      }
    }
  }

  const channelId = player?.textChannelId;
  const channel = channelId
    ? guild.channels.cache.get(channelId)
    : null;

  if (!channel?.isTextBased()) return null;

  const message = await channel.send({
    embeds: [panelEmbed(player, track, requester)],
    components: controlRows(player)
  });

  panels.set(guild.id, {
    channelId: channel.id,
    messageId: message.id
  });

  return message;
}

// ================================
// PLAYER
// ================================

async function getOrCreatePlayer(guild, voiceChannel, textChannel) {
  const player =
    client.lavalink.getPlayer(guild.id) ||
    client.lavalink.createPlayer({
      guildId: guild.id,
      voiceChannelId: voiceChannel.id,
      textChannelId: textChannel.id,
      selfDeaf: false,
      volume: 75
    });

  player.voiceChannelId = voiceChannel.id;
  player.textChannelId = textChannel.id;

  if (!player.connected) {
    await player.connect();
  }

  return player;
}

// ================================
// SEARCH AND PLAY
// ================================

async function playSearch(message, query) {
  const memberVoice = message.member?.voice?.channel;

  if (!memberVoice) {
    return message.reply(
      "🎧 ادخل روم صوتي أولاً، أو استخدم `/join`."
    );
  }

  if (!client.lavalink.useable) {
    return message.reply(
      "⚠️ سيرفر Lavalink غير متصل حالياً. تحقق من بيانات الاتصال."
    );
  }

  const player = await getOrCreatePlayer(
    message.guild,
    memberVoice,
    message.channel
  );

  const result = await player.search(
    { query },
    message.author
  );

  if (!result?.tracks?.length) {
    return message.reply(
      "ما لقيت نتيجة. جرّب اسم أغنية أو رابطاً آخر."
    );
  }

  const track = result.tracks[0];

  await player.queue.add(track);

  if (!player.playing) {
    await player.play();
  }

  await updatePanel(
    message.guild,
    player,
    currentTrack(player) || track,
    message.author.username
  );

  return message.react("🎶").catch(() => {});
}

// ================================
// PREFIX COMMAND
// ================================

client.on("messageCreate", async message => {
  if (
    message.author.bot ||
    !message.guild ||
    !message.content.startsWith(PREFIX)
  ) return;

  const query = message.content
    .slice(PREFIX.length)
    .trim();

  if (!query) {
    return message.reply(
      `اكتب: \`${PREFIX} اسم الأغنية\``
    );
  }

  try {
    await playSearch(message, query);
  } catch (error) {
    console.error("[PLAY ERROR]", error);

    message.reply(
      "❌ صار خطأ أثناء تشغيل الأغنية. راجع Console."
    ).catch(() => {});
  }
});

// ================================
// INTERACTIONS
// ================================

client.on("interactionCreate", async interaction => {
  try {
    if (interaction.isChatInputCommand()) {
      const voice = interaction.member?.voice?.channel;

      if (!voice) {
        return interaction.reply({
          content: "🎧 ادخل روم صوتي أولاً.",
          ephemeral: true
        });
      }

      if (interaction.commandName === "join") {
        if (!client.lavalink.useable) {
          return interaction.reply({
            content: "⚠️ Lavalink غير متصل.",
            ephemeral: true
          });
        }

        const player = await getOrCreatePlayer(
          interaction.guild,
          voice,
          interaction.channel
        );

        await interaction.reply({
          content: `✅ دخلت **${voice.name}**. اكتب \`${PREFIX} اسم الأغنية\` للتشغيل.`
        });

        await updatePanel(
          interaction.guild,
          player,
          currentTrack(player),
          interaction.user.username
        );
      }

      if (interaction.commandName === "leave") {
        const player = client.lavalink.getPlayer(
          interaction.guildId
        );

        if (!player) {
          return interaction.reply({
            content: "أنا لست في روم صوتي.",
            ephemeral: true
          });
        }

        await interaction.reply({
          content: "👋 تم الخروج من الروم الصوتي."
        });

        await player.destroy();
        panels.delete(interaction.guildId);
      }

      return;
    }

    if (
      !interaction.isButton() ||
      !interaction.customId.startsWith("sava:")
    ) return;

    const player = client.lavalink.getPlayer(
      interaction.guildId
    );

    if (!player) {
      return interaction.reply({
        content: "لا يوجد مشغل نشط.",
        ephemeral: true
      });
    }

    const voice = interaction.member?.voice?.channel;

    if (!voice || voice.id !== player.voiceChannelId) {
      return interaction.reply({
        content: "لازم تكون في نفس الروم الصوتي للتحكم.",
        ephemeral: true
      });
    }

    await interaction.deferUpdate();

    switch (interaction.customId) {
      case "sava:pause":
        await player.pause(!player.paused);
        break;

      case "sava:skip":
        await player.skip();
        break;

      case "sava:stop":
        await player.queue.clear();
        await player.stopPlaying();
        break;

      case "sava:vol_down":
        await player.setVolume(
          Math.max(0, (player.volume || 75) - 10)
        );
        break;

      case "sava:vol_up":
        await player.setVolume(
          Math.min(100, (player.volume || 75) + 10)
        );
        break;
    }

    await updatePanel(
      interaction.guild,
      player,
      currentTrack(player),
      interaction.user.username
    );

  } catch (error) {
    console.error("[INTERACTION ERROR]", error);

    if (interaction.deferred || interaction.replied) {
      await interaction.followUp({
        content: "حدث خطأ أثناء تنفيذ العملية.",
        ephemeral: true
      }).catch(() => {});
    } else {
      await interaction.reply({
        content: "حدث خطأ أثناء تنفيذ العملية.",
        ephemeral: true
      }).catch(() => {});
    }
  }
});

// ================================
// DISCORD RAW VOICE DATA
// ================================

client.on("raw", data => {
  client.lavalink.sendRawData(data);
});

// ================================
// READY
// ================================

client.once("clientReady", async () => {
  console.log(`SAVA logged in as ${client.user.tag}`);

  try {
    await client.lavalink.init({
      id: client.user.id,
      username: client.user.username
    });

    const rest = new REST({ version: "10" })
      .setToken(process.env.DISCORD_TOKEN);

    await rest.put(
      Routes.applicationCommands(process.env.CLIENT_ID),
      { body: slashCommands }
    );

    console.log("Slash commands /join and /leave registered.");

  } catch (error) {
    console.error("[STARTUP ERROR]", error);
  }
});

// ================================
// ERROR HANDLING
// ================================

client.on("error", error => {
  console.error("[DISCORD ERROR]", error);
});

process.on("unhandledRejection", error => {
  console.error("[UNHANDLED REJECTION]", error);
});

// ================================
// LOGIN
// ================================

client.login(process.env.DISCORD_TOKEN);
