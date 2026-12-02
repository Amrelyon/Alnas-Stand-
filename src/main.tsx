import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

const rootEl = document.getElementById('root');
if (rootEl) {
  try {
    createRoot(rootEl).render(<App />);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unable to start Alnas Stand.';
    const card = document.createElement('div');
    card.style.cssText =
      'min-height:100vh;display:flex;align-items:center;justify-content:center;padding:24px;background:#141518;color:#F4F4F5;font-family:sans-serif;text-align:center;';
    const box = document.createElement('div');
    box.style.cssText =
      'max-width:460px;padding:24px;border-radius:16px;border:1px solid #3f3f46;background:#1C1E22;';
    const title = document.createElement('h1');
    title.textContent = 'Alnas Stand';
    title.style.cssText = 'color:#E2BE53;font-size:24px;margin:0 0 12px 0;';
    const body = document.createElement('p');
    body.textContent = msg;
    body.style.cssText = 'font-size:14px;color:#d4d4d8;margin:0;word-break:break-word;';
    box.appendChild(title);
    box.appendChild(body);
    card.appendChild(box);
    rootEl.replaceChildren(card);
  }
}
