import { createServer } from 'vite';

const vite = await createServer({
    configFile: false,
    logLevel: 'error',
    server: { middlewareMode: true, hmr: false, watch: null },
});
try {
    const { themes, preset } = await vite.ssrLoadModule('/resources/js/game/world.ts');
    const worlds = themes.map((_, theme) => preset(theme, 27));
    worlds.push(preset(0, 27, true));
    process.stdout.write(JSON.stringify(worlds));
} finally {
    await vite.close();
}
