import '@fontsource-variable/inter'
import '@fontsource-variable/jetbrains-mono'
import './styles/main.css'

import { createApp } from 'vue'
import App from './App.vue'
import { setLocale, type Locale } from './lib/i18n'

const stored = localStorage.getItem('ow:locale')
setLocale(stored === 'en' ? ('en' as Locale) : 'es')

createApp(App).mount('#app')
