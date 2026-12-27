import './styles/tokens.css'
import './styles/fonts.css'
import './styles/base.css'
import { createApp } from 'vue'
import App from './ui/App.vue'
import { startOffline } from './ui/app/offline.ts'
import { startRouter } from './ui/app/router.ts'
import { startSession } from './ui/app/session.ts'
import { followSystem } from './ui/app/theme.ts'
import { startOutbox } from './ui/ranking/outbox.ts'

startRouter()
followSystem()
createApp(App).mount('#app')
startSession()
startOutbox()
startOffline()
