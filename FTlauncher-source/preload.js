const { contextBridge, ipcRenderer: i } = require('electron');
const v = n => (...a) => i.invoke(n, ...a);
contextBridge.exposeInMainWorld('api', { login: v('login'), offline: v('offline'), session: v('session'), logout: v('logout'), versions: v('versions'), launch: v('launch'),
  modsList: v('mods-list'), modToggle: v('mod-toggle'), modRemove: v('mod-remove'), mrSearch: v('mr-search'), install: v('mr-install'), skinGet: v('skin-get'), skinSet: v('skin-set'), open: v('open'), bundle: v('mr-bundle'), discordLink: v('discord-link'),
  on: (c, f) => i.on(c, (_, d) => f(d)) });
