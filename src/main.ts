import { createApp } from 'vue';
import App from './App.vue';
import './styles.css';

// iOS Safari applies :active (the pressed look) only when a touch listener exists.
document.addEventListener('touchstart', () => {}, { passive: true });

createApp(App).mount('#app');
