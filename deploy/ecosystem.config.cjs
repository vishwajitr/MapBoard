// pm2 process file: `pm2 start deploy/ecosystem.config.cjs && pm2 save`
module.exports = {
  apps: [
    {
      name: 'mapboard',
      cwd: __dirname + '/..',
      script: 'node_modules/next/dist/bin/next',
      args: 'start -p 3000',
      env: { NODE_ENV: 'production' },
      // Env vars come from .env.local / .env.production next to package.json (Next loads them).
      max_memory_restart: '400M',
    },
  ],
};
