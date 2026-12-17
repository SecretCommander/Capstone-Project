import React, { useMemo, useState } from 'react';
import { formatCompactIDR, formatIDR, formatPeriodLabel } from '../lib/format';
import type { ForecastResultPayload } from '../types';

interface ForecastChartProps {
  forecast: ForecastResultPayload;
  showConfidenceBands?: boolean;
  showFittedLine?: boolean;
  height?: number;
}

interface CombinedNode {
  index: number;
  period: string;
  kind: 'historical' | 'forecast';
  actual?: number;
  fitted?: number;
  forecast?: number;
  baseline?: number;
  lower80?: number;
  upper80?: number;
  lower95?: number;
  upper95?: number;
  orders?: number;
}

export const ForecastChart: React.FC<ForecastChartProps> = ({
  forecast,
  showConfidenceBands = true,
  showFittedLine = true,
  height = 340,
}) => {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const nodes = useMemo<CombinedNode[]>(() => {
    const histNodes: CombinedNode[] = forecast.historical_series.map((h, i) => ({
      index: i,
      period: h.period,
      kind: 'historical',
      actual: h.revenue,
      fitted: h.fitted,
      orders: h.order_count,
    }));

    const offset = histNodes.length;
    const fcNodes: CombinedNode[] = forecast.forecast_series.map((f, i) => ({
      index: offset + i,
      period: f.period,
      kind: 'forecast',
      forecast: f.forecast_revenue,
      baseline: f.baseline_revenue,
      lower80: f.lower_80,
      upper80: f.upper_80,
      lower95: f.lower_95,
      upper95: f.upper_95,
      orders: f.projected_orders,
    }));

    return [...histNodes, ...fcNodes];
  }, [forecast]);

  const width = 920;
  const padLeft = 72;
  const padRight = 24;
  const padTop = 24;
  const padBottom = 42;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const { minY, maxY, yTicks } = useMemo(() => {
    const vals: number[] = [];
    for (const n of nodes) {
      if (n.actual !== undefined) vals.push(n.actual);
      if (n.fitted !== undefined && showFittedLine) vals.push(n.fitted);
      if (n.forecast !== undefined) vals.push(n.forecast);
      if (showConfidenceBands && n.upper95 !== undefined) vals.push(n.upper95);
      if (showConfidenceBands && n.lower95 !== undefined) vals.push(n.lower95);
    }
    const rawMin = vals.length ? Math.min(...vals) : 0;
    const rawMax = vals.length ? Math.max(...vals) : 100_000_000;
    const unit = rawMax < 25_000_000 ? 1_000_000 : 5_000_000;
    const floor = Math.max(0, Math.floor((rawMin * 0.9) / unit) * unit);
    const ceil = Math.ceil((rawMax * 1.06) / unit) * unit;
    const step = Math.max(1, (ceil - floor) / 4);
    const ticks = [0, 1, 2, 3, 4].map((i) => Math.round(floor + step * i));
    return { minY: floor, maxY: ceil, yTicks: ticks };
  }, [nodes, showConfidenceBands, showFittedLine]);

  const xPos = (i: number) =>
    nodes.length <= 1 ? padLeft : padLeft + (i / (nodes.length - 1)) * plotW;

  const yPos = (val: number) => {
    const span = Math.max(1, maxY - minY);
    return padTop + plotH - ((val - minY) / span) * plotH;
  };

  const histEndIdx = forecast.historical_series.length - 1;

  // Build SVG paths
  const actualPath = useMemo(() => {
    const pts = nodes
      .filter((n) => n.actual !== undefined)
      .map((n) => `${n.index === 0 ? 'M' : 'L'} ${xPos(n.index).toFixed(1)} ${yPos(n.actual!).toFixed(1)}`);
    return pts.join(' ');
  }, [nodes, maxY, minY]);

  const fittedPath = useMemo(() => {
    if (!showFittedLine) return '';
    const pts = nodes
      .filter((n) => n.fitted !== undefined)
      .map((n, idx) => `${idx === 0 ? 'M' : 'L'} ${xPos(n.index).toFixed(1)} ${yPos(n.fitted!).toFixed(1)}`);
    return pts.join(' ');
  }, [nodes, showFittedLine, maxY, minY]);

  const forecastPath = useMemo(() => {
    const lastHist = nodes[histEndIdx];
    const fcNodes = nodes.filter((n) => n.kind === 'forecast');
    if (!lastHist || fcNodes.length === 0) return '';
    const start = `M ${xPos(lastHist.index).toFixed(1)} ${yPos(lastHist.actual ?? 0).toFixed(1)}`;
    const rest = fcNodes.map(
      (n) => `L ${xPos(n.index).toFixed(1)} ${yPos(n.forecast ?? 0).toFixed(1)}`
    );
    return [start, ...rest].join(' ');
  }, [nodes, histEndIdx, maxY, minY]);

  const band95Path = useMemo(() => {
    if (!showConfidenceBands) return '';
    const lastHist = nodes[histEndIdx];
    const fcNodes = nodes.filter((n) => n.kind === 'forecast');
    if (!lastHist || fcNodes.length === 0) return '';
    const anchorX = xPos(lastHist.index).toFixed(1);
    const anchorY = yPos(lastHist.actual ?? 0).toFixed(1);
    const top = fcNodes.map(
      (n) => `L ${xPos(n.index).toFixed(1)} ${yPos(n.upper95 ?? 0).toFixed(1)}`
    );
    const bottom = [...fcNodes]
      .reverse()
      .map((n) => `L ${xPos(n.index).toFixed(1)} ${yPos(n.lower95 ?? 0).toFixed(1)}`);
    return `M ${anchorX} ${anchorY} ${top.join(' ')} ${bottom.join(' ')} Z`;
  }, [nodes, histEndIdx, showConfidenceBands, maxY, minY]);

  const band80Path = useMemo(() => {
    if (!showConfidenceBands) return '';
    const lastHist = nodes[histEndIdx];
    const fcNodes = nodes.filter((n) => n.kind === 'forecast');
    if (!lastHist || fcNodes.length === 0) return '';
    const anchorX = xPos(lastHist.index).toFixed(1);
    const anchorY = yPos(lastHist.actual ?? 0).toFixed(1);
    const top = fcNodes.map(
      (n) => `L ${xPos(n.index).toFixed(1)} ${yPos(n.upper80 ?? 0).toFixed(1)}`
    );
    const bottom = [...fcNodes]
      .reverse()
      .map((n) => `L ${xPos(n.index).toFixed(1)} ${yPos(n.lower80 ?? 0).toFixed(1)}`);
    return `M ${anchorX} ${anchorY} ${top.join(' ')} ${bottom.join(' ')} Z`;
  }, [nodes, histEndIdx, showConfidenceBands, maxY, minY]);

  const activeNode = hoverIdx !== null ? nodes[hoverIdx] : null;
  const xTickStep = Math.max(1, Math.ceil(nodes.length / 10));

  return (
    <div className="relative w-full select-none">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-3 text-xs text-slate-600">
        <div className="flex flex-wrap items-center gap-5">
          <span className="inline-flex items-center gap-2">
            <span className="h-0.5 w-4 bg-slate-900 inline-block" />
            Pendapatan Aktual
          </span>
          {showFittedLine && (
            <span className="inline-flex items-center gap-2">
              <span className="h-0.5 w-4 border-t-2 border-dashed border-slate-400 inline-block" />
              Fit Model Historis
            </span>
          )}
          <span className="inline-flex items-center gap-2">
            <span className="h-0.5 w-4 bg-teal-700 inline-block" />
            Proyeksi Model
          </span>
          {showConfidenceBands && (
            <span className="inline-flex items-center gap-2">
              <span className="h-3 w-4 rounded-xs bg-teal-700/15 border border-teal-700/30 inline-block" />
              Interval Kepercayaan 80%
            </span>
          )}
        </div>
        <span className="font-mono text-[11px] text-slate-500 tabular-nums">
          {forecast.historical_series.length} bln historis · {forecast.horizon_months} bln proyeksi
        </span>
      </div>

      <div className="relative w-full overflow-hidden">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-auto block"
          onMouseLeave={() => setHoverIdx(null)}
        >
          {/* Horizontal Gridlines & Y Labels */}
          {yTicks.map((tick) => {
            const y = yPos(tick);
            return (
              <g key={tick}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={width - padRight}
                  y2={y}
                  stroke="#E2E8F0"
                  strokeWidth="1"
                />
                <text
                  x={padLeft - 10}
                  y={y + 4}
                  textAnchor="end"
                  className="fill-slate-500 font-mono text-[11px]"
                >
                  {formatCompactIDR(tick)}
                </text>
              </g>
            );
          })}

          {/* Forecast region subtle background */}
          {histEndIdx >= 0 && nodes.length > histEndIdx + 1 && (
            <g>
              <rect
                x={xPos(histEndIdx)}
                y={padTop}
                width={width - padRight - xPos(histEndIdx)}
                height={plotH}
                fill="#F0FDFA"
                opacity="0.55"
              />
              <line
                x1={xPos(histEndIdx)}
                y1={padTop}
                x2={xPos(histEndIdx)}
                y2={padTop + plotH}
                stroke="#0F766E"
                strokeWidth="1"
                strokeDasharray="4 4"
                opacity="0.55"
              />
              <text
                x={xPos(histEndIdx) + 8}
                y={padTop + 14}
                className="fill-teal-800 font-medium text-[11px]"
              >
                Horizon Proyeksi
              </text>
            </g>
          )}

          {/* Confidence Bands */}
          {band95Path && <path d={band95Path} fill="#0F766E" opacity="0.09" />}
          {band80Path && <path d={band80Path} fill="#0F766E" opacity="0.16" />}

          {/* Fitted historical line */}
          {fittedPath && (
            <path
              d={fittedPath}
              fill="none"
              stroke="#94A3B8"
              strokeWidth="1.5"
              strokeDasharray="4 3"
            />
          )}

          {/* Historical actual line */}
          {actualPath && (
            <path
              d={actualPath}
              fill="none"
              stroke="#0F172A"
              strokeWidth="2.25"
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          )}

          {/* Forecast line */}
          {forecastPath && (
            <path
              d={forecastPath}
              fill="none"
              stroke="#0F766E"
              strokeWidth="2.5"
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          )}

          {/* Forecast points */}
          {nodes
            .filter((n) => n.kind === 'forecast')
            .map((n) => (
              <circle
                key={n.period}
                cx={xPos(n.index)}
                cy={yPos(n.forecast ?? 0)}
                r={hoverIdx === n.index ? 5 : 3.2}
                fill="#FFFFFF"
                stroke="#0F766E"
                strokeWidth="2"
              />
            ))}

          {/* X Axis Ticks */}
          {nodes.map((n, i) => {
            if (i % xTickStep !== 0 && i !== nodes.length - 1) return null;
            return (
              <text
                key={n.period}
                x={xPos(i)}
                y={height - 12}
                textAnchor="middle"
                className="fill-slate-500 font-mono text-[10.5px]"
              >
                {formatPeriodLabel(n.period)}
              </text>
            );
          })}

          {/* Hover Crosshair & Active Point */}
          {activeNode && (
            <g>
              <line
                x1={xPos(activeNode.index)}
                y1={padTop}
                x2={xPos(activeNode.index)}
                y2={padTop + plotH}
                stroke="#64748B"
                strokeWidth="1"
                strokeDasharray="3 3"
              />
              <circle
                cx={xPos(activeNode.index)}
                cy={yPos(activeNode.actual ?? activeNode.forecast ?? 0)}
                r="5"
                fill={activeNode.kind === 'historical' ? '#0F172A' : '#0F766E'}
                stroke="#FFFFFF"
                strokeWidth="2"
              />
            </g>
          )}

          {/* Invisible hover columns */}
          {nodes.map((n, i) => {
            const colW = plotW / Math.max(1, nodes.length);
            return (
              <rect
                key={`hit-${n.period}`}
                x={xPos(i) - colW / 2}
                y={padTop}
                width={colW}
                height={plotH}
                fill="transparent"
                className="cursor-crosshair"
                onMouseEnter={() => setHoverIdx(i)}
              />
            );
          })}
        </svg>

        {/* Floating Tooltip */}
        {activeNode && (
          <div
            className="pointer-events-none absolute top-3 z-10 w-64 rounded-lg border border-slate-200 bg-white/95 p-3 shadow-sm backdrop-blur-xs text-xs"
            style={{
              left:
                activeNode.index > nodes.length * 0.62
                  ? 'auto'
                  : `${Math.min(72, Math.max(6, (activeNode.index / Math.max(1, nodes.length - 1)) * 84))}%`,
              right:
                activeNode.index > nodes.length * 0.62 ? '28px' : 'auto',
            }}
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-1.5 mb-2">
              <span className="font-semibold text-slate-900">
                {formatPeriodLabel(activeNode.period)}
              </span>
              <span className="text-[11px] font-medium text-slate-500">
                {activeNode.kind === 'historical' ? 'Aktual' : 'Proyeksi'}
              </span>
            </div>

            {activeNode.kind === 'historical' ? (
              <div className="space-y-1 tabular-nums">
                <div className="flex justify-between">
                  <span className="text-slate-500">Pendapatan Aktual</span>
                  <span className="font-mono font-semibold text-slate-900">
                    {formatIDR(activeNode.actual ?? 0)}
                  </span>
                </div>
                {activeNode.fitted !== undefined && (
                  <div className="flex justify-between">
                    <span className="text-slate-500">Fit Model</span>
                    <span className="font-mono text-slate-600">
                      {formatIDR(activeNode.fitted)}
                    </span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-slate-500">Volume Order</span>
                  <span className="font-mono text-slate-700">
                    {activeNode.orders} PO
                  </span>
                </div>
              </div>
            ) : (
              <div className="space-y-1 tabular-nums">
                <div className="flex justify-between">
                  <span className="text-slate-500">Prediksi Pendapatan</span>
                  <span className="font-mono font-semibold text-teal-800">
                    {formatIDR(activeNode.forecast ?? 0)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Rentang 80%</span>
                  <span className="font-mono text-slate-600">
                    {formatCompactIDR(activeNode.lower80 ?? 0)} –{' '}
                    {formatCompactIDR(activeNode.upper80 ?? 0)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Estimasi PO</span>
                  <span className="font-mono text-slate-700">
                    {activeNode.orders} PO
                  </span>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
