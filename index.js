const { Client, GatewayIntentBits, REST, Routes, SlashCommandBuilder } = require('discord.js');
const { joinVoiceChannel, createAudioPlayer, createAudioResource, AudioPlayerStatus } = require('@discordjs/voice');
const play = require('play-dl');

// يقرأ التوكن والـ ID من متغيرات البيئة (أو يأخذ القيمة الاحتياطية إن وُجدت)
const TOKEN = process.env.DISCORD_TOKEN;
const CLIENT_ID = process.env.CLIENT_ID || 'حط_الـ_Application_ID_هنا';

if (!TOKEN) {
  console.error('❌ لم يتم العثور على DISCORD_TOKEN في متغيرات البيئة! أضفه في إعدادات الاستضافة.');
  process.exit(1);
}

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildVoiceStates
  ]
});

// تعريف أوامر السلاش بنصوص مرتبة على سطر واحد
const commands = [
  new SlashCommandBuilder()
    .setName('play')
    .setDescription('تشغيل مقطع صوتي من اسم أو رابط')
    .addStringOption(option =>
      option
        .setName('query')
        .setDescription('اسم المقطع أو الرابط')
        .setRequired(true)
    ),
  new SlashCommandBuilder()
    .setName('skip')
    .setDescription('تخطي المقطع الحالي'),
  new SlashCommandBuilder()
    .setName('stop')
    .setDescription('إيقاف التشغيل وطرد البوت من الروم')
].map(cmd => cmd.toJSON());

const rest = new REST({ version: '10' }).setToken(TOKEN);

client.once('ready', async () => {
  console.log(`✅ تم تسجيل الدخول باسم: ${client.user.tag}`);
  try {
    await rest.put(Routes.applicationCommands(CLIENT_ID), { body: commands });
    console.log('✅ تم تسجيل أوامر السلاش بنجاح!');
  } catch (error) {
    console.error('❌ خطأ في تسجيل الأوامر:', error);
  }
});

const queues = new Map();

client.on('interactionCreate', async interaction => {
  if (!interaction.isChatInputCommand()) return;

  const voiceChannel = interaction.member?.voice?.channel;
  if (!voiceChannel) {
    return interaction.reply({ content: '❌ لازم تكون داخل روم صوتي أول!', ephemeral: true });
  }

  const guildId = interaction.guild.id;

  if (interaction.commandName === 'play') {
    await interaction.deferReply();
    const query = interaction.options.getString('query');

    let serverQueue = queues.get(guildId);
    if (!serverQueue) {
      serverQueue = {
        connection: joinVoiceChannel({
          channelId: voiceChannel.id,
          guildId: guildId,
          adapterCreator: interaction.guild.voiceAdapterCreator,
        }),
        player: createAudioPlayer(),
        songs: []
      };
      serverQueue.connection.subscribe(serverQueue.player);
      queues.set(guildId, serverQueue);

      serverQueue.player.on(AudioPlayerStatus.Idle, () => {
        serverQueue.songs.shift();
        if (serverQueue.songs.length > 0) {
          playSong(guildId, serverQueue.songs[0]);
        } else {
          serverQueue.connection.destroy();
          queues.delete(guildId);
        }
      });

      serverQueue.player.on('error', error => {
        console.error('❌ خطأ في مشغل الصوت:', error);
        serverQueue.songs.shift();
        if (serverQueue.songs.length > 0) {
          playSong(guildId, serverQueue.songs[0]);
        }
      });
    }

    try {
      const searchResult = await play.search(query, { limit: 1 });
      if (!searchResult.length) {
        return interaction.editReply('❌ ما لقيت أي نتيجة لهذا البحث!');
      }

      const song = { title: searchResult[0].title, url: searchResult[0].url };
      serverQueue.songs.push(song);

      if (serverQueue.songs.length === 1) {
        await playSong(guildId, song);
        await interaction.editReply(`🎶 يشتغل الآن: **${song.title}**`);
      } else {
        await interaction.editReply(`✅ تمت الإضافة لقائمة الانتظار: **${song.title}**`);
      }
    } catch (err) {
      console.error('❌ خطأ أثناء جلب المقطع:', err);
      await interaction.editReply('❌ حدث خطأ أثناء جلب المقطع.');
    }
  }

  if (interaction.commandName === 'skip') {
    const serverQueue = queues.get(guildId);
    if (!serverQueue) {
      return interaction.reply({ content: '❌ ما فيه شيء شغال حالياً.', ephemeral: true });
    }
    serverQueue.player.stop();
    await interaction.reply('⏭️ تم تخطي المقطع.');
  }

  if (interaction.commandName === 'stop') {
    const serverQueue = queues.get(guildId);
    if (!serverQueue) {
      return interaction.reply({ content: '❌ البوت مو شغال أصلاً.', ephemeral: true });
    }
    serverQueue.songs = [];
    serverQueue.connection.destroy();
    queues.delete(guildId);
    await interaction.reply('⏹️ تم إيقاف التشغيل وخروج البوت.');
  }
});

async function playSong(guildId, song) {
  const serverQueue = queues.get(guildId);
  if (!serverQueue) return;
  try {
    const stream = await play.stream(song.url);
    const resource = createAudioResource(stream.stream, { inputType: stream.type });
    serverQueue.player.play(resource);
  } catch (error) {
    console.error('❌ خطأ في تشغيل الصوت:', error);
    serverQueue.songs.shift();
    if (serverQueue.songs.length > 0) {
      playSong(guildId, serverQueue.songs[0]);
    }
  }
}

client.login(TOKEN);
