
require('dotenv').config();
const { Client, GatewayIntentBits, ActivityType } = require('discord.js');

const client = new Client({
  intents: [GatewayIntentBits.Guilds]
});

client.once('ready', () => {
  console.log(`SAVA Music is online as ${client.user.tag}`);

  client.user.setActivity('SAVA Music', {
    type: ActivityType.Listening
  });
});

client.login(process.env.DISCORD_TOKEN);
