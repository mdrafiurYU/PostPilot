import { formatMetric } from '@/lib/validation'
import { Card } from '@/components/ui/card'

interface MetricCardProps {
  name: string
  value: number | null | undefined
}

export default function MetricCard({ name, value }: MetricCardProps) {
  return (
    <Card className="p-4">
      <p className="text-sm text-gray-500">{name}</p>
      <p className="mt-1 text-2xl font-semibold text-gray-900">{formatMetric(value)}</p>
    </Card>
  )
}
