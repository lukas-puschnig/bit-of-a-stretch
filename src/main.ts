import { mount } from 'svelte'
import './app.css'
import App from './App.svelte'
import { appUpdate } from './lib/appUpdate.svelte'
import { startBackButton } from './lib/backButton'
import { keepFieldVisible } from './lib/keepFieldVisible'
import { startHabitReminders } from './lib/habits/reminderSync'
import { router } from './lib/router.svelte'
import { habits } from './lib/stores/habits.svelte'
import { library } from './lib/stores/library.svelte'
import { training } from './lib/stores/training.svelte'
import { sync } from './lib/sync/engine.svelte'
import { startAlertSync } from './lib/training/alertSync.svelte'

// Sync starts once every store has loaded, so it can reload them.
void Promise.all([library.init(), training.init(), habits.init()]).then(() => {
  void startHabitReminders()
  void sync.start()
})

// The app opens on the habits, the first tab.
if (!location.hash || location.hash === '#' || location.hash === '#/') {
  router.go({ name: 'habits' }, { replace: true })
}
startAlertSync()
startBackButton()
keepFieldVisible()
appUpdate.start()

export default mount(App, { target: document.getElementById('app')! })
