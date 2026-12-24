// The chart library is loaded on first use (kept out of the first download).
import { useEffect, useRef } from 'react'
import * as echarts from 'echarts/core'
import { BarChart, LineChart, ScatterChart } from 'echarts/charts'
import { GridComponent, TooltipComponent, LegendComponent, MarkLineComponent, MarkAreaComponent, DataZoomComponent } from 'echarts/components'
import { CanvasRenderer } from 'echarts/renderers'
import { useApp } from '../state'
import { chart } from '../theme'

echarts.use([BarChart, LineChart, ScatterChart, GridComponent, TooltipComponent, LegendComponent, MarkLineComponent, MarkAreaComponent, DataZoomComponent, CanvasRenderer])

/** One look for every chart: thin marks, a faint grid, names in ink, no frames. Pages only say what differs. */
function look() {
  const { ink, muted, line, faint, panel } = chart, label = { color: muted, fontSize: 12 }, name = { color: muted, fontSize: 12, align: 'left' as const }
  const axis = { axisTick: { show: false }, axisLabel: { ...label, hideOverlap: true }, nameTextStyle: name, nameGap: 12 }
  return {
    textStyle: { fontFamily: '"Hanken Grotesk", sans-serif', fontSize: 12, color: muted },
    legend: { left: 0, top: 0, itemWidth: 12, itemHeight: 3, itemGap: 18, textStyle: { color: ink, fontSize: 12 }, inactiveColor: line, pageTextStyle: { color: muted }, pageIconColor: ink, pageIconInactiveColor: line },
    tooltip: { backgroundColor: panel, borderColor: line, borderWidth: 1, padding: [7, 10], textStyle: { color: ink, fontSize: 12 }, extraCssText: 'border-radius:2px;box-shadow:none', axisPointer: { lineStyle: { color: muted }, crossStyle: { color: muted }, shadowStyle: { color: faint } } },
    categoryAxis: { ...axis, axisLine: { lineStyle: { color: line } }, splitLine: { show: false } },
    valueAxis: { ...axis, axisLine: { show: false }, splitLine: { lineStyle: { color: faint } } },
    logAxis: { ...axis, axisLine: { show: false }, splitLine: { lineStyle: { color: faint } } },
    line: { symbol: 'none', lineStyle: { width: 1.75 } },
    bar: { itemStyle: { borderRadius: 0 } },
    dataZoom: { borderColor: 'transparent', fillerColor: faint, dataBackground: { lineStyle: { color: muted, width: 1 }, areaStyle: { color: faint } }, selectedDataBackground: { lineStyle: { color: ink, width: 1 }, areaStyle: { color: faint } }, handleStyle: { color: ink, borderColor: ink }, moveHandleStyle: { color: line }, textStyle: label },
  }
}

export default function EChartImpl({ option, height = 220, onClick, ariaLabel, className }: {
  option: echarts.EChartsCoreOption; height?: number | string; onClick?: (p: { dataIndex: number; seriesName?: string; name?: string }) => void
  ariaLabel: string; className?: string
}) {
  const ref = useRef<HTMLDivElement>(null)
  const inst = useRef<echarts.ECharts | null>(null)
  const clickRef = useRef(onClick)
  clickRef.current = onClick
  const theme = useApp((s) => s.theme)
  useEffect(() => {
    if (!ref.current) return
    const c = echarts.init(ref.current, look(), { renderer: 'canvas' })
    inst.current = c
    c.on('click', (p) => clickRef.current?.(p as never))
    const ro = new ResizeObserver(() => c.resize())
    ro.observe(ref.current)
    return () => { ro.disconnect(); c.dispose(); inst.current = null }
  }, [theme])
  useEffect(() => {
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    inst.current?.setOption({ animation: !reduced, animationDuration: 350, ...(option as object) }, true)
  }, [option, theme])
  return <div ref={ref} role="img" aria-label={ariaLabel} className={className} style={{ height, width: '100%' }} />
}
