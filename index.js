
const {
  Client,
  GatewayIntentBits,
  SlashCommandBuilder,
  REST,
  Routes,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle
} = require('discord.js');

const {
  joinVoiceChannel,
  getVoiceConnection
} = require('@discordjs/voice');

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildVoiceStates
  ]
});

const queues = new Map();

const commands = [
  new SlashCommandBuilder()
    .setName('join')
    .setDescription('Join your voice channel'),

  new SlashCommandBuilder()
    .setName('leave')
    .setDescription('Leave the voice channel'),

  new SlashCommandBuilder()
    .setName('music')
    .setDescription('Open SAVA music panel'),

  new SlashCommandBuilder()
    .setName('search')
    .setDescription('Search for a song')
    .addStringOption(option =>
      option
        .setName('name')
        .setDescription('Song name')
        .setRequired(true)
    )
].map(command => command.toJSON());

client.once('ready', async () => {
  console.log(`SAVA online as ${client.user.tag}`);

  const rest = new REST({ version: '10' })
    .setToken(process.env.DISCORD_TOKEN);

  await rest.put(
    Routes.applicationCommands(client.user.id),
    { body: commands }
  );

  console.log('SAVA commands registered');
});

client.on('interactionCreate', async interaction => {
  if (interaction.isChatInputCommand()) {

    if (interaction.commandName === 'join') {
      const channel = interaction.member.voice.channel;

      if (!channel) {
        return interaction.reply({
          content: 'Join a voice channel first.',
          ephemeral: true
        });
      }

      joinVoiceChannel({
        channelId: channel.id,
        guildId: interaction.guild.id,
        adapterCreator: interaction.guild.voiceAdapterCreator,
        selfDeaf: true
      });

      return interaction.reply('SAVA joined your voice channel!');
    }

    if (interaction.commandName === 'leave') {
      const connection = getVoiceConnection(interaction.guild.id);

      if (!connection) {
        return interaction.reply('SAVA is not connected.');
      }

      connection.destroy();
      return interaction.reply('SAVA left the voice channel.');
    }

    if (interaction.commandName === 'music') {
      const embed = new EmbedBuilder()
        .setColor(0x8A2BE2)
        .setTitle('SAVA MUSIC')
        .setDescription(
          'Welcome to SAVA Music\n\n' +
          '🎵 Search and discover music\n' +
          '📀 Manage your queue\n' +
          '⏯ Control playback\n\n' +
          'Playback requires a supported audio source.'
        )
        .setFooter({ text: 'SAVA • Music Experience' });

      const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId('previous')
          .setLabel('Previous')
          .setStyle(ButtonStyle.Secondary),

        new ButtonBuilder()
          .setCustomId('pause')
          .setLabel('Pause')
          .setStyle(ButtonStyle.Primary),

        new ButtonBuilder()
          .setCustomId('skip')
          .setLabel('Skip')
          .setStyle(ButtonStyle.Secondary),

        new ButtonBuilder()
          .setCustomId('queue')
          .setLabel('Queue')
          .setStyle(ButtonStyle.Success)
      );

      return interaction.reply({
        embeds: [embed],
        components: [row]
      });
    }

    if (interaction.commandName === 'search') {
      const name = interaction.options.getString('name');

      return interaction.reply({
        content:
          `🔎 Search request: **${name}**\n` +
          'YouTube discovery and supported playback will be connected in the next stage.'
      });
    }
  }

  if (interaction.isButton()) {
    const guildId = interaction.guildId;

    if (interaction.customId === 'queue') {
      const queue = queues.get(guildId) || [];

      return interaction.reply({
        content: queue.length
          ? queue.map((song, i) => `${i + 1}. ${song}`).join('\n')
          : 'The queue is empty.',
        ephemeral: true
      });
    }

    return interaction.reply({
      content: 'Playback controls will be connected to the audio player in the next stage.',
      ephemeral: true
    });
  }
});

client.login(process.env.DISCORD_TOKEN);
