# FTlauncher
Dev: `npm install && npm start`.  Release: push a tag like `v1.2.0` and GitHub Actions builds an installer and publishes it; installed copies auto-update.
Before releasing: set "repository" in package.json to your GitHub repo.
Code signing (removes the SmartScreen warning): buy a code-signing certificate (or use Azure Trusted Signing), then add repo secrets WIN_CERT_BASE64 (base64 of the .pfx) and WIN_CERT_PASSWORD.
Microsoft login: for a public launcher, register your own Azure app and apply for Minecraft API access, then pass your client_id to `new Auth({client_id, redirect})` in main.js.
