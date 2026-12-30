export type ValidationResult =
  | { valid: true; normalized: Record<string, string> }
  | { valid: false; error: string };

const CHAIN_ALIASES: Record<string, string> = {
  eth: 'ethereum',
  ethereum: 'ethereum',
  mainnet: 'ethereum',
  arc: 'arc',
  'arc-mainnet': 'arc',
  base: 'base',
  'base-mainnet': 'base',
  sol: 'solana',
  solana: 'solana',
  arb: 'arbitrum',
  arbitrum: 'arbitrum',
  matic: 'polygon',
  polygon: 'polygon',
  bnb: 'bsc',
  bsc: 'bsc',
  op: 'optimism',
  optimism: 'optimism',
  avax: 'avalanche',
  avalanche: 'avalanche',
};

export function normalizeChainAlias(rawChain: string): string {
  const cleaned = rawChain.trim().toLowerCase();
  return CHAIN_ALIASES[cleaned] || cleaned;
}

const GAS_CHAINS = new Set(['arc', 'base', 'ethereum']);
const WALLET_CHAINS = new Set(['arc', 'base', 'ethereum']);
const EVM_ADDR_RE = /^0x[a-fA-F0-9]{40}$/;
const SOLANA_ADDR_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

export function isValidEvmAddress(addr: string): boolean {
  return EVM_ADDR_RE.test(addr.trim());
}

export function isValidSolanaAddress(addr: string): boolean {
  return SOLANA_ADDR_RE.test(addr.trim());
}

export function isValidIanaTimezone(tz: string): boolean {
  try {
    Intl.DateTimeFormat(undefined, { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/**
 * Validates and normalizes first-party endpoint inputs BEFORE any x402 payment prompt or settlement.
 */
export function validateFirstPartyParams(
  endpoint: string,
  rawParams: Record<string, string | undefined>
): ValidationResult {
  const normalized: Record<string, string> = {};

  switch (endpoint) {
    case '/api/gas': {
      const chain = normalizeChainAlias(rawParams.chain || 'arc');
      if (!GAS_CHAINS.has(chain)) {
        return {
          valid: false,
          error: `Unsupported chain '${(rawParams.chain || '').trim()}'. Supported: arc, base, ethereum.`,
        };
      }
      normalized.chain = chain;
      return { valid: true, normalized };
    }

    case '/api/wallet': {
      const address = (rawParams.address || '').trim();
      if (!isValidEvmAddress(address)) {
        return { valid: false, error: 'Valid 0x wallet address is required.' };
      }
      const chain = normalizeChainAlias(rawParams.chain || 'arc');
      if (!WALLET_CHAINS.has(chain)) {
        return {
          valid: false,
          error: `Unsupported chain '${(rawParams.chain || '').trim()}'. Supported: arc, base, ethereum.`,
        };
      }
      normalized.address = address;
      normalized.chain = chain;
      return { valid: true, normalized };
    }

    case '/api/token-info': {
      const address = (rawParams.contractAddress || rawParams.address || '').trim();
      if (!isValidEvmAddress(address)) {
        return { valid: false, error: 'Valid 0x ERC-20 token contract address is required.' };
      }
      normalized.contractAddress = address;
      return { valid: true, normalized };
    }

    case '/api/dex-pair': {
      const chain = normalizeChainAlias(rawParams.chain || 'base');
      const pair = (rawParams.pair || '0xd0b53D9277642d899DF5C87A3966A349A798F224').trim();
      if (!/^[a-z0-9-]+$/.test(chain)) {
        return { valid: false, error: `Invalid chain '${(rawParams.chain || '').trim()}'.` };
      }
      if (!isValidEvmAddress(pair) && !/^[1-9A-HJ-NP-Za-km-z]{32,64}$/.test(pair)) {
        return {
          valid: false,
          error: 'Valid DEX pair address is required (0x... EVM pair or Solana pair address, not token symbol).',
        };
      }
      normalized.chain = chain;
      normalized.pair = pair;
      return { valid: true, normalized };
    }

    case '/api/country': {
      const code = (rawParams.code || 'BD').trim();
      if (!/^[a-zA-Z]{2,3}$/.test(code)) {
        return { valid: false, error: 'Country code must be 2 or 3 letters (e.g. BD, US).' };
      }
      normalized.code = code.toUpperCase();
      return { valid: true, normalized };
    }

    case '/api/fx': {
      const base = (rawParams.base || 'USD').trim().toUpperCase();
      if (!/^[A-Z]{3}$/.test(base)) {
        return { valid: false, error: 'Base currency must be a 3-letter ISO code (e.g. USD).' };
      }
      normalized.base = base;
      return { valid: true, normalized };
    }

    case '/api/time': {
      const timezone = (rawParams.timezone || 'Asia/Dhaka').trim();
      if (!timezone || !isValidIanaTimezone(timezone)) {
        return { valid: false, error: `Invalid IANA timezone '${timezone}'.` };
      }
      normalized.timezone = timezone;
      return { valid: true, normalized };
    }

    case '/api/crypto':
    case '/api/crypto-price':
    case '/api/market': {
      const ids = (rawParams.ids || 'bitcoin,ethereum,usd-coin').trim().toLowerCase();
      if (!/^[a-z0-9,-]{1,200}$/.test(ids)) {
        return { valid: false, error: 'Valid comma-separated CoinGecko ids required.' };
      }
      normalized.ids = ids;
      return { valid: true, normalized };
    }

    case '/api/funding':
    case '/api/market-bundle': {
      const symbol = (rawParams.symbol || 'BTCUSDT').trim().toUpperCase();
      if (!/^[A-Z0-9_-]{2,20}$/.test(symbol)) {
        return { valid: false, error: 'Valid futures symbol is required (e.g. BTCUSDT, ETHUSDT).' };
      }
      normalized.symbol = symbol;
      return { valid: true, normalized };
    }

    case '/api/rug-check':
    case '/api/token-intel': {
      const address = (rawParams.address || '').trim();
      const chain = normalizeChainAlias(rawParams.chain || 'base');
      if (!isValidEvmAddress(address) && !isValidSolanaAddress(address)) {
        return { valid: false, error: 'Valid 0x EVM or Solana token address is required.' };
      }
      if (!/^[a-z0-9-]+$/.test(chain)) {
        return { valid: false, error: 'Valid chain identifier is required.' };
      }
      normalized.address = address;
      normalized.chain = chain;
      return { valid: true, normalized };
    }

    case '/api/wallet-pnl': {
      const address = (rawParams.address || '').trim();
      if (!isValidSolanaAddress(address)) {
        return { valid: false, error: 'Valid Solana wallet address is required.' };
      }
      normalized.address = address;
      return { valid: true, normalized };
    }

    case '/api/whale-watch': {
      const token = (rawParams.token || rawParams.mint || '').trim();
      if (!isValidSolanaAddress(token)) {
        return { valid: false, error: 'Valid Solana token mint address is required.' };
      }
      normalized.token = token;
      return { valid: true, normalized };
    }

    case '/api/trending': {
      const chain = normalizeChainAlias(rawParams.chain || 'base');
      if (!/^[a-z0-9-]+$/.test(chain)) {
        return { valid: false, error: 'Valid chain identifier is required.' };
      }
      normalized.chain = chain;
      return { valid: true, normalized };
    }

    case '/api/weather': {
      const city = (rawParams.city || 'Dhaka').trim();
      if (!city || city.length > 100) {
        return { valid: false, error: 'City name must be 1 to 100 characters.' };
      }
      normalized.city = city;
      return { valid: true, normalized };
    }

    case '/api/news': {
      const category = (rawParams.category || 'technology').trim().toLowerCase();
      if (!/^[a-z0-9_-]{1,40}$/.test(category)) {
        return { valid: false, error: 'Valid news category is required.' };
      }
      normalized.category = category;
      return { valid: true, normalized };
    }

    case '/api/ai-summary':
    case '/api/translate': {
      const text = (rawParams.text || '').trim();
      if (!text) {
        return { valid: false, error: 'Non-empty text parameter is required.' };
      }
      normalized.text = text;
      if (rawParams.targetLang) normalized.targetLang = rawParams.targetLang.trim();
      return { valid: true, normalized };
    }

    case '/api/research-summary': {
      const query = (rawParams.query || rawParams.topic || rawParams.symbol || '').trim();
      if (!query) {
        return { valid: false, error: 'Non-empty topic or query is required.' };
      }
      normalized.query = query;
      return { valid: true, normalized };
    }

    default:
      return { valid: true, normalized };
  }
}
