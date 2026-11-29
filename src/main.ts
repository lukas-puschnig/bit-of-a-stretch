import { mount } from 'svelte'
import './app.css'
import App from './App.svelte'
import { startHabitReminders } from './lib/habits/reminderSync'
import { router } from './lib/router.svelte'
import { habits } from './lib/stores/habits.svelte'
import { library } from './lib/stores/library.svelte'
import { training } from './lib/stores/training.svelte'
import { startAlertSync } from './lib/training/alertSync.svelte'

void library.init()
void training.init()
void habits.init().then(startHabitReminders)

// The app opens on the habits, the first tab.
if (!location.hash || location.hash === '#' || location.hash === '#/') {
  router.go({ name: 'habits' }, { replace: true })
}
startAlertSync()

export default mount(App, { target: document.getElementById('app')! })
