import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { RemoteControllerView } from './components/RemoteControllerView.tsx';
import { NdiReceiverView } from './components/NdiReceiverView.tsx';
import './index.css';

const pathname = window.location.pathname.replace(/\/+$/, '');
const isRemoteRoute = pathname === '/remote';
const isNdiRoute = pathname === '/ndi';

createRoot(document.getElementById('root')!).render(
  isRemoteRoute ? <RemoteControllerView /> : isNdiRoute ? <NdiReceiverView /> : <App />
);
