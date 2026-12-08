import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { Consent } from './ui/Consent';
import './styles.css';

const page = window.location.pathname.startsWith('/oauth/consent') ? <Consent /> : <App />;
createRoot(document.getElementById('root')!).render(<StrictMode>{page}</StrictMode>);
