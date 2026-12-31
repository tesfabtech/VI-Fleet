"use client";

import React, { ReactNode } from "react";
import "@/styles/master-table.css";

interface MasterTableWrapperProps {
  title: string;
  description: string;
  children: ReactNode;
}

/**
 * Master Table Wrapper Component
 * Provides the unified container structure with blue top accent
 */
export function MasterTableWrapper({
  title,
  description,
  children,
}: MasterTableWrapperProps) {
  return (
    <div className="master-table-section">
      <div className="master-table-header">
        <h2 className="master-table-title">{title}</h2>
        <p className="master-table-description">{description}</p>
      </div>
      {children}
    </div>
  );
}

interface SearchAndFiltersProps {
  searchValue: string;
  searchPlaceholder: string;
  onSearchChange: (value: string) => void;
  children?: ReactNode;
}

/**
 * Search and Filters Section
 * Standardized search input with optional filter buttons
 */
export function SearchAndFilters({
  searchValue,
  searchPlaceholder,
  onSearchChange,
  children,
}: SearchAndFiltersProps) {
  return (
    <div className="master-table-filters">
      <div className="master-table-filter-row">
        <div className="master-table-search-wrapper">
          <svg
            className="master-table-search-icon"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth={2}
          >
            <circle cx="11" cy="11" r="8" />
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="m21 21-4.35-4.35"
            />
          </svg>
          <input
            type="search"
            value={searchValue}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder={searchPlaceholder}
            className="master-table-search-input"
          />
        </div>
      </div>
      {children && <div className="master-table-filter-group">{children}</div>}
    </div>
  );
}

interface FilterButtonProps {
  label: string;
  count?: number;
  active: boolean;
  onClick: () => void;
}

/**
 * Filter Button Component
 * Standardized filter button with optional count badge
 */
export function FilterButton({
  label,
  count,
  active,
  onClick,
}: FilterButtonProps) {
  return (
    <button
      onClick={onClick}
      className={`master-table-filter-btn ${active ? "active" : ""}`}
    >
      {label}
      {count !== undefined && (
        <span className="master-table-filter-count">({count})</span>
      )}
    </button>
  );
}

interface StatusBadgeProps {
  label: string;
  color: string;
  showDot?: boolean;
}

/**
 * Status Badge Component
 * Pill-shaped status indicator with optional dot
 */
export function StatusBadge({ label, color, showDot = true }: StatusBadgeProps) {
  return (
    <span
      className="master-table-status-badge"
      style={{
        backgroundColor: `${color}22`,
        color: color,
      }}
    >
      {showDot && (
        <span
          className="master-table-status-dot"
          style={{ backgroundColor: color }}
        />
      )}
      {label}
    </span>
  );
}

interface ActionButtonProps {
  label: string;
  href?: string;
  onClick?: () => void;
  icon?: ReactNode;
}

/**
 * Action Button Component
 * Blue accent button for primary actions
 */
export function ActionButton({ label, href, onClick, icon }: ActionButtonProps) {
  const className = "master-table-action-btn";

  if (href) {
    return (
      <a href={href} className={className}>
        {label}
        {icon}
      </a>
    );
  }

  return (
    <button onClick={onClick} className={className}>
      {label}
      {icon}
    </button>
  );
}

interface ActionDropdownProps {
  trigger: ReactNode;
  items: Array<{
    label: string;
    onClick?: () => void;
    href?: string;
    separator?: boolean;
  }>;
  isOpen: boolean;
  onToggle: () => void;
}

/**
 * Action Dropdown Component
 * Dropdown menu for multiple actions
 */
export function ActionDropdown({
  trigger,
  items,
  isOpen,
  onToggle,
}: ActionDropdownProps) {
  return (
    <div className="master-table-action-dropdown">
      <button onClick={onToggle} className="master-table-action-btn">
        {trigger}
      </button>
      {isOpen && (
        <div className="master-table-action-menu">
          {items.map((item, index) =>
            item.separator ? (
              <div key={index} className="master-table-action-menu-separator" />
            ) : item.href ? (
              <a
                key={index}
                href={item.href}
                className="master-table-action-menu-item"
              >
                {item.label}
              </a>
            ) : (
              <button
                key={index}
                onClick={item.onClick}
                className="master-table-action-menu-item"
              >
                {item.label}
              </button>
            )
          )}
        </div>
      )}
    </div>
  );
}

interface EmptyStateProps {
  icon?: ReactNode;
  title: string;
  subtitle: string;
  actionLabel?: string;
  onAction?: () => void;
}

/**
 * Empty State Component
 * Displayed when table has no data
 */
export function EmptyState({
  icon,
  title,
  subtitle,
  actionLabel,
  onAction,
}: EmptyStateProps) {
  return (
    <div className="master-table-empty">
      <div className="master-table-empty-icon">
        {icon || (
          <svg
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth={2}
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M20 13V6a2 2 0 00-2-2H6a2 2 0 00-2 2v7m16 0v5a2 2 0 01-2 2H6a2 2 0 01-2-2v-5m16 0h-2.586a1 1 0 00-.707.293l-2.414 2.414a1 1 0 01-.707.293h-3.172a1 1 0 01-.707-.293l-2.414-2.414A1 1 0 006.586 13H4"
            />
          </svg>
        )}
      </div>
      <p className="master-table-empty-title">{title}</p>
      <p className="master-table-empty-subtitle">{subtitle}</p>
      {actionLabel && onAction && (
        <button onClick={onAction} className="master-table-empty-action">
          {actionLabel}
        </button>
      )}
    </div>
  );
}

interface PaginationProps {
  currentPage: number;
  totalPages: number;
  totalItems: number;
  itemsPerPage: number;
  onPageChange: (page: number) => void;
  startItem: number;
  endItem: number;
}

/**
 * Pagination Component
 * Standardized pagination controls
 */
export function Pagination({
  currentPage,
  totalPages,
  totalItems,
  itemsPerPage,
  onPageChange,
  startItem,
  endItem,
}: PaginationProps) {
  if (totalPages <= 1) return null;

  const getPageNumbers = () => {
    const pages: (number | string)[] = [];
    
    if (totalPages <= 7) {
      for (let i = 1; i <= totalPages; i++) {
        pages.push(i);
      }
    } else {
      pages.push(1);
      
      if (currentPage > 3) {
        pages.push("...");
      }
      
      for (
        let i = Math.max(2, currentPage - 1);
        i <= Math.min(totalPages - 1, currentPage + 1);
        i++
      ) {
        pages.push(i);
      }
      
      if (currentPage < totalPages - 2) {
        pages.push("...");
      }
      
      pages.push(totalPages);
    }
    
    return pages;
  };

  return (
    <div className="master-table-pagination">
      <p className="master-table-pagination-info">
        {startItem}–{endItem} of {totalItems} results
      </p>

      <div className="master-table-pagination-controls">
        <button
          onClick={() => onPageChange(currentPage - 1)}
          disabled={currentPage === 1}
          className="master-table-pagination-btn"
        >
          Previous
        </button>

        {getPageNumbers().map((page, index) =>
          typeof page === "number" ? (
            <button
              key={index}
              onClick={() => onPageChange(page)}
              className={`master-table-pagination-btn ${
                currentPage === page ? "active" : ""
              }`}
            >
              {page}
            </button>
          ) : (
            <span key={index} className="master-table-pagination-ellipsis">
              {page}
            </span>
          )
        )}

        <button
          onClick={() => onPageChange(currentPage + 1)}
          disabled={currentPage === totalPages}
          className="master-table-pagination-btn"
        >
          Next
        </button>
      </div>
    </div>
  );
}

/**
 * Table Container Component
 * Wraps the actual HTML table element
 */
export function TableContainer({ children }: { children: ReactNode }) {
  return (
    <div className="master-table-container">
      <div className="master-table-scroll">
        <table className="master-table">{children}</table>
      </div>
    </div>
  );
}
