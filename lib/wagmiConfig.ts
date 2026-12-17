import { createConfig, http } from 'wagmi';
import { injected, metaMask, walletConnect } from 'wagmi/connectors';
import { ARC_MAINNET } from './arcConfig';
import { base, mainnet, polygon, arbitrum, avalanche } from 'viem/chains';

const walletConnectProjectId = (process.env.NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID || '').trim();
export const isWalletConnectConfigured = Boolean(
  walletConnectProjectId && walletConnectProjectId !== 'your-walletconnect-project-id'
);

const connectors = [
  metaMask(),
  injected({ target: 'rabby' }),
  injected({ target: 'trust' }),
  injected(),
  ...(isWalletConnectConfigured
    ? [
        walletConnect({
          projectId: walletConnectProjectId,
          showQrModal: true,
          metadata: {
            name: 'NanoAPI Gateway',
            description: 'Pay-per-request APIs for autonomous AI agents on Arc Mainnet',
            url: process.env.NEXT_PUBLIC_APP_URL || 'https://nanoapigetway.vercel.app',
            icons: ['https://nanoapigetway.vercel.app/nanoapigateway_logo.png'],
          },
        }),
      ]
    : []),
];

export const config = createConfig({
  chains: [ARC_MAINNET as any, base, mainnet, polygon, arbitrum, avalanche],
  connectors,
  transports: {
    [ARC_MAINNET.id]: http('https://rpc.mainnet.arc.io'),
    [base.id]: http('https://base-rpc.publicnode.com'),
    [mainnet.id]: http('https://ethereum-rpc.publicnode.com'),
    [polygon.id]: http('https://polygon-bor-rpc.publicnode.com'),
    [arbitrum.id]: http('https://arbitrum-one-rpc.publicnode.com'),
    [avalanche.id]: http('https://avalanche-c-chain-rpc.publicnode.com'),
  },
});
