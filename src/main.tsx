import { createRoot } from 'react-dom/client';
import '@fontsource/inter/700.css';
import App from './App.tsx';
import { RemoteControllerView } from './components/RemoteControllerView.tsx';
import { NdiReceiverView } from './components/NdiReceiverView.tsx';
import { TelestratorControllerView } from './components/TelestratorControllerView.tsx';
import { TeleprompterRemoteView } from './components/TeleprompterRemoteView.tsx';
import './index.css';

const pathname = window.location.pathname.replace(/\/+$/, '');
const isRemoteRoute = pathname === '/remote';
const isNdiRoute = pathname === '/ndi';
const isTelestratorRoute = pathname === '/telestrator';
const isPrompterRoute = pathname === '/prompter';

createRoot(document.getElementById('root')!).render(
  isRemoteRoute ? (
    <RemoteControllerView />
  ) : isNdiRoute ? (
    <NdiReceiverView />
  ) : isTelestratorRoute ? (
    <TelestratorControllerView />
  ) : isPrompterRoute ? (
    <TeleprompterRemoteView />
  ) : (
    <App />
  )
);
