"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import "./master-page-navigation.css";

export interface MasterPageNavItem {
  label: string;
  href: string;
  icon?: React.ReactNode;
}

export interface MasterPageNavigationProps {
  items: MasterPageNavItem[];
  title: string;
  description?: string;
  organizationName?: string;
  breadcrumbs?: { label: string; href?: string }[];
  eyebrow?: string; // Optional category label above title
  actionButton?: {
    label: string;
    href: string;
    icon?: React.ReactNode;
    badge?: number;
  };
  decorativeIcon?: React.ReactNode;
}

/**
 * Master page navigation component - standardized navigation bar
 * that appears above the main table section.
 * 
 * Matches the design from /transport/monitoring page.
 */
export function MasterPageNavigation({
  items,
  title,
  description,
  organizationName,
  breadcrumbs,
  eyebrow,
  actionButton,
  decorativeIcon,
}: MasterPageNavigationProps) {
  const pathname = usePathname();

  return (
    <div className="master-page-nav-wrapper">
      {/* Breadcrumbs */}
      {breadcrumbs && breadcrumbs.length > 0 && (
        <nav className="master-page-breadcrumb" aria-label="Breadcrumb">
          {breadcrumbs.map((crumb, index) => (
            <span key={index} className="master-page-breadcrumb-item">
              {crumb.href ? (
                <Link href={crumb.href} className="master-page-breadcrumb-link">
                  {crumb.label}
                </Link>
              ) : (
                <span className="master-page-breadcrumb-current">{crumb.label}</span>
              )}
              {index < breadcrumbs.length - 1 && (
                <svg className="master-page-breadcrumb-separator" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                </svg>
              )}
            </span>
          ))}
        </nav>
      )}

      {/* Page Title Section */}
      <div className="master-page-nav-header">
        <div className="master-page-nav-title-section">
          {(eyebrow || organizationName) && (
            <p className="master-page-nav-eyebrow">
              {eyebrow || `${organizationName} • Fleet Operations`}
            </p>
          )}
          <h1 className="master-page-nav-title">{title}</h1>
          {description && (
            <p className="master-page-nav-description">{description}</p>
          )}
        </div>

        {/* Right Side: Decorative Icon and Action Button */}
        <div className="master-page-nav-right">
          {/* Decorative Icon */}
          {decorativeIcon && (
            <div className="master-page-nav-decorative-icon">
              {decorativeIcon}
            </div>
          )}

          {/* Action Button */}
          {actionButton && (
            <div className="master-page-nav-action">
              <Link href={actionButton.href} className="master-page-nav-btn-primary" style={{ position: 'relative' }}>
                {actionButton.icon && (
                  <span className="master-page-nav-btn-icon">{actionButton.icon}</span>
                )}
                <span>{actionButton.label}</span>
                {actionButton.badge !== undefined && (
                  <span
                    style={{
                      position: 'absolute',
                      top: '-8px',
                      right: '-8px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      minWidth: '24px',
                      height: '24px',
                      padding: '0 6px',
                      fontSize: '12px',
                      fontWeight: 700,
                      color: '#ffffff',
                      background: '#3B82F6',
                      border: '2px solid #1e293b',
                      borderRadius: '50%',
                      zIndex: 10,
                      boxShadow: '0 2px 4px rgba(0, 0, 0, 0.2)',
                    }}
                  >
                    {actionButton.badge}
                  </span>
                )}
              </Link>
            </div>
          )}
        </div>
      </div>

      {/* Navigation Tabs */}
      {items.length > 0 && (
        <nav className="master-page-nav-tabs" aria-label="Page navigation">
          {items.map((item) => {
            const isActive = pathname === item.href;
            
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`master-page-nav-tab ${isActive ? 'master-page-nav-tab-active' : ''}`}
                aria-current={isActive ? 'page' : undefined}
                style={{ WebkitTapHighlightColor: 'transparent' }}
                onMouseDown={(e) => {
                  e.currentTarget.style.transform = 'none';
                  e.currentTarget.style.boxShadow = 'none';
                }}
                onMouseUp={(e) => {
                  e.currentTarget.style.transform = '';
                  e.currentTarget.style.boxShadow = '';
                }}
              >
                {item.icon && (
                  <span className="master-page-nav-tab-icon">{item.icon}</span>
                )}
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>
      )}
    </div>
  );
}
