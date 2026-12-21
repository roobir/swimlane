// Web UI entry: mounts the app.
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './styles.css';
import { applyTheme, cachedTheme } from './theme';

applyTheme(cachedTheme()); // before the first render: no white flash in dark mode

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
