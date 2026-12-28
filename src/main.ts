import './styles/tokens.css'
import './styles/fonts.css'
import './styles/base.css'
import './styles/touch.css'
import { createApp } from 'vue'
import App from './ui/App.vue'
import { startLeft } from './ui/app/left.ts'
import { startOffline } from './ui/app/offline.ts'
import { startRouter } from './ui/app/router.ts'
import { settled, startScreen } from './ui/app/screen.ts'
import { startSession } from './ui/app/session.ts'
import { followSystem } from './ui/app/theme.ts'
import { startTouch } from './ui/app/touch.ts'
import { guardTwice } from './ui/app/twice.ts'
import { startOutbox } from './ui/ranking/outbox.ts'

startTouch()
guardTwice()
startRouter()
startScreen()
startLeft()
followSystem()
settled(() => { createApp(App).mount('#app') })
startSession()
startOutbox()
startOffline()
