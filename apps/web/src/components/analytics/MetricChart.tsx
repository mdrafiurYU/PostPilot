'use client'

import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts'

interface MetricChartProps {
  data: Array<{ date: string; value: number | null }>
  metricName: string
  /** Optional display formatter (e.g. percentages) for tooltip/axis values. */
  valueFormatter?: (value: number) => string
}

export default function MetricChart({ data, metricName, valueFormatter }: MetricChartProps) {
  const format = (value: number | string): string => {
    const numeric = Number(value)
    if (Number.isNaN(numeric)) return String(value)
    return valueFormatter ? valueFormatter(numeric) : numeric.toLocaleString()
  }

  return (
    <div className="rounded-lg border border-gray-200 bg-white p-4 shadow-sm">
      <p className="mb-4 text-sm font-medium text-gray-700">{metricName}</p>
      {data.length === 0 ? (
        <div className="flex h-[200px] items-center justify-center text-sm text-gray-400">
          No data for this period yet.
        </div>
      ) : (
        <ResponsiveContainer width="100%" height={200}>
          <LineChart data={data}>
            <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
            <XAxis dataKey="date" tick={{ fontSize: 12 }} />
            <YAxis tick={{ fontSize: 12 }} tickFormatter={(value: number) => format(value)} />
            <Tooltip formatter={(value) => format(value as number | string)} />
            <Line
              type="monotone"
              dataKey="value"
              stroke="#6366f1"
              strokeWidth={2}
              dot={false}
              connectNulls={false}
            />
          </LineChart>
        </ResponsiveContainer>
      )}
    </div>
  )
}
