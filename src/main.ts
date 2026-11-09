import { mount } from 'svelte'
import './app.css'
import App from './App.svelte'
import { library } from './lib/stores/library.svelte'
import { training } from './lib/stores/training.svelte'
import { startAlertSync } from './lib/training/alertSync.svelte'

void library.init()
void training.init()
startAlertSync()

export default mount(App, { target: document.getElementById('app')! })
