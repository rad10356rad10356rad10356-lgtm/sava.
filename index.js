
const {
  Client,
  GatewayIntentBits,
  SlashCommandBuilder,
  REST,
  Routes
} = require('discord.js');

const {
  LavalinkManager
} = require('lavalink-client');

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildVoiceStates
  ]
});

const lavalink = new LavalinkManager({
  nodes: [
    {
      id: 'SAVA-NODE',
      host: process.env.LAVALINK_HOST,
      port: Number(process.env.LAVALINK_PORT || 2333),
      authorization: process.env.LAVALINK_PASSWORD,
      secure: process.env.LAVALINK_SECURE === 'true'
    }
  ],

  sendToShard: (guildId, payload) => {
    const guild = client.guilds.cache.get(guildId);
    if (guild) guild.shard.send(payload);
  },

  client: {
    id: process.env.DISCORD_CLIENT_ID,
    username: 'SAVA'
  }
});

const commands = [
  new SlashCommandBuilder()
    .setName('play')
    .setDescription('Search and play a song')
    .addStringOption(option =>
      option.setName('name')
        .setDescription('Song name')
        .setRequired(true)
    ),

  new SlashCommandBuilder()
    .setName('join')
    .setDescription('Join your voice channel'),

  new SlashCommandBuilder()
    .setName('leave')
    .setDescription('Leave voice channel'),

  new SlashCommandBuilder()
    .setName('skip')
    .setDescription('Skip current song'),

  new SlashCommandBuilder()
    .setName('pause')
    .setDescription('Pause music'),

  new SlashCommandBuilder()
    .setName('resume')
    .setDescription('Resume music'),

  new SlashCommandBuilder()
    .setName('stop')
    .setDescription('Stop music'),

  new SlashCommandBuilder()
    .setName('volume')
    .setDescription('Change volume')
    .addIntegerOption(option =>
      option.setName('amount')
        .setDescription('Volume 0-100')
        .setMinValue(0)
        .setMaxValue(100)
        .setRequired(true)
    )
].map(command => command.toJSON());

client.once('ready', async () => {
  console.log(`SAVA online as ${client.user.tag}`);

  lavalink.init({
    id: client.user.id,
    username: client.user.username
  });

  const rest = new REST({ version: '10' })
    .setToken(process.env.DISCORD_TOKEN);

  await rest.put(
    Routes.applicationCommands(client.user.id),
    { body: commands }
  );

  console.log('SAVA commands registered');
});

client.on('raw', data => {
  lavalink.sendRawData(data);
});

client.on('voiceStateUpdate', (oldState, newState) => {
  if (oldState.id === client.user.id) {
    lavalink.sendRawData({
      type: 'VOICE_STATE_UPDATE',
      d: newState
    });
  }
});

client.on('interactionCreate', async interaction => {
  if (!interaction.isChatInputCommand()) return;

  const guildId = interaction.guildId;
  const command = interaction.commandName;

  try {
    const voiceChannel = interaction.member.voice.channel;

    if (command === 'join' || command === 'play') {
      if (!voiceChannel) {
        return interaction.reply({
          content: 'ادخل روم صوتي أولاً.',
          ephemeral: true
        });
      }

      await interaction.deferReply();

      let player = lavalink.getPlayer(guildId);

      if (!player) {
        player = lavalink.createPlayer({
          guildId,
          voiceChannelId: voiceChannel.id,
          textChannelId: interaction.channelId,
          selfDeaf: true,
          selfMute: false,
          volume: 50
        });

        await player.connect();
      }

      if (command === 'join') {
        return interaction.editReply(
          'SAVA joined your voice channel!'
        );
      }

      const name = interaction.options.getString('name');

      const result = await lavalink.search({
        query: name,
        source: 'ytsearch',
        requester: interaction.user
      });

      if (!result || !result.tracks || result.tracks.length === 0) {
        return interaction.editReply(
          'ما لقيت الأغنية، جرّب اسمًا آخر.'
        );
      }

      const track = result.tracks[0];

      player.queue.add(track);

      if (!player.playing && !player.paused) {
        await player.play();
      }

      return interaction.editReply(
        `🎵 تمت إضافة **${track.info.title}** إلى قائمة التشغيل!`
      );
    }

    const player = lavalink.getPlayer(guildId);

    if (!player) {
      return interaction.reply({
        content: 'SAVA is not playing anything.',
        ephemeral: true
      });
    }

    if (command === 'leave') {
      await player.destroy();
      return interaction.reply('SAVA left the voice channel.');
    }

    if (command === 'skip') {
      await player.skip();
      return interaction.reply('⏭ Skipped!');
    }

    if (command === 'pause') {
      await player.pause();
      return interaction.reply('⏸ Paused!');
    }

    if (command === 'resume') {
      await player.resume();
      return interaction.reply('▶ Resumed!');
    }

    if (command === 'stop') {
      player.queue.clear();
      await player.stopPlaying();
      return interaction.reply('⏹ Music stopped!');
    }

    if (command === 'volume') {
      const amount = interaction.options.getInteger('amount');
      await player.setVolume(amount);
      return interaction.reply(`🔊 Volume: ${amount}%`);
    }

  } catch (error) {
    console.error('SAVA ERROR:', error);

    const message = 'حدث خطأ أثناء تنفيذ الأمر. راجع سجلات Railway.';

    if (interaction.deferred || interaction.replied) {
      return interaction.editReply(message);
    }

    return interaction.reply({
      content: message,
      ephemeral: true
    });
  }
});

client.login(process.env.DISCORD_TOKEN);
