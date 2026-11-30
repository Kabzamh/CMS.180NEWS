import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import { ToastProvider } from './components/ui';

const root = createRoot(document.getElementById('root')!);
const unavailable = () => root.render(
  <main style={{fontFamily:'sans-serif',padding:'2rem',maxWidth:'45rem'}} role="alert">
    <h1>Newsroom connection unavailable</h1>
    <p>The CMS is not correctly configured for the connected newsroom. No demo data will be shown and no changes have been saved. Contact your administrator.</p>
  </main>
);
if (import.meta.env.VITE_NEWSROOM_SYNC_PREVIEW !== 'true') {
  unavailable();
} else {
  void import('./App').then(({default: App}) => root.render(
    <StrictMode>
      <ToastProvider>
        <App />
      </ToastProvider>
    </StrictMode>
  )).catch(unavailable);
}
