/* O navegador precisa de rede. As cópias anteriores permanecem intactas. */
const CACHE='protecextintores-interface-v103-modal-surfaces',VERSION=103;
self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()));
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
