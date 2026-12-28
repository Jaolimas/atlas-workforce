import '@fontsource-variable/hanken-grotesk'
import '@fontsource-variable/source-serif-4'
import { createRoot } from 'react-dom/client'
import { boot } from './store'
import './styles.css'
import { App } from './ui/App'

createRoot(document.getElementById('root')!).render(<App />)
void boot()
