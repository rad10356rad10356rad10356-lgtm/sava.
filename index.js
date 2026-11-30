
const { Client, GatewayIntentBits, ActivityType } = require('discord.js');

const client = new Client({
  intents: [GatewayIntentBits.Guilds]
});

client.once('ready', () => {
  console.log(`SAVA is online as ${client.user.tag}`);

  client.user.setActivity('SAVA', {
    type: ActivityType.Listening
  });
});

if (!process.env.DISCORD_TOKEN) {
  throw new Error('DISCORD_TOKEN is missing!');
}

client.login(process.env.DISCORD_TOKEN);
