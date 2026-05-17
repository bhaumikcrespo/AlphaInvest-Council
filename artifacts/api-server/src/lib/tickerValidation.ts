import { logger } from "./logger.js";

interface YahooSearchQuote {
  exchange: string;
  shortname: string;
  quoteType: string;
  symbol: string;
  index: string;
  score: number;
  typeDisp: string;
  longname: string;
  isYahooFinance: boolean;
}

interface YahooSearchResponse {
  quotes: YahooSearchQuote[];
  count: number;
}

/**
 * Validates whether a ticker symbol exists by querying Yahoo Finance.
 * 
 * Includes a fallback mechanism: if the network request fails or Yahoo API
 * is temporarily down, it defaults to returning `true` to avoid blocking
 * valid trading requests due to transient API issues.
 */
export async function validateTicker(symbol: string): Promise<boolean> {
  const upperSymbol = symbol.toUpperCase();
  
  try {
    const response = await fetch(
      `https://query2.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(upperSymbol)}&quotesCount=5&newsCount=0`
    );

    if (!response.ok) {
      logger.warn({ symbol, status: response.status }, "Yahoo Finance search API responded with an error. Defaulting to valid.");
      return true; // Fallback
    }

    const data = (await response.json()) as YahooSearchResponse;
    
    if (!data.quotes || data.quotes.length === 0) {
      return false; // Definitely no matches
    }

    // Check if there is an exact match for the requested symbol
    const hasExactMatch = data.quotes.some((q) => q.symbol.toUpperCase() === upperSymbol);
    
    if (!hasExactMatch) {
      // Sometimes Yahoo returns related things, we want to be strict that the symbol itself exists
      return false;
    }

    return true;
  } catch (error) {
    logger.warn({ err: error, symbol }, "Failed to validate ticker with Yahoo Finance. Defaulting to valid.");
    // Fallback if fetch fails (e.g., DNS error, network timeout)
    return true;
  }
}
