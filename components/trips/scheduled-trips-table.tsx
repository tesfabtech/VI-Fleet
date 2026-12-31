'use client';

import { useState } from 'react';

type ScheduledTrip = {
  id: string;
  tripNumber: string;
  route: string;
  date: string;
  driver: string;
  status: string;
};

type ScheduledTripsTableProps = {
  trips: ScheduledTrip[];
};

export function ScheduledTripsTable({ trips }: ScheduledTripsTableProps) {
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 10;
  
  const totalPages = Math.ceil(trips.length / itemsPerPage);
  const startIndex = (currentPage - 1) * itemsPerPage;
  const endIndex = startIndex + itemsPerPage;
  const currentTrips = trips.slice(startIndex, endIndex);
  
  const handlePrevPage = () => {
    setCurrentPage(prev => Math.max(1, prev - 1));
  };
  
  const handleNextPage = () => {
    setCurrentPage(prev => Math.min(totalPages, prev + 1));
  };

  return (
    <div className="trips-table-container">
      <div className="trips-table-header">
        <div>
          <h3 className="trips-table-title">
            Scheduled Trips
          </h3>
          <p className="trips-table-subtitle">
            Upcoming journeys assigned to vehicles and drivers
          </p>
        </div>
        
        {trips.length > itemsPerPage && (
          <div className="trips-table-nav">
            <span className="trips-table-nav-info">
              Showing {startIndex + 1}-{Math.min(endIndex, trips.length)} of {trips.length}
            </span>
            <div className="trips-table-nav-buttons">
              <button
                onClick={handlePrevPage}
                disabled={currentPage === 1}
                className="trips-table-nav-btn"
                aria-label="Previous page"
              >
                ←
              </button>
              <span className="trips-table-nav-page">
                {currentPage} / {totalPages}
              </span>
              <button
                onClick={handleNextPage}
                disabled={currentPage === totalPages}
                className="trips-table-nav-btn"
                aria-label="Next page"
              >
                →
              </button>
            </div>
          </div>
        )}
      </div>

      {trips.length === 0 ? (
        <div className="trips-empty-state">
          <div className="trips-empty-icon">📋</div>
          <div className="trips-empty-title">No scheduled trips</div>
          <div className="trips-empty-description">
            All approved requests have been scheduled or there are no pending trips at this time
          </div>
        </div>
      ) : (
        <div className="trips-table-scroll">
          <table className="trips-table">
            <thead>
              <tr>
                <th>Trip</th>
                <th>Route</th>
                <th>Scheduled Time</th>
                <th>Driver</th>
                <th>Status</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {currentTrips.map((trip) => (
                <tr key={trip.id}>
                  <td>
                    <span className="trips-table-vehicle">
                      {trip.tripNumber}
                    </span>
                  </td>
                  <td>
                    <span className="trips-table-route">
                      {trip.route}
                    </span>
                  </td>
                  <td>
                    <span className="trips-table-time">
                      {trip.date}
                    </span>
                  </td>
                  <td>
                    <span className="trips-table-driver">
                      {trip.driver}
                    </span>
                  </td>
                  <td>
                    <span className="trips-badge trips-badge-scheduled">
                      {trip.status}
                    </span>
                  </td>
                  <td style={{ textAlign: 'right' }}>
                    <a href={`/transport/trips/${trip.id}`} className="trips-table-action-btn">
                      View Details
                    </a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
