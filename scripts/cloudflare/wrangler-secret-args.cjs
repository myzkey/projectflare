// Loaded with `node --require` in front of Wrangler's CLI (wranglerInvocation in lib.ts). Wrangler takes some secrets,
// such as the database password of `wrangler hyperdrive create`, only as arguments, and arguments are in the process
// list for every local user to see. They come here through an environment variable instead (only the same user can
// read that) and are added to process.argv inside the process, which leaves the process list as it was started.
const name = "PROJECTFLARE_WRANGLER_SECRET_ARGS";
const value = process.env[name];
delete process.env[name];
if (value) process.argv.push(...JSON.parse(value));
