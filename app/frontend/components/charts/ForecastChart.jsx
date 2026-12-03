'use client'
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, ReferenceLine } from 'recharts'

export default function ForecastChart({ actualData, forecastData, unit = 'kg' }) {
  const combinedData = [
    ...actualData.map(d => ({ ...d, type: 'actual' })),
    ...forecastData.map(d => ({ ...d, type: 'forecast' }))
  ]

  const CustomTooltip = ({ active, payload }) => {
    if (active && payload && payload.length) {
      return (
        <div className="glass rounded-lg p-2">
          <p className="text-[var(--text-primary)] text-sm">
            {payload[0].value.toFixed(1)} {unit}
          </p>
        </div>
      )
    }
    return null
  }

  return (
    <div style={{ width: '100%', height: 130 }}>
      <ResponsiveContainer>
        <AreaChart data={combinedData}>
          <defs>
            <linearGradient id="greenGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#FF6B5E" stopOpacity={0.8}/>
              <stop offset="95%" stopColor="#FF6B5E" stopOpacity={0}/>
            </linearGradient>
            <linearGradient id="purpleGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#7B61FF" stopOpacity={0.8}/>
              <stop offset="95%" stopColor="#7B61FF" stopOpacity={0}/>
            </linearGradient>
          </defs>
          
          <Area
            type="monotone"
            dataKey="value"
            stroke="#FF6B5E"
            strokeWidth={2}
            fill="url(#greenGrad)"
            data={actualData}
          />
          
          <Area
            type="monotone"
            dataKey="value"
            stroke="#7B61FF"
            strokeWidth={2}
            strokeDasharray="5 5"
            fill="url(#purpleGrad)"
            data={forecastData}
          />
          
          <ReferenceLine 
            x={actualData.length - 1} 
            stroke="var(--track)" 
            strokeWidth={1}
          />
          
          <Tooltip content={<CustomTooltip />} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  )
}
