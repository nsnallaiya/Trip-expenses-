import { APP_VERSION, TRIP_TYPE_META } from './defaults';
import {
  computeBudgetBurnRate,
  computeCategoryPayerMatrix,
  computePlaceBreakdown,
  formatDisplayTime,
  formatShortDate,
  getNowDateStr,
} from './engine';
import { formatDuration, formatElevation } from './journeyEngine';
import type {
  CategoryItem,
  Expense,
  JourneyAnalytics,
  PayerItem,
  PaymentModeItem,
  PdfTemplateId,
  Trip,
  TripAnalytics,
} from './types';

function formatPdfINR(amount: number, showDecimals = false): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const hasFraction = Math.abs(safe % 1) > 0.001;
  const formatted = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: showDecimals || hasFraction ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(Math.abs(safe));
  return `${safe < 0 ? '-' : ''}Rs. ${formatted}`;
}

async function loadImageAsDataUrl(url: string): Promise<string | null> {
  try {
    const resp = await fetch(url);
    if (!resp.ok) return null;
    const blob = await resp.blob();
    return await new Promise<string | null>((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

export interface GeneratePdfParams {
  template: PdfTemplateId;
  trip: Trip;
  analytics: TripAnalytics;
  journeyAnalytics: JourneyAnalytics | null;
  expenses: Expense[];
  categories: CategoryItem[];
  payers: PayerItem[];
  paymentModes: PaymentModeItem[];
  filterNote?: string;
}

export async function generateAndShareTripPdf(
  params: GeneratePdfParams
): Promise<'shared' | 'downloaded'> {
  const {
    template,
    trip,
    analytics,
    journeyAnalytics,
    expenses,
    categories,
    payers,
    paymentModes,
    filterNote,
  } = params;

  const [{ jsPDF }, { autoTable }] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ]);

  type DocWithAutoTable = InstanceType<typeof jsPDF> & {
    lastAutoTable?: { finalY?: number };
  };

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' }) as DocWithAutoTable;
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 14;
  const contentW = pageW - margin * 2;

  const navy: [number, number, number] = [14, 39, 82];
  const gold: [number, number, number] = [201, 164, 92];
  const lightBg: [number, number, number] = [244, 247, 252];
  const darkText: [number, number, number] = [28, 28, 30];
  const mutedText: [number, number, number] = [105, 108, 118];

  const crestDataUrl = await loadImageAsDataUrl('./nsn-crest.png');

  // --- Header Banner ---
  doc.setFillColor(navy[0], navy[1], navy[2]);
  doc.rect(0, 0, pageW, 34, 'F');
  doc.setFillColor(gold[0], gold[1], gold[2]);
  doc.rect(0, 34, pageW, 1.3, 'F');

  let titleX = margin;
  if (crestDataUrl) {
    try {
      doc.addImage(crestDataUrl, 'PNG', margin, 5, 36, 22);
      titleX = margin + 40;
    } catch {
      titleX = margin;
    }
  }

  const templateTitle =
    template === 'executive'
      ? 'Executive Trip Summary'
      : template === 'full_audit'
      ? 'Full Trip Audit Statement'
      : 'Vehicle, Odometer & Mileage Log';

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text(`NSN Trip Ledger — ${trip.name}`, titleX, 13.5, { maxWidth: pageW - titleX - margin });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(224, 232, 245);
  doc.text(templateTitle, titleX, 20);

  const metaLine = [
    TRIP_TYPE_META[trip.type].label,
    `${formatShortDate(trip.startDate)}${trip.endDate ? ` to ${formatShortDate(trip.endDate)}` : ' (Ongoing)'}`,
    trip.vehicle ? `Vehicle: ${trip.vehicle}` : '',
    filterNote ? `Filter: ${filterNote}` : '',
  ]
    .filter(Boolean)
    .join('  |  ');

  doc.setFontSize(8.2);
  doc.text(metaLine, titleX, 26.5, { maxWidth: pageW - titleX - margin });

  let y = 41;

  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > pageH - 18) {
      doc.addPage();
      y = 18;
    }
  };

  const drawSectionHeading = (title: string) => {
    ensureSpace(16);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(navy[0], navy[1], navy[2]);
    doc.text(title, margin, y);
    doc.setDrawColor(gold[0], gold[1], gold[2]);
    doc.setLineWidth(0.5);
    doc.line(margin, y + 1.8, pageW - margin, y + 1.8);
    y += 6.5;
  };

  const drawKpiRow = (cards: Array<{ label: string; value: string; sub?: string }>) => {
    ensureSpace(22);
    const gap = 3.5;
    const cardW = (contentW - gap * (cards.length - 1)) / cards.length;
    const cardH = 19;

    cards.forEach((c, idx) => {
      const x = margin + idx * (cardW + gap);
      doc.setFillColor(lightBg[0], lightBg[1], lightBg[2]);
      doc.setDrawColor(218, 226, 238);
      doc.setLineWidth(0.3);
      doc.roundedRect(x, y, cardW, cardH, 2.2, 2.2, 'FD');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.2);
      doc.setTextColor(mutedText[0], mutedText[1], mutedText[2]);
      doc.text(c.label.toUpperCase(), x + 3, y + 5.2);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11);
      doc.setTextColor(darkText[0], darkText[1], darkText[2]);
      doc.text(c.value, x + 3, y + 11.8, { maxWidth: cardW - 6 });

      if (c.sub) {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7);
        doc.setTextColor(mutedText[0], mutedText[1], mutedText[2]);
        doc.text(c.sub, x + 3, y + 16.5, { maxWidth: cardW - 6 });
      }
    });

    y += cardH + 6;
  };

  const runTable = (
    head: string[],
    body: Array<Array<string | number>>,
    rightCols: number[] = []
  ) => {
    const colStyles: Record<number, { halign: 'right' }> = {};
    for (const c of rightCols) colStyles[c] = { halign: 'right' };

    autoTable(doc, {
      startY: y,
      head: [head],
      body,
      margin: { left: margin, right: margin },
      styles: {
        font: 'helvetica',
        fontSize: 8.2,
        cellPadding: 2.3,
        textColor: darkText,
        lineColor: [224, 229, 236],
        lineWidth: 0.2,
      },
      headStyles: {
        fillColor: navy,
        textColor: [255, 255, 255],
        fontStyle: 'bold',
        fontSize: 8.2,
      },
      alternateRowStyles: {
        fillColor: [248, 250, 253],
      },
      columnStyles: colStyles,
    });
    y = (doc.lastAutoTable?.finalY ?? y + 20) + 7;
  };

  const catMap = new Map(categories.map((c) => [c.id, c.name]));
  const payerMap = new Map(payers.map((p) => [p.id, p.name]));
  const pmMap = new Map(paymentModes.map((m) => [m.id, m.name]));

  // =================================================================
  // TEMPLATE 1 & 2: EXPENSE KPIs, BURN-RATE, CATEGORY, WHO SPENT
  // =================================================================
  if (template === 'executive' || template === 'full_audit') {
    const totalKmDisplay =
      journeyAnalytics && journeyAnalytics.totalDistanceKm > 0
        ? `${journeyAnalytics.totalDistanceKm} km`
        : analytics.totalKm
        ? `${analytics.totalKm} km`
        : '—';

    const fuelCostKmDisplay =
      journeyAnalytics && journeyAnalytics.runningFuelCostPerKm !== null
        ? `${formatPdfINR(journeyAnalytics.runningFuelCostPerKm, true)}/km`
        : analytics.costPerKm !== null
        ? `${formatPdfINR(analytics.costPerKm, true)}/km`
        : '—';

    drawKpiRow([
      {
        label: 'Total Spent',
        value: formatPdfINR(analytics.totalSpent),
        sub: `${analytics.expenseCount} transactions`,
      },
      {
        label: 'Daily Average',
        value: formatPdfINR(analytics.dailyAverage),
        sub: `${analytics.daysCount} active day(s)`,
      },
      {
        label: 'Trip Budget',
        value: trip.budget > 0 ? formatPdfINR(trip.budget) : 'No Limit',
        sub:
          trip.budget > 0
            ? analytics.budgetRemaining >= 0
              ? `${formatPdfINR(analytics.budgetRemaining)} left`
              : `${formatPdfINR(Math.abs(analytics.budgetRemaining))} over`
            : undefined,
      },
      {
        label: 'Distance / Fuel',
        value: totalKmDisplay,
        sub: `Fuel: ${fuelCostKmDisplay}`,
      },
    ]);

    // Budget Burn-Rate
    const burn = computeBudgetBurnRate(trip, analytics.totalSpent, analytics.daysCount);
    if (burn) {
      drawSectionHeading('Budget Burn-Rate & Projection');
      runTable(
        ['Planned Days', 'Elapsed Days', 'Planned / Day', 'Actual / Day', 'Projected Total', 'Variance'],
        [
          [
            String(burn.plannedDays),
            String(burn.elapsedDays),
            formatPdfINR(burn.plannedDaily),
            formatPdfINR(burn.actualDaily),
            formatPdfINR(burn.projectedTotal),
            burn.projectedVariance >= 0
              ? `Under by ${formatPdfINR(burn.projectedVariance)}`
              : `Over by ${formatPdfINR(Math.abs(burn.projectedVariance))}`,
          ],
        ],
        [2, 3, 4, 5]
      );
    }

    // Who Spent Summary
    if (analytics.byPayer.length > 0) {
      drawSectionHeading('Who Spent Summary');
      runTable(
        ['Person', 'Transactions', 'Share %', 'Total Spent'],
        analytics.byPayer.map((p) => [
          p.name,
          String(p.count),
          `${p.pct.toFixed(1)}%`,
          formatPdfINR(p.total, true),
        ]),
        [1, 2, 3]
      );
    }

    // Category Breakdown
    if (analytics.byCategory.length > 0) {
      drawSectionHeading('Spending by Category');
      runTable(
        ['Category', 'Count', 'Share %', 'Amount'],
        analytics.byCategory.map((c) => [
          c.name,
          String(c.count),
          `${c.pct.toFixed(1)}%`,
          formatPdfINR(c.total, true),
        ]),
        [1, 2, 3]
      );
    }

    // Full Audit extra breakdowns: Place-Wise & Category x Payer Matrix
    if (template === 'full_audit') {
      const places = computePlaceBreakdown(expenses);
      if (places.length > 0) {
        drawSectionHeading('Spending by Place / Town');
        runTable(
          ['Place', 'Transactions', 'Share %', 'Amount'],
          places.map((p) => [
            p.place,
            String(p.count),
            `${p.pct.toFixed(1)}%`,
            formatPdfINR(p.total, true),
          ]),
          [1, 2, 3]
        );
      }

      const matrix = computeCategoryPayerMatrix(expenses, categories, payers);
      if (matrix.categories.length > 0 && matrix.payers.length >= 2) {
        drawSectionHeading('Category x Who Spent Matrix');
        const mHead = ['Category', ...matrix.payers.map((p) => p.name), 'Total'];
        const mBody = matrix.categories.map((cat) => [
          cat.name,
          ...matrix.payers.map((p) =>
            matrix.cells[cat.id]?.[p.id] ? formatPdfINR(matrix.cells[cat.id][p.id]) : '-'
          ),
          formatPdfINR(matrix.rowTotals[cat.id] || 0),
        ]);
        mBody.push([
          'GRAND TOTAL',
          ...matrix.payers.map((p) => formatPdfINR(matrix.colTotals[p.id] || 0)),
          formatPdfINR(matrix.grandTotal),
        ]);
        const rightIdx = Array.from({ length: matrix.payers.length + 1 }, (_, i) => i + 1);
        runTable(mHead, mBody, rightIdx);
      }
    }
  }

  // =================================================================
  // JOURNEY, MILEAGE & DRIVE SCORECARD (All 3 Templates if data exists)
  // =================================================================
  if (journeyAnalytics && journeyAnalytics.entryCount > 0) {
    if (template === 'vehicle_log') {
      drawKpiRow([
        {
          label: 'Total Distance',
          value: `${journeyAnalytics.totalDistanceKm} km`,
          sub:
            journeyAnalytics.startOdometerKm !== null && journeyAnalytics.latestOdometerKm !== null
              ? `Odo ${journeyAnalytics.startOdometerKm} -> ${journeyAnalytics.latestOdometerKm}`
              : journeyAnalytics.distanceSourceLabel,
        },
        {
          label: 'Fuel Economy',
          value:
            journeyAnalytics.currentKmpl !== null ? `${journeyAnalytics.currentKmpl} km/L` : '—',
          sub:
            journeyAnalytics.currentL100 !== null
              ? `${journeyAnalytics.currentL100} L/100km`
              : undefined,
        },
        {
          label: 'Fuel Cost / km',
          value:
            journeyAnalytics.runningFuelCostPerKm !== null
              ? formatPdfINR(journeyAnalytics.runningFuelCostPerKm, true)
              : '—',
          sub:
            journeyAnalytics.highwayTransitCostPerKm !== null
              ? `Fuel+Toll: ${formatPdfINR(journeyAnalytics.highwayTransitCostPerKm, true)}/km`
              : undefined,
        },
        {
          label: 'Avg Speed',
          value:
            journeyAnalytics.overallAvgSpeedKmh !== null
              ? `${journeyAnalytics.overallAvgSpeedKmh} km/h`
              : '—',
          sub:
            journeyAnalytics.driveEfficiencyPct !== null
              ? `Drive Eff: ${journeyAnalytics.driveEfficiencyPct}%`
              : formatDuration(journeyAnalytics.totalDrivingMin),
        },
      ]);
    } else {
      drawSectionHeading('Journey, Mileage & Drive Telemetry');
      runTable(
        ['Total km', 'Mileage (km/L)', 'Moving / Door-to-Door', 'Drive Time', 'Fuel / km', 'Fuel+Toll / km'],
        [
          [
            `${journeyAnalytics.totalDistanceKm} km`,
            journeyAnalytics.currentKmpl !== null
              ? `${journeyAnalytics.currentKmpl} (${journeyAnalytics.currentL100} L/100)`
              : '—',
            `${journeyAnalytics.overallAvgSpeedKmh ?? '—'} / ${
              journeyAnalytics.doorToDoorAvgSpeedKmh ?? '—'
            } km/h`,
            formatDuration(journeyAnalytics.totalDrivingMin),
            journeyAnalytics.runningFuelCostPerKm !== null
              ? formatPdfINR(journeyAnalytics.runningFuelCostPerKm, true)
              : '—',
            journeyAnalytics.highwayTransitCostPerKm !== null
              ? formatPdfINR(journeyAnalytics.highwayTransitCostPerKm, true)
              : '—',
          ],
        ],
        [4, 5]
      );
    }

    // Drive Highlights Scorecard
    const hl = journeyAnalytics.highlights;
    const hlRows: Array<Array<string>> = [];
    if (hl.bestMileageLeg) {
      hlRows.push([
        'Best Mileage Leg',
        hl.bestMileageLeg.label,
        `${hl.bestMileageLeg.kmpl} km/L${
          hl.bestMileageLeg.costPerKm !== null
            ? ` (${formatPdfINR(hl.bestMileageLeg.costPerKm, true)}/km)`
            : ''
        }`,
      ]);
    }
    if (hl.fastestLeg) {
      hlRows.push([
        'Fastest Leg',
        hl.fastestLeg.label,
        `${hl.fastestLeg.speedKmh} km/h (${hl.fastestLeg.distanceKm} km)`,
      ]);
    }
    if (hl.highestElevStop) {
      hlRows.push([
        'Highest Elevation',
        hl.highestElevStop.label,
        formatElevation(hl.highestElevStop.elevationM),
      ]);
    }
    if (hl.biggestClimbLeg) {
      hlRows.push([
        'Biggest Climb',
        hl.biggestClimbLeg.label,
        `+${hl.biggestClimbLeg.climbM} m${
          hl.biggestClimbLeg.gradientPct !== null ? ` (${hl.biggestClimbLeg.gradientPct}% grade)` : ''
        }`,
      ]);
    }
    if (hl.longestNonStop) {
      hlRows.push([
        'Longest Non-Stop Stretch',
        hl.longestNonStop.label,
        `${hl.longestNonStop.distanceKm} km (${formatDuration(hl.longestNonStop.durationMin)})`,
      ]);
    }
    if (journeyAnalytics.calibration) {
      const cal = journeyAnalytics.calibration;
      hlRows.push([
        'Cluster vs. Pump Calibration',
        `${cal.calibratedKm} km / ${cal.totalPumpLitres} L pumped`,
        `Pump ${cal.pumpKmpl} km/L${
          cal.errorPct !== null
            ? ` (Cluster ${cal.errorPct > 0 ? '+' : ''}${cal.errorPct}%)`
            : ''
        }`,
      ]);
    }

    if (hlRows.length > 0) {
      drawSectionHeading('Drive Highlights & Scorecard');
      runTable(['Highlight', 'Checkpoint / Leg', 'Metric'], hlRows, [2]);
    }

    // Vehicle Log: Terrain, Speed Bands & Phase tables
    if (template === 'vehicle_log') {
      if (journeyAnalytics.byTerrain.length > 0) {
        drawSectionHeading('Terrain Performance Breakdown');
        runTable(
          ['Terrain', 'Legs', 'Distance', 'Avg Speed', 'Avg km/L', 'Fuel Cost / km'],
          journeyAnalytics.byTerrain.map((t) => [
            t.label,
            String(t.legCount),
            `${t.distanceKm} km`,
            t.avgSpeedKmh !== null ? `${t.avgSpeedKmh} km/h` : '—',
            t.avgKmpl !== null ? `${t.avgKmpl} km/L` : '—',
            t.avgCostPerKm !== null ? formatPdfINR(t.avgCostPerKm, true) : '—',
          ]),
          [1, 2, 3, 4, 5]
        );
      }

      if (journeyAnalytics.bySpeedBand.length > 0) {
        drawSectionHeading('Speed Sweet-Spot Analysis');
        runTable(
          ['Speed Band', 'Legs', 'Distance', 'Avg km/L', 'Fuel Cost / km'],
          journeyAnalytics.bySpeedBand.map((b) => [
            b.label,
            String(b.legCount),
            `${b.distanceKm} km`,
            b.avgKmpl !== null ? `${b.avgKmpl} km/L` : '—',
            b.avgCostPerKm !== null ? formatPdfINR(b.avgCostPerKm, true) : '—',
          ]),
          [1, 2, 3, 4]
        );
      }

      if (journeyAnalytics.byPhase.length > 0) {
        drawSectionHeading('Trip Phase Breakdown');
        runTable(
          ['Phase', 'Legs', 'Distance', 'Drive Time', 'Avg Speed', 'Avg km/L'],
          journeyAnalytics.byPhase.map((p) => [
            p.label,
            String(p.legCount),
            `${p.distanceKm} km`,
            formatDuration(p.drivingMin),
            p.avgSpeedKmh !== null ? `${p.avgSpeedKmh} km/h` : '—',
            p.avgKmpl !== null ? `${p.avgKmpl} km/L` : '—',
          ]),
          [1, 2, 3, 4, 5]
        );
      }
    }

    // Checkpoint Table (Full Audit & Vehicle Log)
    if (template === 'full_audit' || template === 'vehicle_log') {
      drawSectionHeading('Incremental Odometer & Checkpoint Log');
      runTable(
        ['# & Stop', 'Date / Time', 'Odo / Elev', 'Leg km & Speed', 'L/100 -> km/L', 'Fuel / km'],
        journeyAnalytics.legs.map((leg) => [
          `#${leg.index + 1} ${leg.entry.label}`,
          `${leg.entry.date} ${formatDisplayTime(leg.entry.time)}`,
          `${leg.entry.odometerKm ?? '—'}${
            leg.elevationM !== null ? ` / ${leg.elevationM}m` : ''
          }`,
          leg.index === 0
            ? 'Start'
            : `+${leg.legDistanceKm} km${
                leg.legAvgSpeedKmh !== null ? ` @ ${leg.legAvgSpeedKmh}` : ''
              }${leg.gradientPct !== null ? ` (${leg.gradientPct}%)` : ''}`,
          leg.effectiveKmpl !== null ? `${leg.effectiveL100} -> ${leg.effectiveKmpl}` : '—',
          leg.runningFuelCostPerKm !== null ? formatPdfINR(leg.runningFuelCostPerKm, true) : '—',
        ]),
        [5]
      );
    }
  }

  // =================================================================
  // ITEMIZED EXPENSE LEDGER (Full Audit Template)
  // =================================================================
  if (template === 'full_audit' && expenses.length > 0) {
    drawSectionHeading(`Itemized Expense Ledger (${expenses.length} Items)`);
    const sorted = [...expenses].sort((a, b) =>
      `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`)
    );
    const ledgerRows = sorted.map((e) => [
      `${e.date} ${e.time ? formatDisplayTime(e.time) : ''}`.trim(),
      `${e.title}${e.place ? ` (${e.place})` : ''}`,
      catMap.get(e.categoryId) || 'Other',
      payerMap.get(e.payerId) || 'Other',
      pmMap.get(e.paymentModeId) || 'Other',
      formatPdfINR(e.amount, true),
    ]);
    ledgerRows.push(['', 'TOTAL', '', '', '', formatPdfINR(analytics.totalSpent, true)]);
    runTable(['Date / Time', 'Description & Place', 'Category', 'Who', 'Mode', 'Amount'], ledgerRows, [5]);
  }

  // --- Running Footer & Page Numbers on Every Page ---
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p += 1) {
    doc.setPage(p);
    doc.setDrawColor(220, 224, 232);
    doc.setLineWidth(0.3);
    doc.line(margin, pageH - 12, pageW - margin, pageH - 12);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(mutedText[0], mutedText[1], mutedText[2]);
    doc.text(`NSN Trip Ledger v${APP_VERSION}  |  Generated ${getNowDateStr()}`, margin, pageH - 7.5);
    doc.text(`Page ${p} of ${totalPages}`, pageW - margin, pageH - 7.5, { align: 'right' });
  }

  const safeName = trip.name.replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 32) || 'Trip';
  const suffix =
    template === 'executive' ? 'Summary' : template === 'full_audit' ? 'Audit' : 'VehicleLog';
  const filename = `NSN_${safeName}_${suffix}_${getNowDateStr()}.pdf`;

  const pdfBlob = doc.output('blob');

  // Native iPhone Share Sheet (works reliably inside iPhone Home Screen standalone PWAs!)
  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      const pdfFile = new File([pdfBlob], filename, { type: 'application/pdf' });
      const canShareFiles =
        typeof navigator.canShare === 'function' ? navigator.canShare({ files: [pdfFile] }) : false;
      if (canShareFiles) {
        await navigator.share({
          title: `NSN Trip Ledger · ${trip.name}`,
          files: [pdfFile],
        });
        return 'shared';
      }
    } catch (err) {
      // If user explicitly aborted share sheet, don't force an extra download
      if (err instanceof Error && err.name === 'AbortError') {
        return 'shared';
      }
    }
  }

  // Fallback for desktop browsers / browsers without Web Share Files
  doc.save(filename);
  return 'downloaded';
}
