// Preloaded into the bot process: points discord.js at the local mock server.
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const requireInDiscord = createRequire(require.resolve("discord.js"));
requireInDiscord("@discordjs/rest").DefaultRestOptions.api = process.env.MOCK_DISCORD_API;

// Nothing may leave the machine during a test: AI calls fail at once and the
// bot has to use its built-in fallbacks.
const realFetch = globalThis.fetch;
globalThis.fetch = (input, init) => {
  const { hostname } = new URL(input instanceof Request ? input.url : input);
  return hostname === "127.0.0.1"
    ? realFetch(input, init)
    : Promise.reject(new Error(`Blocked request to ${hostname}`));
};

// Lets a test move the bot's clock and run a scheduled job without waiting.
const { Client } = require("discord.js");
const login = Client.prototype.login;
let client;
Client.prototype.login = function (...args) {
  client = this;
  return login.apply(this, args);
};

const RealDate = Date;
let offset = 0;
globalThis.Date = class extends RealDate {
  constructor(...args) {
    if (args.length === 0) super(RealDate.now() + offset);
    else super(...args);
  }
  static now() {
    return RealDate.now() + offset;
  }
};

process.on("message", async ({ id, at, file, fn }) => {
  offset = at - RealDate.now();
  try {
    const job = await import(new URL(`../../dist/${file}`, import.meta.url));
    const { untilDone } = await import(new URL("../../dist/utils/inFlight.js", import.meta.url));
    await untilDone(() => job[fn](client));
    process.send({ id });
  } catch (error) {
    process.send({ id, error: error.stack });
  }
});
// The channel to the test must not keep the bot alive on shutdown.
process.channel?.unref();
