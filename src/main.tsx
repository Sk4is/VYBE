import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { initVybeServiceWorker } from './pwa/registerSW.ts';

initVybeServiceWorker();

createRoot(document.getElementById('root')!).render(<App />);
