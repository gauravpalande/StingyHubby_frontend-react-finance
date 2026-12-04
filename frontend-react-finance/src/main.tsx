// main.tsx
import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { SupabaseAuthProvider } from './SupabaseAuthContext';

const container = document.getElementById('root');
if (!container) throw new Error("Root container not found");

const viteWindow = window as Window & { __vite_root__?: ReactDOM.Root };
const root = viteWindow.__vite_root__ ?? ReactDOM.createRoot(container);
viteWindow.__vite_root__ = root;

root.render(
  <React.StrictMode>
    <SupabaseAuthProvider>
      <App />
    </SupabaseAuthProvider>
  </React.StrictMode>
);
