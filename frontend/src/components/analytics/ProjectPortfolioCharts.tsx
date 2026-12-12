import { memo, useMemo } from 'react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import {
  CHART_AXIS_TICK,
  CHART_GRID_STROKE,
  CHART_TOOLTIP_ITEM_STYLE,
  CHART_TOOLTIP_LABEL_STYLE,
  CHART_TOOLTIP_STYLE,
} from '../../lib/theme'
import type { BackendTaskRecord, ManagedProjectRecord } from '../../types/api'
import { Badge, Card, CardContent, CardDescription, CardHeader, CardTitle, EmptyState } from '../ui'

export interface ProjectPortfolioChartsProps {
  projects: ManagedProjectRecord[]
  tasks: BackendTaskRecord[]
  reduceMotion: boolean
}

export const ProjectPortfolioCharts = memo(function ProjectPortfolioCharts({
  projects,
  tasks,
  reduceMotion,
}: ProjectPortfolioChartsProps) {
  const projectDonutData = useMemo(
    () =>
      [
        {
          name: 'Active',
          value: projects.filter((p) => p.status === 'Active').length,
          color: '#4680ff',
        },
        {
          name: 'Completed',
          value: projects.filter((p) => p.status === 'Completed').length,
          color: '#1de9b6',
        },
        {
          name: 'Attention Required',
          value: projects.filter((p) => p.status === 'At Risk').length,
          color: '#f44336',
        },
      ].filter((d) => d.value > 0),
    [projects],
  )

  const taskDonutData = useMemo(
    () =>
      [
        {
          name: 'Completed',
          value: tasks.filter((t) => t.status === 'Completed').length,
          color: '#1de9b6',
        },
        {
          name: 'In Progress',
          value: tasks.filter((t) => t.status === 'In Progress').length,
          color: '#04a9f5',
        },
        {
          name: 'Pending',
          value: tasks.filter((t) => t.status === 'Pending').length,
          color: '#a389d4',
        },
        {
          name: 'Delayed (Plan Exceeded)',
          value: tasks.filter((t) => t.status === 'Delayed').length,
          color: '#f59300',
        },
      ].filter((d) => d.value > 0),
    [tasks],
  )

  const projectComparisonData = useMemo(
    () =>
      projects.map((p) => ({
        code: p.project_code.replace('BX-DEMO-', '#'),
        name: p.name.replace(' (Demo)', ''),
        Planned: p.planned_progress_pct,
        Actual: p.actual_progress_pct,
      })),
    [projects],
  )

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      {/* Donut 1: Project Distribution */}

      <Card className="lg:col-span-4 flex flex-col">
        <CardHeader>
          <div>
            <CardTitle>Project Status Breakdown</CardTitle>
            <CardDescription>Active vs. Completed vs. Attention Required.</CardDescription>
          </div>
          <Badge variant="info">Saved Records</Badge>
        </CardHeader>
        <CardContent className="flex-1">
          {projectDonutData.length === 0 ? (
            <EmptyState title="No projects match filters" description="Reset filters to display distribution." />
          ) : (
            <div className="h-[240px] w-full min-w-0 sm:h-[250px]" aria-label="Project status donut chart">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={projectDonutData}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="45%"
                    innerRadius={44}
                    outerRadius={70}
                    paddingAngle={2}
                    isAnimationActive={!reduceMotion}
                  >
                    {projectDonutData.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} stroke="var(--bx-white-pure)" strokeWidth={1.5} />
                    ))}
                  </Pie>
                  <Tooltip
                    formatter={(val) => [`${val ?? 0} project(s)`, undefined]}
                    contentStyle={CHART_TOOLTIP_STYLE}
                    itemStyle={CHART_TOOLTIP_ITEM_STYLE}
                    labelStyle={CHART_TOOLTIP_LABEL_STYLE}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px', color: 'var(--bx-muted)' }} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Donut 2: Task Status Distribution */}
      <Card className="lg:col-span-4 flex flex-col">
        <CardHeader>
          <div>
            <CardTitle>Construction Task Distribution</CardTitle>
            <CardDescription>Completed, In Progress, Pending &amp; Delayed tasks.</CardDescription>
          </div>
          <Badge variant="info">Saved Records</Badge>
        </CardHeader>
        <CardContent className="flex-1">
          {taskDonutData.length === 0 ? (
            <EmptyState title="No tasks match filters" description="Reset filters to display task status split." />
          ) : (
            <div className="h-[240px] w-full" aria-label="Construction task status donut chart">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={taskDonutData}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={52}
                    outerRadius={80}
                    paddingAngle={2}
                    isAnimationActive={!reduceMotion}
                  >
                    {taskDonutData.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} stroke="var(--bx-white-pure)" strokeWidth={1.5} />
                    ))}
                  </Pie>
                  <Tooltip
                    formatter={(val) => [`${val ?? 0} task(s)`, undefined]}
                    contentStyle={CHART_TOOLTIP_STYLE}
                    itemStyle={CHART_TOOLTIP_ITEM_STYLE}
                    labelStyle={CHART_TOOLTIP_LABEL_STYLE}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px', color: 'var(--bx-muted)' }} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Bar Chart: Project-Wise Performance */}
      <Card className="lg:col-span-4 flex flex-col">
        <CardHeader>
          <div>
            <CardTitle>Project Progress Comparison</CardTitle>
            <CardDescription>Planned vs. Actual completion (%) by project.</CardDescription>
          </div>
          <Badge variant="info">Saved Records</Badge>
        </CardHeader>
        <CardContent className="flex-1">
          {projectComparisonData.length === 0 ? (
            <EmptyState title="No projects selected" description="Adjust filters to compare projects." />
          ) : (
            <div className="h-[240px] w-full" aria-label="Project progress comparison bar chart">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={projectComparisonData}
                  margin={{ top: 8, right: 8, left: -16, bottom: 4 }}
                  barGap={4}
                >
                  <CartesianGrid stroke={CHART_GRID_STROKE} strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="code" tick={CHART_AXIS_TICK} axisLine={{ stroke: CHART_GRID_STROKE }} />
                  <YAxis domain={[0, 100]} unit="%" tick={CHART_AXIS_TICK} axisLine={false} />
                  <Tooltip
                    formatter={(val) => [`${val ?? 0}%`, undefined]}
                    labelFormatter={(label, payload) => {
                      const rowName = payload?.[0]?.payload?.name as string | undefined
                      return rowName ? `${label} — ${rowName}` : String(label)
                    }}
                    contentStyle={CHART_TOOLTIP_STYLE}
                    itemStyle={CHART_TOOLTIP_ITEM_STYLE}
                    labelStyle={CHART_TOOLTIP_LABEL_STYLE}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px', color: 'var(--bx-muted)' }} />
                  <Bar
                    dataKey="Actual"
                    name="Actual (%)"
                    fill="#4680ff"
                    radius={[4, 4, 0, 0]}
                    isAnimationActive={!reduceMotion}
                  />
                  <Bar
                    dataKey="Planned"
                    name="Planned (%)"
                    fill="#04a9f5"
                    radius={[4, 4, 0, 0]}
                    isAnimationActive={!reduceMotion}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
})
