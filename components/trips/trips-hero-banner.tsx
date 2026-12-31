'use client';

export function TripsHeroBanner() {
  return (
    <div className="trips-hero-banner">
      <div className="relative z-10 max-w-2xl">
        <p className="trips-hero-eyebrow">Transport Operations Center</p>
        <h1 className="trips-hero-title">
          Trip Scheduling & Driver Workflow
        </h1>
        <p className="trips-hero-subtitle">
          Schedule approved requests, monitor active journeys, and review driver reports in real-time.
        </p>
      </div>

      {/* Truck Illustration */}
      <div className="absolute right-8 top-1/2 -translate-y-1/2 hidden md:block">
        <svg
          width="200"
          height="120"
          viewBox="0 0 200 120"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          {/* Dashed route line */}
          <path
            d="M 20 60 Q 60 40, 100 60 T 180 60"
            stroke="white"
            strokeWidth="2"
            strokeDasharray="8 6"
            strokeOpacity="0.4"
            fill="none"
          />
          
          {/* Starting location marker */}
          <circle cx="20" cy="60" r="6" fill="white" />
          
          {/* Destination marker (gold) */}
          <g transform="translate(180, 60)">
            <circle cx="0" cy="0" r="8" fill="#fbbf24" />
            <circle cx="0" cy="0" r="4" fill="white" />
          </g>
          
          {/* Truck */}
          <g transform="translate(140, 50)">
            {/* Wheels */}
            <circle cx="8" cy="22" r="5" fill="#1e293b" stroke="white" strokeWidth="1.5" />
            <circle cx="32" cy="22" r="5" fill="#1e293b" stroke="white" strokeWidth="1.5" />
            
            {/* Truck body (white) */}
            <rect x="0" y="8" width="25" height="14" rx="2" fill="white" />
            
            {/* Truck cabin/front (gold) */}
            <path
              d="M 25 8 L 40 8 L 40 22 L 25 22 Z"
              fill="#fbbf24"
            />
            <rect x="28" y="11" width="8" height="6" rx="1" fill="white" fillOpacity="0.3" />
          </g>
        </svg>
      </div>
    </div>
  );
}
