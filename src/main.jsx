import React from 'react';
import ReactDOM from 'react-dom/client';
import '@fontsource/outfit/400.css';
import '@fontsource/outfit/500.css';
import '@fontsource/outfit/600.css';
import '@fontsource/outfit/700.css';
import './landing.css';
import ConversionLanding from './ConversionLanding';

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <ConversionLanding />
  </React.StrictMode>,
);
