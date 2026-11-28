// Entry point. The game controller (src/game) is wired up here from M3 on.
const app = document.querySelector<HTMLDivElement>('#app');
if (app) {
  app.dataset['ready'] = 'true';
}
