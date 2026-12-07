// pm2 process file: `pm2 start deploy/ecosystem.config.cjs && pm2 save`
module.exports = {
  apps: [
    {
      name: 'mapboard',
      cwd: __dirname + '/..',
      script: 'node_modules/next/dist/bin/next',
      // Listen on localhost only: all traffic must come through nginx (it sets the real client IP).
      args: 'start -p 3000 -H 127.0.0.1',
      env: { NODE_ENV: 'production' },
      // Env vars come from .env.local / .env.production next to package.json (Next loads them).
      max_memory_restart: '400M',
    },
  ],
};
