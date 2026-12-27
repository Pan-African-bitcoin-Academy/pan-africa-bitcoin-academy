CREATE TABLE IF NOT EXISTS public.bitcoin_history_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  title text NOT NULL,
  event_date date NOT NULL,
  date_precision text NOT NULL CHECK (date_precision IN ('day', 'month', 'year')),
  category text NOT NULL CHECK (
    category IN (
      'protocol-network',
      'payments-adoption',
      'markets-institutions',
      'security-custody',
      'regulation-policy',
      'market-shocks'
    )
  ),
  summary text NOT NULL,
  historical_context text NOT NULL DEFAULT '',
  source_links jsonb NOT NULL CHECK (
    jsonb_typeof(source_links) = 'array'
    AND jsonb_array_length(source_links) BETWEEN 1 AND 5
  ),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'archived')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  published_at timestamptz,
  CHECK (
    (date_precision = 'year' AND event_date = date_trunc('year', event_date)::date)
    OR (date_precision = 'month' AND event_date = date_trunc('month', event_date)::date)
    OR date_precision = 'day'
  )
);

CREATE INDEX IF NOT EXISTS bitcoin_history_events_timeline_idx
  ON public.bitcoin_history_events (event_date, status);

ALTER TABLE public.bitcoin_history_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.bitcoin_history_events FROM anon, authenticated;
GRANT ALL ON public.bitcoin_history_events TO service_role;

INSERT INTO public.bitcoin_history_events (
  slug, title, event_date, date_precision, category, summary, historical_context, source_links, status, published_at
)
VALUES
  (
    'bitcoin-genesis-block',
    'Bitcoin Genesis Block',
    '2009-01-03',
    'day',
    'protocol-network',
    'Bitcoin Core records the mainnet genesis block timestamp as January 3, 2009. The coinbase text references a newspaper headline from that date.',
    'This marks the start of the Bitcoin network. The date is taken from the block timestamp encoded in Bitcoin Core, not a later announcement.',
    '[{"label":"Bitcoin Core: mainnet genesis block parameters","url":"https://github.com/bitcoin/bitcoin/blob/master/src/kernel/chainparams.cpp"}]'::jsonb,
    'published',
    now()
  ),
  (
    'bitcoin-pizza-day',
    'Bitcoin Pizza Day',
    '2010-05-22',
    'day',
    'payments-adoption',
    'A BitcoinTalk forum thread documents Laszlo Hanyecz''s offer of 10,000 BTC for pizza and the subsequent real-world purchase.',
    'The episode is remembered as an early example of Bitcoin being used to exchange for a physical good; it does not establish a market-price benchmark.',
    '[{"label":"Original BitcoinTalk thread: Pizza for bitcoins?","url":"https://bitcointalk.org/index.php?topic=137.0"}]'::jsonb,
    'published',
    now()
  ),
  (
    'mt-gox-security-breach',
    'Mt. Gox Security Breach',
    '2011-06-01',
    'month',
    'security-custody',
    'Mt. Gox suffered a security breach in June 2011 that exposed the risks of holding customer funds at a centralized exchange.',
    'This event is commonly cited in accounts of early exchange-security incidents. Its market significance is historical context, not a claim that it alone caused subsequent price movements.',
    '[{"label":"Reuters: Mt. Gox bitcoin exchange suffers hack","url":"https://www.reuters.com/article/world/mt-gox-bitcoin-exchange-suffers-hack-idUSTRE7504M720110601/"}]'::jsonb,
    'published',
    now()
  ),
  (
    'bitcoin-2013-bull-market',
    'Bitcoin''s First Major Mainstream Bull Market',
    '2013-01-01',
    'year',
    'markets-institutions',
    'Bitcoin experienced a major price rally in 2013, accompanied by increased public and media attention.',
    '“Mainstream bull market” is a retrospective description of the period; this entry does not attribute the price rise to one event or cause.',
    '[{"label":"CoinDesk: Bitcoin price in 2013","url":"https://www.coindesk.com/markets/2013/12/31/bitcoin-price-in-2013/"}]'::jsonb,
    'published',
    now()
  ),
  (
    'bitcoin-futures-launch',
    'First Major Institutional-Era Hype Cycle',
    '2017-12-01',
    'month',
    'markets-institutions',
    'In December 2017, CME and CFE self-certified Bitcoin futures products with the U.S. Commodity Futures Trading Commission; trading began later that month.',
    'The launch expanded regulated futures-market access. “Institutional-era hype cycle” is an interpretation of the period, not a verified causal explanation for Bitcoin price changes.',
    '[{"label":"CFTC: Statement on self-certification of Bitcoin products by CME, CFE and Cantor Exchange","url":"https://www.cftc.gov/PressRoom/PressReleases/7654-17"},{"label":"CME Group: Bitcoin futures market information","url":"https://www.cmegroup.com/markets/cryptocurrencies/bitcoin/bitcoin.html"}]'::jsonb,
    'published',
    now()
  ),
  (
    'covid-19-market-crash',
    'COVID-19 Market Crash',
    '2020-03-01',
    'month',
    'market-shocks',
    'The pandemic-era global market selloff in March 2020 coincided with a sharp decline in Bitcoin prices.',
    'The event records timing and documented market context; it does not claim the pandemic was the sole cause of Bitcoin''s price movement.',
    '[{"label":"CoinDesk: Bitcoin plunges as coronavirus fears hit markets","url":"https://www.coindesk.com/markets/2020/03/12/bitcoin-plunges-40-in-24-hours-as-coronavirus-fear-hits-markets/"}]'::jsonb,
    'published',
    now()
  ),
  (
    'el-salvador-bitcoin-legal-tender',
    'El Salvador Adopts Bitcoin as Legal Tender',
    '2021-09-07',
    'day',
    'payments-adoption',
    'El Salvador''s Bitcoin Law took effect on September 7, 2021, making Bitcoin legal tender in the country.',
    'The law’s effective date is distinct from its legislative approval and publication in June 2021. The event is a national adoption measure, not evidence of a particular market-price effect.',
    '[{"label":"Reuters: El Salvador makes Bitcoin legal tender","url":"https://www.reuters.com/world/americas/el-salvador-makes-bitcoin-legal-tender-first-country-2021-09-07/"}]'::jsonb,
    'published',
    now()
  ),
  (
    'terra-luna-collapse',
    'Terra/Luna Collapse',
    '2022-05-01',
    'month',
    'market-shocks',
    'In May 2022, TerraUSD lost its dollar peg and the Terra/Luna ecosystem rapidly unwound.',
    'The episode contributed to broad crypto-market stress. This description does not claim a direct or exclusive causal effect on Bitcoin prices.',
    '[{"label":"U.S. SEC: SEC charges Terraform and Do Kwon","url":"https://www.sec.gov/newsroom/press-releases/2023-32"}]'::jsonb,
    'published',
    now()
  ),
  (
    'ftx-collapse',
    'FTX Collapse',
    '2022-11-01',
    'month',
    'market-shocks',
    'FTX Group entered Chapter 11 bankruptcy proceedings in November 2022 after a liquidity crisis; subsequent court and regulatory proceedings documented the exchange failure.',
    'The collapse damaged confidence in centralized crypto intermediaries. The entry does not attribute Bitcoin price changes to FTX alone.',
    '[{"label":"FTX bankruptcy case docket","url":"https://restructuring.ra.kroll.com/FTX/Home-DocketInfo"},{"label":"U.S. SEC: Charges against FTX founder Sam Bankman-Fried","url":"https://www.sec.gov/newsroom/press-releases/2022-219"}]'::jsonb,
    'published',
    now()
  ),
  (
    'us-spot-bitcoin-etp-approvals',
    'U.S. Spot Bitcoin ETF (ETP) Approvals',
    '2024-01-10',
    'day',
    'regulation-policy',
    'On January 10, 2024, the SEC approved rule changes allowing the listing and trading of spot Bitcoin exchange-traded products on national securities exchanges.',
    'This date is the SEC approval announcement, not the first trading day. “ETF” is commonly used in coverage; the SEC described the products as exchange-traded products.',
    '[{"label":"U.S. SEC: Commission approves spot Bitcoin exchange-traded products","url":"https://www.sec.gov/newsroom/press-releases/2024-4"}]'::jsonb,
    'published',
    now()
  ),
  (
    'fourth-bitcoin-halving',
    'Fourth Bitcoin Halving',
    '2024-04-20',
    'day',
    'protocol-network',
    'Bitcoin block 840,000 was mined on April 20, 2024. The block subsidy changed from 6.25 BTC to 3.125 BTC per block.',
    'The subsidy reduction is protocol-defined. The block explorer timestamp identifies the occurrence date.',
    '[{"label":"Blockstream Explorer: Bitcoin block 840,000","url":"https://blockstream.info/block-height/840000"}]'::jsonb,
    'published',
    now()
  )
ON CONFLICT (slug) DO NOTHING;
