'use client';

import Link from 'next/link';

type ApprovalTabsProps = {
  activeTab: 'pending' | 'history';
  pendingCount: number;
  historyCount: number;
};

export default function ApprovalTabs({ activeTab, pendingCount, historyCount }: ApprovalTabsProps) {
  return (
    <nav className="master-page-nav-tabs">
      <Link 
        href="/approvals" 
        className={`master-page-nav-tab ${activeTab === "pending" ? "master-page-nav-tab-active" : ""}`}
        style={{ 
          WebkitTapHighlightColor: 'transparent',
          border: 'none',
          boxShadow: 'none',
          background: 'transparent',
          outline: 'none'
        }}
        onMouseDown={(e) => {
          e.currentTarget.style.transform = 'none';
          e.currentTarget.style.boxShadow = 'none';
          e.currentTarget.style.border = 'none';
          e.currentTarget.style.borderBottom = 'none';
          e.currentTarget.style.borderLeft = 'none';
          e.currentTarget.style.borderRight = 'none';
          e.currentTarget.style.borderTop = 'none';
          e.currentTarget.style.background = 'transparent';
          e.currentTarget.style.outline = 'none';
        }}
        onMouseUp={(e) => {
          e.currentTarget.style.transform = '';
          e.currentTarget.style.boxShadow = 'none';
          e.currentTarget.style.border = 'none';
          e.currentTarget.style.borderBottom = 'none';
          e.currentTarget.style.borderLeft = 'none';
          e.currentTarget.style.borderRight = 'none';
          e.currentTarget.style.borderTop = 'none';
          e.currentTarget.style.background = 'transparent';
          e.currentTarget.style.outline = 'none';
        }}
        onClick={(e) => {
          e.currentTarget.style.border = 'none';
          e.currentTarget.style.borderBottom = 'none';
          e.currentTarget.style.outline = 'none';
        }}
      >
        <span>Pending Inbox ({pendingCount})</span>
      </Link>
      <Link 
        href="/approvals?tab=history" 
        className={`master-page-nav-tab ${activeTab === "history" ? "master-page-nav-tab-active" : ""}`}
        style={{ 
          WebkitTapHighlightColor: 'transparent',
          border: 'none',
          boxShadow: 'none',
          background: 'transparent',
          outline: 'none'
        }}
        onMouseDown={(e) => {
          e.currentTarget.style.transform = 'none';
          e.currentTarget.style.boxShadow = 'none';
          e.currentTarget.style.border = 'none';
          e.currentTarget.style.borderBottom = 'none';
          e.currentTarget.style.borderLeft = 'none';
          e.currentTarget.style.borderRight = 'none';
          e.currentTarget.style.borderTop = 'none';
          e.currentTarget.style.background = 'transparent';
          e.currentTarget.style.outline = 'none';
        }}
        onMouseUp={(e) => {
          e.currentTarget.style.transform = '';
          e.currentTarget.style.boxShadow = 'none';
          e.currentTarget.style.border = 'none';
          e.currentTarget.style.borderBottom = 'none';
          e.currentTarget.style.borderLeft = 'none';
          e.currentTarget.style.borderRight = 'none';
          e.currentTarget.style.borderTop = 'none';
          e.currentTarget.style.background = 'transparent';
          e.currentTarget.style.outline = 'none';
        }}
        onClick={(e) => {
          e.currentTarget.style.border = 'none';
          e.currentTarget.style.borderBottom = 'none';
          e.currentTarget.style.outline = 'none';
        }}
      >
        <span>My History ({historyCount})</span>
      </Link>
    </nav>
  );
}
