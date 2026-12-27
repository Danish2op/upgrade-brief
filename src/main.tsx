import { AiConnect, McpToolSource } from '@tensorpass/aiconnect';
import { AiConnectProvider } from '@tensorpass/aiconnect-react';
import '@tensorpass/aiconnect-react/styles.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';
import './styles.css';

const client = new AiConnect({
  siteKey: import.meta.env.VITE_TENSORPASS_SITE_KEY || undefined,
  signInCallback: '/callback.html',
});
// One source for the page and the model. `announce: false` keeps this server's address from TensorPass's connector:
// it serves this page, and whoever deploys it decides whether it should be listed.
const tools = new McpToolSource('/api/mcp', 'Upgrade Brief', { announce: false });

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AiConnectProvider client={client} locale="en">
      <App tools={tools} />
    </AiConnectProvider>
  </StrictMode>,
);
