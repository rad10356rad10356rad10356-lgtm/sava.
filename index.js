
const {
  Client,
  GatewayIntentBits,
  SlashCommandBuilder,
  REST,
  Routes,
  EmbedBuilder
} = require('discord.js');

const {
  joinVoiceChannel,
  createAudioPlayer,
  createAudioResource,
  AudioPlayerStatus,
  StreamType,
  getVoiceConnection,
  entersState,
  VoiceConnectionStatus
} = require('@discordjs/voice');

const { Readable } = require('node:stream');
const path = require('node:path');

const ffmpegPath = require('ffmpeg-static');

if (ffmpegPath) {
  process.env.PATH =
    path.dirname(ffmpegPath) +
    path.delimiter +
    process.env.PATH;
}

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildVoiceStates
  ]
});

const music = new Map();

const commands = [
  new SlashCommandBuilder()
    .setName('play')
    .setDescription('Play an MP3 link')
    .addStringOption(option =>
      option.setName('url')
        .setDescription('Direct MP3 link')
        .setRequired(true)
    ),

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
    .setDescription('Change music volume')
    .addIntegerOption(option =>
      option.setName('amount')
        .setDescription('Volume from 0 to 100')
        .setMinValue(0)
        .setMaxValue(100)
        .setRequired(true)
    ),

  new SlashCommandBuilder()
    .setName('join')
    .setDescription('Join your voice channel'),

  new SlashCommandBuilder()
    .setName('leave')
    .setDescription('Leave voice channel')
].map(command => command.toJSON());

function getMusic(guildId) {
  if (!music.has(guildId)) {
    const player = createAudioPlayer();

    const data = {
      player,
      songs: [],
      volume: 50
    };

    player.on(AudioPlayerStatus.Idle, () => {
      playNext(guildId);
    });

    player.on('error', error => {
      console.error('Audio error:', error.message);
    });

    music.set(guildId, data);
  }

  return music.get(guildId);
}

async function connectToVoice(interaction) {
  const channel = interaction.member.voice.channel;

  if (!channel) {
    throw new Error('Join a voice channel first.');
  }

  let connection = getVoiceConnection(interaction.guild.id);

  if (connection && connection.joinConfig.channelId !== channel.id) {
    connection.destroy();
    connection = null;
  }

  if (!connection) {
    connection = joinVoiceChannel({
      channelId: channel.id,
      guildId: interaction.guild.id,
      adapterCreator: interaction.guild.voiceAdapterCreator,
      selfDeaf: true
    });
  }

  const data = getMusic(interaction.guild.id);
  connection.subscribe(data.player);

  return data;
}

async function connectToVoice(interaction) {

  if (!data || data.songs.length === 0) return;

  const url = data.songs.shift();

  try {
    const parsed = new URL(url);

    if (parsed.protocol !== 'https:') {
      throw new Error('Only HTTPS links are supported.');
    }

    const response = await fetch(url, {
      redirect: 'follow',
      signal: AbortSignal.timeout(20000)
    });

    const type = (
      response.headers.get('content-type') || ''
    ).split(';')[0].toLowerCase();

    const validMp3 =
      type === 'audio/mpeg' ||
      type === 'audio/mp3' ||
      (
        type === 'application/octet-stream' &&
        parsed.pathname.toLowerCase().endsWith('.mp3')
      );

    if (!response.ok || !response.body || !validMp3) {
      throw new Error('The link is not a supported MP3 file.');
    }

    const stream = Readable.fromWeb(response.body);

    const resource = createAudioResource(stream, {
      inputType: StreamType.Arbitrary,
      inlineVolume: true
    });

    resource.volume.setVolume(data.volume / 100);

    data.player.play(resource);

    console.log('Playing:', url);

  } catch (error) {
    console.error('Playback error:', error.message);
    playNext(guildId);
  }
}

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
  if (!interaction.isChatInputCommand()) return;

  const guildId = interaction.guildId;
  const command = interaction.commandName;

  try {
    if (command === 'play') {
      await interaction.deferReply();

      const data = await connectToVoice(interaction);
      const url = interaction.options.getString('url');

      data.songs.push(url);

      if (data.player.state.status === AudioPlayerStatus.Idle) {
        playNext(guildId);
      }

      return interaction.editReply(
        '🎵 Added to SAVA queue!'
      );
    }

    if (command === 'join') {
      await connectToVoice(interaction);
      return interaction.reply('SAVA joined your voice channel!');
    }

    if (command === 'leave') {
      const connection = getVoiceConnection(guildId);

      if (!connection) {
        return interaction.reply('SAVA is not connected.');
      }

      connection.destroy();
      music.delete(guildId);

      return interaction.reply('SAVA left the voice channel.');
    }

    const data = music.get(guildId);

    if (!data) {
      return interaction.reply({
        content: 'No music player is running.',
        ephemeral: true
      });
    }

    if (command === 'skip') {
      data.player.stop();
      return interaction.reply('⏭ Skipped!');
    }

    if (command === 'pause') {
      data.player.pause();
      return interaction.reply('⏸ Paused!');
    }

    if (command === 'resume') {
      data.player.unpause();
      return interaction.reply('▶ Resumed!');
    }

    if (command === 'stop') {
      data.songs = [];
      data.player.stop(true);
      return interaction.reply('⏹ Music stopped!');
    }

    if (command === 'volume') {
      const amount = interaction.options.getInteger('amount');

      data.volume = amount;

      const resource = data.player.state.resource;

      if (resource.volume) {
        resource.volume.setVolume(amount / 100);
      }

      return interaction.reply(`🔊 Volume: ${amount}%`);
    }

  } catch (error) {
    console.error(error);

    const message = error.message || 'Something went wrong.';

    if (interaction.deferred) {
      return interaction.editReply(message);
    }

    if (interaction.replied) {
      return interaction.followUp({
        content: message,
        ephemeral: true
      });
    }

    return interaction.reply({
      content: message,
      ephemeral: true
    });
  }
});

client.login(process.env.DISCORD_TOKEN);
