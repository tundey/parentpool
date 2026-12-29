// Copies the files the app and the functions share, because Firebase uploads only this folder. Runs before every deploy.
import { cpSync, mkdirSync } from 'node:fs';
export const FILES = ['js/calc.js', 'js/shape.js', 'js/letters.js', 'js/mail.js', 'js/remind.js', 'img/mail-logo.png', 'img/mail-wave.png'];
mkdirSync(new URL('./shared/', import.meta.url), { recursive: true });
for (const f of FILES) cpSync(new URL('../' + f, import.meta.url), new URL('./shared/' + f.split('/')[1], import.meta.url));
