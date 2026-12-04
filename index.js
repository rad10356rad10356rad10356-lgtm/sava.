const { Client, GatewayIntentBits } = require('discord.js');
const {
  joinVoiceChannel,
  createAudioPlayer,
  createAudioResource,
  AudioPlayerStatus
} = require('@discordjs/voice');
const play = require('play-dl');

const TOKEN = process.env.DISCORD_TOKEN;
const PREFIX = 'ش';

if (!TOKEN) {
  console.error('❌ لم يتم العثور على DISCORD_TOKEN في متغيرات البيئة!');
  process.exit(1);
}

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.GuildVoiceStates
  ]
});

client.once('clientReady', () => {
  console.log(`✅ تم تسجيل الدخول باسم: ${client.user.tag}`);
});

const queues = new Map();

client.on('messageCreate', async (message) => {
  if (message.author.bot || !message.guild) return;

  const content = message.content.trim();

  // أمر التخطي
  if (content === 'تخطي') {
    const serverQueue = queues.get(message.guild.id);
    if (!serverQueue) return message.reply('❌ ما فيه شيء شغال حالياً.');
    serverQueue.player.stop();
    return message.reply('⏭️ تم تخطي المقطع.');
  }

  // أمر الإيقاف والخروج
  if (content === 'ايقاف') {
    const serverQueue = queues.get(message.guild.id);
    if (!serverQueue) return message.reply('❌ البوت مو شغال أصلاً.');
    serverQueue.songs = [];
    serverQueue.connection.destroy();
    queues.delete(message.guild.id);
    return message.reply('⏹️ تم إيقاف التشغيل وخروج البوت.');
  }

  // التحقق من أن الرسالة تبدأ بـ "ش" متبوعة بمسافة واسم الأغنية أو رابطها
  if (!content.startsWith(PREFIX + ' ') && !content.startsWith(PREFIX)) return;

  const query = content.slice(PREFIX.length).trim();
  if (!query) {
    return message.reply('❌ اكتب بعد `ش` اسم المقطع أو رابطه، مثال: `ش اسم الاغنية`');
  }

  const voiceChannel = message.member?.voice?.channel;
  if (!voiceChannel) {
    return message.reply('❌ لازم تدخل روم صوتي أول!');
  }

  const guildId = message.guild.id;

  let serverQueue = queues.get(guildId);
  if (!serverQueue) {
    serverQueue = {
      connection: joinVoiceChannel({
        channelId: voiceChannel.id,
        guildId: guildId,
        adapterCreator: message.guild.voiceAdapterCreator
      }),
      player: createAudioPlayer(),
      songs: []
    };
    serverQueue.connection.subscribe(serverQueue.player);
    queues.set(guildId, serverQueue);

    serverQueue.player.on(AudioPlayerStatus.Idle, () => {
      serverQueue.songs.shift();
      if (serverQueue.songs.length > 0) {
        playSong(guildId, serverQueue.songs[0], message.channel);
      } else {
        serverQueue.connection.destroy();
        queues.delete(guildId);
      }
    });

    serverQueue.player.on('error', (error) => {
      console.error('❌ خطأ في مشغل الصوت:', error);
      serverQueue.songs.shift();
      if (serverQueue.songs.length > 0) {
        playSong(guildId, serverQueue.songs[0], message.channel);
      }
    });
  }

  try {
    const waitingMsg = await message.reply('🔎 جاري البحث والتشغيل...');
    const searchResult = await play.search(query, { limit: 1 });

    if (!searchResult.length) {
      return waitingMsg.edit('❌ ما لقيت أي نتيجة لهذا البحث.');
    }

    const song = {
      title: searchResult[0].title,
      url: searchResult[0].url
    };

    serverQueue.songs.push(song);

    if (serverQueue.songs.length === 1) {
      await playSong(guildId, song, message.channel);
      await waitingMsg.edit(`🎶 يشتغل الآن: **${song.title}**`);
    } else {
      await waitingMsg.edit(`✅ تمت الإضافة لقائمة الانتظار: **${song.title}**`);
    }
  } catch (err) {
    console.error('❌ خطأ أثناء جلب المقطع:', err);
    await message.reply('❌ حدث خطأ أثناء جلب المقطع أو تشغيله.');
  }
});

async function playSong(guildId, song, textChannel) {
  const serverQueue = queues.get(guildId);
  if (!serverQueue) return;

  try {
    const stream = await play.stream(song.url);
    const resource = createAudioResource(stream.stream, { inputType: stream.type });
    serverQueue.player.play(resource);
  } catch (error) {
    console.error('❌ خطأ في تشغيل الصوت:', error);
    if (textChannel) {
      textChannel.send(`⚠️ تعذر تشغيل **${song.title}**، جاري الانتقال للتالي...`).catch(() => {});
    }
    serverQueue.songs.shift();
    if (serverQueue.songs.length > 0) {
      playSong(guildId, serverQueue.songs[0], textChannel);
    } else {
      serverQueue.connection.destroy();
      queues.delete(guildId);
    }
  }
}

client.login(TOKEN);
