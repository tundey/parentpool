// Copies the files the app and the functions share, because Firebase uploads only this folder. Runs before every deploy.
import { cpSync, mkdirSync } from 'node:fs';
const here = new URL('./shared/', import.meta.url), js = new URL('../js/', import.meta.url);
export const FILES = ['calc.js', 'shape.js', 'letters.js', 'remind.js'];
mkdirSync(here, { recursive: true });
for (const f of FILES) cpSync(new URL(f, js), new URL(f, here));
