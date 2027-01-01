import React from 'react';
import type { LucideIcon } from 'lucide-react';

export type PageHeaderBadgeColor = 'blue' | 'green' | 'amber' | 'red' | 'purple' | 'cyan' | 'emerald';

export interface PageHeaderProps {
  icon: LucideIcon;
  title: string | React.ReactNode;
  subtitle: string | React.ReactNode;
  badge?: string | React.ReactNode;
  badgeColor?: PageHeaderBadgeColor;
  actions?: React.ReactNode;
  extraContent?: React.ReactNode;
  style?: React.CSSProperties;
}

const badgeColorMap: Record<PageHeaderBadgeColor, { bg: string; color: string; border: string }> = {
  blue: {
    bg: '#e0f2fe',
    color: '#0369a1',
    border: '1px solid #bae6fd'
  },
  cyan: {
    bg: '#cffafe',
    color: '#0e7490',
    border: '1px solid #a5f3fc'
  },
  green: {
    bg: '#dcfce7',
    color: '#15803d',
    border: '1px solid #bbf7d0'
  },
  emerald: {
    bg: '#d1fae5',
    color: '#047857',
    border: '1px solid #a7f3d0'
  },
  amber: {
    bg: '#fef3c7',
    color: '#b45309',
    border: '1px solid #fde68a'
  },
  red: {
    bg: '#fee2e2',
    color: '#b91c1c',
    border: '1px solid #fecaca'
  },
  purple: {
    bg: '#f3e8ff',
    color: '#7e22ce',
    border: '1px solid #e9d5ff'
  }
};

export const PageHeader: React.FC<PageHeaderProps> = ({
  icon: Icon,
  title,
  subtitle,
  badge,
  badgeColor = 'blue',
  actions,
  extraContent,
  style
}) => {
  const bStyle = badgeColorMap[badgeColor] || badgeColorMap.blue;

  return (
    <div
      style={{
        background: 'var(--bg-card)',
        border: '1px solid var(--border)',
        borderRadius: '8px',
        padding: '8px 14px',
        display: 'flex',
        flexDirection: 'column',
        gap: '6px',
        color: 'var(--text-main)',
        boxShadow: '0 1px 2px rgba(0, 0, 0, 0.02)',
        ...style
      }}
    >
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '10px',
          width: '100%'
        }}
      >
        {/* Left Side: Icon & Title */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
          <div
            style={{
              width: '32px',
              height: '32px',
              borderRadius: '6px',
              background: '#0284c7',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#ffffff',
              boxShadow: '0 1px 4px rgba(2, 132, 199, 0.25)',
              flexShrink: 0
            }}
          >
            <Icon size={17} />
          </div>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <h2
                style={{
                  fontSize: '1.05rem',
                  fontWeight: 800,
                  color: '#0f172a',
                  margin: 0,
                  letterSpacing: '-0.01em'
                }}
              >
                {title}
              </h2>
              {badge && (
                <span
                  style={{
                    fontSize: '0.68rem',
                    padding: '1px 7px',
                    borderRadius: '4px',
                    fontWeight: 700,
                    letterSpacing: '0.02em',
                    background: bStyle.bg,
                    color: bStyle.color,
                    border: bStyle.border
                  }}
                >
                  {badge}
                </span>
              )}
            </div>
            {subtitle && (
              <p
                style={{
                  fontSize: '0.74rem',
                  color: '#64748b',
                  margin: '1px 0 0 0',
                  lineHeight: 1.3
                }}
              >
                {subtitle}
              </p>
            )}
          </div>
        </div>

        {/* Right Side: Actions */}
        {actions && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            {actions}
          </div>
        )}
      </div>

      {/* Extra Content (Subtabs, Horizon Bar, Filters if nested in header) */}
      {extraContent && (
        <div style={{ width: '100%', borderTop: '1px solid #e2e8f0', paddingTop: '6px' }}>
          {extraContent}
        </div>
      )}
    </div>
  );
};
