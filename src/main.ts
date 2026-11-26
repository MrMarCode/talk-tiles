import { createApp } from 'vue';
import App from './App.vue';
import { blockContextMenu } from './lib/context-menu';
import './styles.css';

// iOS Safari applies :active (the pressed look) only when a touch listener exists.
document.addEventListener('touchstart', () => {}, { passive: true });

blockContextMenu();

createApp(App).mount('#app');
