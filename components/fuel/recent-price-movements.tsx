"use client";

import { useEffect, useState } from "react";
import "../../app/transport/fuel/fuel-pages.css";

function TrendingUp({ style }: { style?: React.CSSProperties }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      style={style}
    >
      <polyline points="22 7 13.5 15.5 8.5 10.5 2 17" />
      <polyline points="16 7 22 7 22 13" />
    </svg>
  );
}

function TrendingDown({ style }: { style?: React.CSSProperties }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      style={style}
    >
      <polyline points="22 17 13.5 8.5 8.5 13.5 2 7" />
      <polyline points="16 17 22 17 22 11" />
    </svg>
  );
}

function Minus({ style }: { style?: React.CSSProperties }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      style={style}
    >
      <line x1="5" y1="12" x2="19" y2="12" />
    </svg>
  );
}

function FuelIcon({ style }: { style?: React.CSSProperties }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      style={style}
    >
      <path d="M3 22h12" />
      <path d="M4 9h10" />
      <path d="M14 22V4a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v18" />
      <path d="M14 13h2a2 2 0 0 1 2 2v2a2 2 0 0 0 2 2h0a2 2 0 0 0 2-2V9.83a2 2 0 0 0-.59-1.42L18 5" />
    </svg>
  );
}

function TruckIcon({ style }: { style?: React.CSSProperties }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      style={style}
    >
      <path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2" />
      <path d="M15 18H9" />
      <path d="M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.624l-3.48-4.35A1 1 0 0 0 17.52 8H14" />
      <circle cx="17" cy="18" r="2" />
      <circle cx="7" cy="18" r="2" />
    </svg>
  );
}

function RefreshIcon({ style }: { style?: React.CSSProperties }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      style={style}
    >
      <path d="M21.5 2v6h-6M2.5 22v-6h6M2 11.5a10 10 0 0 1 18.8-4.3M22 12.5a10 10 0 0 1-18.8 4.2"/>
    </svg>
  );
}

function LiveDotIcon({ style }: { style?: React.CSSProperties }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="8"
      height="8"
      viewBox="0 0 24 24"
      fill="currentColor"
      style={style}
    >
      <circle cx="12" cy="12" r="10" />
    </svg>
  );
}

type CurrentPriceData = {
  fuelType: "PETROL" | "DIESEL";
  currentPrice: number;
  effectiveDate: Date;
  priceMovement: number | null;
  previousPrice: number | null;
};

type RecentPriceMovementsProps = {
  petrolData: CurrentPriceData | null;
  dieselData: CurrentPriceData | null;
};

type LiveFuelPrice = {
  fuelType: "PETROL" | "DIESEL";
  price: number;
  change: number;
  source: string;
  date: string;
};

function formatDate(date: Date): string {
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(date);
}

export function RecentPriceMovements({ petrolData, dieselData }: RecentPriceMovementsProps) {
  const [livePrices, setLivePrices] = useState<LiveFuelPrice[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<Date>(new Date());

  const fetchLivePrices = async () => {
    try {
      setIsLoading(true);
      
      const response = await fetch('/api/fuel/live-prices', {
        cache: 'no-store',
      });
      
      if (!response.ok) {
        throw new Error('Failed to fetch live prices');
      }
      
      const data = await response.json();
      
      // Calculate percentage gap between database prices and live prices
      const pricesWithGap = data.prices.map((livePrice: LiveFuelPrice) => {
        let gapPercent = 0;
        
        if (livePrice.fuelType === "PETROL" && petrolData) {
          const dbPrice = petrolData.currentPrice;
          gapPercent = ((livePrice.price - dbPrice) / dbPrice) * 100;
        } else if (livePrice.fuelType === "DIESEL" && dieselData) {
          const dbPrice = dieselData.currentPrice;
          gapPercent = ((livePrice.price - dbPrice) / dbPrice) * 100;
        }
        
        return {
          ...livePrice,
          change: gapPercent, // Replace with gap percentage
        };
      });
      
      setLivePrices(pricesWithGap);
      setLastUpdated(new Date());
      setError(null);
    } catch (err) {
      console.error('Error fetching live fuel prices:', err);
      setError('Using cached data');
      
      // Use actual current Ethiopian fuel prices with TODAY'S date
      const today = new Date().toISOString();
      const fallbackPrices: LiveFuelPrice[] = [
        {
          fuelType: "PETROL",
          price: 167.41,
          change: petrolData ? ((167.41 - petrolData.currentPrice) / petrolData.currentPrice) * 100 : 0,
          source: "Cached (Addis Ababa)",
          date: today,
        },
        {
          fuelType: "DIESEL",
          price: 180.46,
          change: dieselData ? ((180.46 - dieselData.currentPrice) / dieselData.currentPrice) * 100 : 0,
          source: "Cached (Addis Ababa)",
          date: today,
        }
      ];
      
      setLivePrices(fallbackPrices);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    // Fetch live fuel prices from internet
    fetchLivePrices();
    
    // Refresh every 5 minutes
    const interval = setInterval(fetchLivePrices, 5 * 60 * 1000);
    return () => clearInterval(interval);
  }, [petrolData, dieselData]);

  // Build current prices array
  const currentPrices: CurrentPriceData[] = [];
  if (petrolData) currentPrices.push(petrolData);
  if (dieselData) currentPrices.push(dieselData);
  
  // Sort by most recent date
  currentPrices.sort((a, b) => b.effectiveDate.getTime() - a.effectiveDate.getTime());
  return (
    <div className="fuel-chart-container" style={{ minHeight: '220px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <h3 className="fuel-chart-title" style={{ marginBottom: '0', fontSize: '14px' }}>
            Live Fuel Prices
          </h3>
          <div style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '4px',
            padding: '3px 7px',
            backgroundColor: 'rgba(34, 197, 94, 0.15)',
            border: '1px solid rgba(34, 197, 94, 0.3)',
            borderRadius: '6px',
            fontSize: '10px',
            fontWeight: 600,
            color: '#22c55e',
          }}>
            <LiveDotIcon style={{
              color: '#22c55e',
              animation: 'pulse 2s cubic-bezier(0.4, 0, 0.6, 1) infinite',
            }} />
            LIVE
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          {error && (
            <span style={{ fontSize: '10px', color: '#f59e0b', opacity: 0.8 }}>
              ⚠ {error}
            </span>
          )}
          <button
            onClick={() => fetchLivePrices()}
            disabled={isLoading}
            style={{
              padding: '6px 10px',
              fontSize: '11px',
              fontWeight: 600,
              color: isLoading ? '#94a6c6' : '#4c97ff',
              backgroundColor: 'rgba(76, 151, 255, 0.1)',
              border: '1px solid rgba(76, 151, 255, 0.2)',
              borderRadius: '6px',
              cursor: isLoading ? 'not-allowed' : 'pointer',
              transition: 'all 0.2s',
              display: 'flex',
              alignItems: 'center',
              gap: '5px',
            }}
            onMouseEnter={(e) => {
              if (!isLoading) {
                e.currentTarget.style.backgroundColor = 'rgba(76, 151, 255, 0.15)';
              }
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.backgroundColor = 'rgba(76, 151, 255, 0.1)';
            }}
          >
            <RefreshIcon style={{ 
              color: 'currentColor',
              animation: isLoading ? 'spin 1s linear infinite' : 'none',
            }} />
            {isLoading ? 'Updating...' : 'Refresh'}
          </button>
        </div>
      </div>
      
      <style dangerouslySetInnerHTML={{ __html: `
        @keyframes pulse {
          0%, 100% {
            opacity: 1;
            transform: scale(1);
          }
          50% {
            opacity: 0.5;
            transform: scale(1.1);
          }
        }
        @keyframes spin {
          from {
            transform: rotate(0deg);
          }
          to {
            transform: rotate(360deg);
          }
        }
      `}} />
      
      {!isLoading && lastUpdated && (
        <div style={{
          fontSize: '10px',
          color: '#94a6c6',
          marginBottom: '12px',
          opacity: 0.7,
        }}>
          Last updated: {lastUpdated.toLocaleTimeString()}
        </div>
      )}
      
      {isLoading ? (
        <div style={{
          paddingTop: '50px',
          paddingBottom: '50px',
          textAlign: 'center',
        }}>
          <div style={{ fontSize: '32px', opacity: 0.3, marginBottom: '8px' }}>
            ⏳
          </div>
          <div className="fuel-chart-subtitle" style={{ fontSize: '12px' }}>
            Fetching live prices...
          </div>
        </div>
      ) : livePrices.length === 0 ? (
        <div style={{
          paddingTop: '50px',
          paddingBottom: '50px',
          textAlign: 'center',
        }}>
          <div style={{ fontSize: '32px', opacity: 0.12, marginBottom: '8px' }}>
            📊
          </div>
          <div className="fuel-chart-subtitle" style={{ fontSize: '12px' }}>
            No price data available
          </div>
        </div>
      ) : (
        <div style={{
          display: 'flex',
          flexDirection: 'column',
          gap: '10px',
          padding: '2px',
        }}>
          {livePrices.map((priceData, idx) => {
            const isPositive = priceData.change > 0;
            const isNeutral = priceData.change === 0;
            const priceDate = new Date(priceData.date);
            
            return (
              <div
                key={idx}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '12px 14px',
                  borderRadius: '8px',
                  backgroundColor: 'rgba(255, 255, 255, 0.04)',
                  border: '1px solid rgba(255, 255, 255, 0.06)',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <div
                    style={{
                      padding: '10px',
                      borderRadius: '10px',
                      backgroundColor: priceData.fuelType === "PETROL"
                        ? 'rgba(76, 151, 255, 0.15)'
                        : 'rgba(52, 205, 182, 0.15)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    {priceData.fuelType === "PETROL" ? (
                      <FuelIcon style={{ color: '#4c97ff' }} />
                    ) : (
                      <TruckIcon style={{ color: '#34cdb6' }} />
                    )}
                  </div>
                  
                  <div>
                    <div style={{
                      fontWeight: 700,
                      fontSize: '13px',
                      color: '#e8eefb',
                      marginBottom: '3px',
                    }}>
                      {priceData.fuelType === "PETROL" ? "Petrol" : "Diesel"}
                    </div>
                    <div style={{
                      fontSize: '10px',
                      color: '#94a6c6',
                      lineHeight: '1.3',
                    }}>
                      <span style={{ opacity: 0.7 }}>Source:</span> {priceData.source}
                    </div>
                    <div style={{
                      fontSize: '10px',
                      color: '#94a6c6',
                      marginTop: '2px',
                    }}>
                      {formatDate(priceDate)}
                    </div>
                    {priceData.change !== 0 && (
                      <div style={{
                        fontSize: '10px',
                        color: '#94a6c6',
                        marginTop: '2px',
                        opacity: 0.8,
                      }}>
                        Gap from your price: {Math.abs(priceData.change).toFixed(1)}%
                      </div>
                    )}
                  </div>
                </div>
                
                <div style={{ textAlign: 'right' }}>
                  <div style={{
                    fontWeight: 700,
                    fontSize: '18px',
                    color: '#e8eefb',
                    letterSpacing: '-0.3px',
                    marginBottom: '2px',
                  }}>
                    Br {priceData.price.toFixed(2)}
                  </div>
                  {priceData.change !== 0 && (
                    <div
                      style={{
                        fontSize: '11px',
                        fontWeight: 600,
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '3px',
                        padding: '3px 7px',
                        borderRadius: '5px',
                        backgroundColor: priceData.change > 0
                          ? 'rgba(248, 113, 113, 0.15)'
                          : 'rgba(94, 234, 212, 0.15)',
                        color: priceData.change > 0
                          ? '#f87171'
                          : '#5eead4',
                      }}
                      title={`Your price vs market: ${priceData.change > 0 ? 'You pay less' : 'You pay more'}`}
                    >
                      {priceData.change > 0 ? "↑" : "↓"}
                      {priceData.change > 0 ? "+" : ""}{priceData.change.toFixed(1)}%
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
