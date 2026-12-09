import { API_PRICING, ARC_CHAIN_ID, ARC_CAIP2_NETWORK, CIRCLE_GATEWAY_DOMAIN } from './arcConfig';

export interface EndpointParamSpec {
  name: string;
  in: 'query' | 'body';
  type: 'string' | 'array' | 'number';
  required: boolean;
  defaultValue: string;
  description: string;
  options?: string[];
}

export interface EndpointSpec {
  id: string;
  mcpToolName: string;
  title: string;
  path: string;
  method: 'GET' | 'POST';
  methods: Array<'GET' | 'POST'>;
  category: 'Market & DeFi' | 'News & Info' | 'AI & Compute' | 'On-Chain';
  description: string;
  priceUsd: string;
  atomicAmount: string;
  paramName: string;
  defaultParam: string;
  dropdownParamName?: string;
  dropdownOptions?: string[];
  params: EndpointParamSpec[];
  exampleRequest: string;
  example200Response: Record<string, unknown>;
  errorCodes: number[];
  showInDashboard: boolean;
}

export const ENDPOINT_REGISTRY: EndpointSpec[] = [
  {
    id: 'weather',
    mcpToolName: 'get_weather',
    title: 'Weather Info',
    path: '/api/weather',
    method: 'GET',
    methods: ['GET'],
    category: 'News & Info',
    description: 'Real-time global weather parameters (temperature, humidity, wind).',
    priceUsd: API_PRICING['/api/weather'].priceUsd,
    atomicAmount: API_PRICING['/api/weather'].atomicAmount,
    paramName: 'city',
    defaultParam: 'Dhaka',
    params: [
      {
        name: 'city',
        in: 'query',
        type: 'string',
        required: false,
        defaultValue: 'Dhaka',
        description: 'City name to query live meteorological data for.',
      },
    ],
    exampleRequest: 'GET /api/weather?city=Dhaka',
    example200Response: {
      name: 'Dhaka',
      country: 'Bangladesh',
      main: { temp: 28.4, feels_like: 30.1, humidity: 65 },
      wind: { speed: 3.2 },
    },
    errorCodes: [400, 402, 404, 409, 502],
    showInDashboard: true,
  },
  {
    id: 'crypto',
    mcpToolName: 'get_crypto_price',
    title: 'Crypto Market Quote',
    path: '/api/crypto',
    method: 'GET',
    methods: ['GET'],
    category: 'Market & DeFi',
    description: 'Live cryptocurrency asset quotes & 24h change from CoinGecko.',
    priceUsd: API_PRICING['/api/crypto'].priceUsd,
    atomicAmount: API_PRICING['/api/crypto'].atomicAmount,
    paramName: 'ids',
    defaultParam: 'bitcoin,ethereum,usd-coin',
    params: [
      {
        name: 'ids',
        in: 'query',
        type: 'string',
        required: false,
        defaultValue: 'bitcoin,ethereum,usd-coin',
        description: 'Comma-separated CoinGecko asset IDs.',
      },
    ],
    exampleRequest: 'GET /api/crypto?ids=bitcoin,ethereum',
    example200Response: {
      bitcoin: { usd: 95000, usd_24h_change: 1.42 },
      ethereum: { usd: 3400, usd_24h_change: 0.85 },
    },
    errorCodes: [400, 402, 409, 502],
    showInDashboard: false,
  },
  {
    id: 'crypto-price',
    mcpToolName: 'get_crypto_price_feed',
    title: 'Crypto Pulse',
    path: '/api/crypto-price',
    method: 'GET',
    methods: ['GET'],
    category: 'Market & DeFi',
    description: 'Live multi-currency asset prices with automatic exchange fallback.',
    priceUsd: API_PRICING['/api/crypto-price'].priceUsd,
    atomicAmount: API_PRICING['/api/crypto-price'].atomicAmount,
    paramName: 'ids',
    defaultParam: 'bitcoin,ethereum,usd-coin',
    params: [
      {
        name: 'ids',
        in: 'query',
        type: 'string',
        required: false,
        defaultValue: 'bitcoin,ethereum,usd-coin',
        description: 'Comma-separated CoinGecko asset IDs.',
      },
    ],
    exampleRequest: 'GET /api/crypto-price?ids=bitcoin,ethereum,usd-coin',
    example200Response: {
      bitcoin: { usd: 95000, usd_24h_change: 1.42 },
      'usd-coin': { usd: 1.0, usd_24h_change: 0.01 },
    },
    errorCodes: [400, 402, 409, 502],
    showInDashboard: true,
  },
  {
    id: 'news',
    mcpToolName: 'get_news',
    title: 'Global News',
    path: '/api/news',
    method: 'GET',
    methods: ['GET'],
    category: 'News & Info',
    description: 'Latest breaking headlines by category.',
    priceUsd: API_PRICING['/api/news'].priceUsd,
    atomicAmount: API_PRICING['/api/news'].atomicAmount,
    paramName: 'category',
    defaultParam: 'technology',
    params: [
      {
        name: 'category',
        in: 'query',
        type: 'string',
        required: false,
        defaultValue: 'technology',
        description: 'News category (e.g., technology, business, science).',
      },
    ],
    exampleRequest: 'GET /api/news?category=technology',
    example200Response: {
      category: 'technology',
      count: 5,
      articles: [{ title: 'Example Headline', url: 'https://example.com', source: { name: 'Global Tech Feed' } }],
    },
    errorCodes: [400, 402, 409, 502],
    showInDashboard: true,
  },
  {
    id: 'ai-summary',
    mcpToolName: 'summarize_text',
    title: 'AI Summary',
    path: '/api/ai-summary',
    method: 'POST',
    methods: ['POST', 'GET'],
    category: 'AI & Compute',
    description: 'Summarize extensive text via real AI inference.',
    priceUsd: API_PRICING['/api/ai-summary'].priceUsd,
    atomicAmount: API_PRICING['/api/ai-summary'].atomicAmount,
    paramName: 'text',
    defaultParam: 'Web3 protocols enable ownership and autonomous agentic commerce.',
    params: [
      {
        name: 'text',
        in: 'body',
        type: 'string',
        required: true,
        defaultValue: 'Web3 protocols enable ownership and autonomous agentic commerce.',
        description: 'Source text to summarize concisely.',
      },
    ],
    exampleRequest: 'POST /api/ai-summary {"text":"Web3 protocols enable autonomous agentic commerce."}',
    example200Response: {
      summary: 'Web3 protocols enable autonomous agentic commerce and verifiable ownership.',
    },
    errorCodes: [400, 402, 409, 502, 503],
    showInDashboard: true,
  },
  {
    id: 'translate',
    mcpToolName: 'translate_text',
    title: 'AI Translate',
    path: '/api/translate',
    method: 'POST',
    methods: ['POST', 'GET'],
    category: 'AI & Compute',
    description: 'Translate English to 30+ global languages.',
    priceUsd: API_PRICING['/api/translate'].priceUsd,
    atomicAmount: API_PRICING['/api/translate'].atomicAmount,
    paramName: 'text',
    defaultParam: 'Hello, the future is agentic.',
    dropdownParamName: 'targetLang',
    dropdownOptions: [
      'Spanish',
      'French',
      'German',
      'Chinese',
      'Japanese',
      'Hindi',
      'Arabic',
      'Russian',
      'Portuguese',
      'Bangla',
    ],
    params: [
      {
        name: 'text',
        in: 'query',
        type: 'string',
        required: true,
        defaultValue: 'Hello, the future is agentic.',
        description: 'English text to translate.',
      },
      {
        name: 'targetLang',
        in: 'query',
        type: 'string',
        required: false,
        defaultValue: 'Spanish',
        description: 'Target language name or ISO code.',
        options: [
          'Spanish',
          'French',
          'German',
          'Chinese',
          'Japanese',
          'Hindi',
          'Arabic',
          'Russian',
          'Portuguese',
          'Bangla',
        ],
      },
    ],
    exampleRequest: 'POST /api/translate?text=Hello&targetLang=Spanish',
    example200Response: {
      originalText: 'Hello',
      targetLanguage: 'Spanish',
      translation: 'Hola',
    },
    errorCodes: [400, 402, 409, 502],
    showInDashboard: true,
  },
  {
    id: 'token-info',
    mcpToolName: 'get_token_info',
    title: 'Token Information',
    path: '/api/token-info',
    method: 'GET',
    methods: ['GET'],
    category: 'On-Chain',
    description: 'Inspect on-chain ERC-20 token metadata & contract statistics on Arc Mainnet.',
    priceUsd: API_PRICING['/api/token-info'].priceUsd,
    atomicAmount: API_PRICING['/api/token-info'].atomicAmount,
    paramName: 'contractAddress',
    defaultParam: '0x3600000000000000000000000000000000000000',
    params: [
      {
        name: 'contractAddress',
        in: 'query',
        type: 'string',
        required: false,
        defaultValue: '0x3600000000000000000000000000000000000000',
        description: 'ERC-20 contract address (0x...) on Arc Mainnet.',
      },
    ],
    exampleRequest: 'GET /api/token-info?contractAddress=0x3600000000000000000000000000000000000000',
    example200Response: {
      network: 'Arc Mainnet',
      chainId: ARC_CHAIN_ID,
      address: '0x3600000000000000000000000000000000000000',
      name: 'USD Coin',
      symbol: 'USDC',
      decimals: 6,
      isContract: true,
    },
    errorCodes: [400, 402, 409, 502],
    showInDashboard: true,
  },
  {
    id: 'chat',
    mcpToolName: 'agentic_chat',
    title: 'Agentic Chat',
    path: '/api/chat',
    method: 'POST',
    methods: ['POST'],
    category: 'AI & Compute',
    description: 'Conversational AI assistant inference billed per message.',
    priceUsd: API_PRICING['/api/chat'].priceUsd,
    atomicAmount: API_PRICING['/api/chat'].atomicAmount,
    paramName: 'message',
    defaultParam: 'Explain x402 nanopayments on Arc.',
    params: [
      {
        name: 'message',
        in: 'body',
        type: 'string',
        required: true,
        defaultValue: 'Explain x402 nanopayments on Arc.',
        description: 'Prompt message for the AI assistant.',
      },
      {
        name: 'history',
        in: 'body',
        type: 'array',
        required: false,
        defaultValue: '[]',
        description: 'Optional prior conversation turns.',
      },
    ],
    exampleRequest: 'POST /api/chat {"message":"Hello"}',
    example200Response: {
      reply: 'Hello! How can I help you with Arc and x402 nanopayments today?',
    },
    errorCodes: [400, 402, 409, 502, 503],
    showInDashboard: false,
  },
];

export const GATEWAY_METADATA = {
  name: 'NanoAPI Gateway',
  version: '2.0.0',
  network: ARC_CAIP2_NETWORK,
  chainId: ARC_CHAIN_ID,
  circleGatewayDomain: CIRCLE_GATEWAY_DOMAIN,
  endpointCount: ENDPOINT_REGISTRY.length,
};
