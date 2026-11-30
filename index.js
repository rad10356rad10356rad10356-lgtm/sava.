
const {
  Client,
  GatewayIntentBits,
  SlashCommandBuilder,
  REST,
  Routes
} = require('discord.js');

const {
  joinVoiceChannel
} = require('@discordjs/voice');

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildVoiceStates
  ]
});

const commands = [
  new SlashCommandBuilder()
    .setName('join')
    .setDescription('Join your voice channel'),

  new SlashCommandBuilder()
    .setName('leave')
    .setDescription('Leave the voice channel')
].map(command => command.toJSON());

client.once('ready', async () => {
  console.log(`SAVA online: ${client.user.tag}`);

  const rest = new REST({ version: '10' })
    .setToken(process.env.DISCORD_TOKEN);

  await rest.put(
    Routes.applicationCommands(client.user.id),
    { body: commands }
  );

  console.log('SAVA commands registered');
});

client.on('interactionCreate', async interaction => {
  if (!interaction.isChatInputCommand()) return;

  if (interaction.commandName === 'join') {
    const channel = interaction.member.voice.channel;

    if (!channel) {
      return interaction.reply({
        content: 'You must join a voice channel first.',
        ephemeral: true
      });
    }

    try {
      joinVoiceChannel({
        channelId: channel.id,
        guildId: interaction.guild.id,
        adapterCreator: interaction.guild.voiceAdapterCreator,
        selfDeaf: true
      });

      await interaction.reply('SAVA joined your voice channel!');
    } catch (error) {
      console.error(error);
      await interaction.reply({
        content: 'Could not join the voice channel.',
        ephemeral: true
      });
    }
  }

  if (interaction.commandName === 'leave') {
    const { getVoiceConnection } = require('@discordjs/voice');
    const connection = getVoiceConnection(interaction.guild.id);

    if (!connection) {
      return interaction.reply('SAVA is not in a voice channel.');
    }

    connection.destroy();
    await interaction.reply('SAVA left the voice channel.');
  }
});

client.login(process.env.DISCORD_TOKEN);
