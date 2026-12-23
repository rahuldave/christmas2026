import { startServer } from './server.mjs';
const dir = process.argv[2] || '_site';
const port = Number(process.env.PORT || 4173);
const site = await startServer(dir, { port });
console.log(`Christmas card: ${site.url}`);
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, async () => { await site.close(); process.exit(0); });
