// LEGACY EC2 PATH: only for the old single-server setup. The current deploy target is AWS Amplify, see docs/AMPLIFY_DEPLOY.md.
// PM2 process file. Start with:  pm2 start ecosystem.config.cjs
// The app reads its settings from the .env file in this folder.
module.exports = {
  apps: [
    {
      name: "lifetime-deals",
      script: "node_modules/next/dist/bin/next",
      args: "start -p 3000",
      cwd: __dirname,
      env: { NODE_ENV: "production" },
      max_memory_restart: "700M",
      autorestart: true,
    },
  ],
};
