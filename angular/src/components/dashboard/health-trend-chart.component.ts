
import { Component, ElementRef, ViewChild, AfterViewInit, OnChanges, input, effect, OnDestroy, HostListener } from '@angular/core';
import { CommonModule } from '@angular/common';
import * as d3 from 'd3';

export interface DailyCheckin {
  date: string; // "Seg", "Ter", etc or ISO date
  mood: string; // 'great', 'good', 'neutral', 'sad', 'awful'
}

@Component({
  selector: 'app-health-trend-chart',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="w-full h-full relative flex flex-col">
      @if (data().length === 0) {
        <!-- Empty State -->
        <div class="absolute inset-0 flex flex-col items-center justify-center text-center p-6 z-10">
          <div class="w-16 h-16 rounded-full bg-cyan-900/20 flex items-center justify-center mb-4 border border-cyan-500/20">
            <svg class="w-8 h-8 text-cyan-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M7 12l3-3 3 3 4-4M8 21l4-4 4 4M3 4h18M4 4h16v12a1 1 0 01-1 1H5a1 1 0 01-1-1V4z" />
            </svg>
          </div>
          <p class="text-white font-bold text-sm mb-1">Sem dados suficientes</p>
          <p class="text-cyan-200/50 text-xs mb-4 max-w-[200px]">Faça seu primeiro check-in para visualizar sua tendência de saúde.</p>
        </div>
      } @else {
        <!-- Chart Container -->
        <div #chartContainer class="w-full h-full min-h-[200px] animate-fade-in"></div>
      }
    </div>
  `,
  styles: [`
    :host {
      display: block;
      width: 100%;
      height: 100%;
    }
  `]
})
export class HealthTrendChartComponent implements AfterViewInit, OnDestroy {
  @ViewChild('chartContainer') private chartContainer!: ElementRef;
  
  data = input<DailyCheckin[]>([]);
  
  private resizeObserver: ResizeObserver | null = null;
  private moodMap: Record<string, number> = {
    'great': 5,
    'good': 4,
    'neutral': 3,
    'sad': 2,
    'awful': 1
  };

  constructor() {
    // Redraw when data changes
    effect(() => {
      const checkins = this.data();
      if (checkins.length > 0) {
        // Small delay to ensure container is rendered
        setTimeout(() => this.createChart(), 50);
      }
    });
  }

  ngAfterViewInit() {
    if (this.chartContainer) {
      this.resizeObserver = new ResizeObserver(() => {
        this.createChart();
      });
      this.resizeObserver.observe(this.chartContainer.nativeElement);
    }
  }

  ngOnDestroy() {
    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
    }
  }

  @HostListener('window:resize')
  onResize() {
    this.createChart();
  }

  private createChart(): void {
    if (!this.chartContainer || this.data().length === 0) return;

    const element = this.chartContainer.nativeElement;
    // Clear previous
    d3.select(element).selectAll('*').remove();

    const margin = { top: 20, right: 10, bottom: 30, left: 10 };
    const width = element.offsetWidth - margin.left - margin.right;
    const height = element.offsetHeight - margin.top - margin.bottom;

    if (width <= 0 || height <= 0) return;

    const svg = d3.select(element)
      .append('svg')
      .attr('width', width + margin.left + margin.right)
      .attr('height', height + margin.top + margin.bottom)
      .append('g')
      .attr('transform', `translate(${margin.left},${margin.top})`);

    // Prepare Data
    const dataset = this.data().map(d => ({
      date: d.date,
      value: this.moodMap[d.mood] || 3 // Default to neutral if unknown
    }));

    // Scales
    const x = d3.scalePoint()
      .domain(dataset.map(d => d.date))
      .range([0, width])
      .padding(0.1);

    const y = d3.scaleLinear()
      .domain([0, 6]) // 0 to 6 to give some headspace above 5
      .range([height, 0]);

    // Gradient Definition
    const defs = svg.append('defs');
    const gradient = defs.append('linearGradient')
      .attr('id', 'area-gradient')
      .attr('x1', '0%')
      .attr('y1', '0%')
      .attr('x2', '0%')
      .attr('y2', '100%');

    gradient.append('stop')
      .attr('offset', '0%')
      .attr('stop-color', '#00F0FF') // Neon Cyan
      .attr('stop-opacity', 0.5);

    gradient.append('stop')
      .attr('offset', '100%')
      .attr('stop-color', '#00F0FF')
      .attr('stop-opacity', 0);

    // Area Generator
    const area = d3.area<any>()
      .x(d => x(d.date)!)
      .y0(height)
      .y1(d => y(d.value))
      .curve(d3.curveMonotoneX); // Smooth curve

    // Line Generator
    const line = d3.line<any>()
      .x(d => x(d.date)!)
      .y(d => y(d.value))
      .curve(d3.curveMonotoneX);

    // Draw Area
    svg.append('path')
      .datum(dataset)
      .attr('class', 'area')
      .attr('d', area)
      .style('fill', 'url(#area-gradient)');

    // Draw Line
    svg.append('path')
      .datum(dataset)
      .attr('class', 'line')
      .attr('fill', 'none')
      .attr('stroke', '#00F0FF')
      .attr('stroke-width', 3)
      .attr('d', line)
      .attr('filter', 'drop-shadow(0 0 5px rgba(0, 240, 255, 0.5))'); // Neon Glow

    // Draw Dots
    svg.selectAll('.dot')
      .data(dataset)
      .enter()
      .append('circle')
      .attr('class', 'dot')
      .attr('cx', d => x(d.date)!)
      .attr('cy', d => y(d.value))
      .attr('r', 4)
      .attr('fill', '#050b14')
      .attr('stroke', '#00F0FF')
      .attr('stroke-width', 2);

    // X Axis Labels
    svg.append('g')
      .attr('transform', `translate(0,${height})`)
      .call(d3.axisBottom(x).tickSize(0).tickPadding(10))
      .select('.domain').remove();

    // Style Axis Text
    svg.selectAll('.tick text')
      .attr('fill', 'rgba(255,255,255,0.5)')
      .style('font-family', 'Poppins')
      .style('font-size', '10px');
  }
}
