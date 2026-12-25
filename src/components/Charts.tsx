import { useState } from 'react';
import { formatINR, formatShortINR } from '../engine';
import type { CategoryBreakdown, DayBreakdown } from '../types';

interface DonutChartProps {
  items: CategoryBreakdown[];
  total: number;
}

export function DonutChart({ items, total }: DonutChartProps) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const size = 210;
  const strokeWidth = 28;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;

  const selected = items.find((i) => i.id === selectedId) || null;

  let cumulativePct = 0;
  const segments = items.map((item) => {
    const pct = total > 0 ? item.total / total : 0;
    const dashLen = pct * circumference;
    const offset = -cumulativePct * circumference;
    cumulativePct += pct;
    return {
      ...item,
      dashArray: `${Math.max(0, dashLen - 1.5)} ${circumference}`,
      dashOffset: offset,
    };
  });

  return (
    <div className="donut-wrap">
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        className="donut-svg"
        role="img"
        aria-label="Category spending distribution"
      >
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="#E5E5EA"
          strokeWidth={strokeWidth}
        />
        {segments.map((seg) => {
          const isSelected = selectedId === seg.id;
          return (
            <circle
              key={seg.id}
              cx={size / 2}
              cy={size / 2}
              r={radius}
              fill="none"
              stroke={seg.color}
              strokeWidth={isSelected ? strokeWidth + 5 : strokeWidth}
              strokeDasharray={seg.dashArray}
              strokeDashoffset={seg.dashOffset}
              transform={`rotate(-90 ${size / 2} ${size / 2})`}
              style={{ cursor: 'pointer', transition: 'stroke-width 0.18s ease' }}
              onClick={() => setSelectedId(isSelected ? null : seg.id)}
            />
          );
        })}
      </svg>
      <div className="donut-center" onClick={() => setSelectedId(null)}>
        {selected ? (
          <>
            <span className="donut-center-emoji">{selected.icon}</span>
            <span className="donut-center-label">{selected.name}</span>
            <span className="donut-center-val">{formatINR(selected.total)}</span>
            <span className="donut-center-sub">{selected.pct.toFixed(1)}%</span>
          </>
        ) : (
          <>
            <span className="donut-center-label">Total Spent</span>
            <span className="donut-center-val">{formatINR(total)}</span>
            <span className="donut-center-sub">{items.length} categories</span>
          </>
        )}
      </div>
    </div>
  );
}

interface DailyBarChartProps {
  days: DayBreakdown[];
}

export function DailyBarChart({ days }: DailyBarChartProps) {
  const [activeIdx, setActiveIdx] = useState<number | null>(null);

  if (days.length === 0) {
    return <p className="empty-inline">No daily expenses recorded yet.</p>;
  }

  const maxVal = Math.max(...days.map((d) => d.total), 1);
  const chartHeight = 156;
  const barAreaHeight = 112;
  const colWidth = Math.max(46, Math.floor(320 / Math.max(days.length, 1)));
  const svgWidth = Math.max(300, days.length * colWidth + 16);

  const peakVal = Math.max(...days.map((d) => d.total));
  const activeDay = activeIdx !== null ? days[activeIdx] : null;

  return (
    <div>
      {activeDay && (
        <div className="chart-inspector">
          <span>{activeDay.fullLabel}</span>
          <strong>
            {formatINR(activeDay.total)} ({activeDay.count}{' '}
            {activeDay.count === 1 ? 'item' : 'items'})
          </strong>
        </div>
      )}
      <div className="bar-scroll">
        <svg
          width={svgWidth}
          height={chartHeight}
          viewBox={`0 0 ${svgWidth} ${chartHeight}`}
          role="img"
          aria-label="Daily spending chart"
        >
          {/* Baseline */}
          <line
            x1={8}
            y1={barAreaHeight + 20}
            x2={svgWidth - 8}
            y2={barAreaHeight + 20}
            stroke="#E5E5EA"
            strokeWidth={1}
          />
          {days.map((day, idx) => {
            const h = Math.max(6, (day.total / maxVal) * barAreaHeight);
            const x = 8 + idx * colWidth + (colWidth - 28) / 2;
            const y = barAreaHeight + 20 - h;
            const isPeak = day.total === peakVal && days.length > 1;
            const isActive = activeIdx === idx;
            const fill = isActive ? '#5856D6' : isPeak ? '#FF9500' : '#007AFF';

            return (
              <g
                key={day.date}
                style={{ cursor: 'pointer' }}
                onClick={() => setActiveIdx(isActive ? null : idx)}
              >
                <text
                  x={x + 14}
                  y={y - 6}
                  textAnchor="middle"
                  fontSize="10"
                  fontWeight="600"
                  fill={isActive ? '#5856D6' : '#6E6E73'}
                >
                  {formatShortINR(day.total)}
                </text>
                <rect
                  x={x}
                  y={y}
                  width={28}
                  height={h}
                  rx={7}
                  ry={7}
                  fill={fill}
                  opacity={activeIdx === null || isActive ? 1 : 0.55}
                />
                <text
                  x={x + 14}
                  y={barAreaHeight + 37}
                  textAnchor="middle"
                  fontSize="10.5"
                  fontWeight={isActive ? '700' : '500'}
                  fill={isActive ? '#1C1C1E' : '#8E8E93'}
                >
                  {day.shortLabel}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}
