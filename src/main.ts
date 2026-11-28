// Entry point: wires the game controller, the three.js view and the DOM UI (src/game/app.ts).
import { readFlags, startApp } from './game/app';

const app = document.querySelector<HTMLDivElement>('#app');
if (app) startApp(app, readFlags(window.location.search));
