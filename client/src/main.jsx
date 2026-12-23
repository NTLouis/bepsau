import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { AppProvider } from './lib/app.jsx';
import App from './App.jsx';
import '@fontsource/be-vietnam-pro/400';
import '@fontsource/be-vietnam-pro/500';
import '@fontsource/be-vietnam-pro/600';
import '@fontsource/be-vietnam-pro/700';
import '@fontsource/be-vietnam-pro/800';
import './styles.css';

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <BrowserRouter>
      <AppProvider>
        <App />
      </AppProvider>
    </BrowserRouter>
  </React.StrictMode>,
);
