import {
  ALL_WEEKDAYS,
  getDayCoverageTag,
  MtePolicyConfig,
  resolveShiftForEmployeeInWeek,
  ScheduleEmployeeConfig,
  SolverOptions,
  WEEKDAY_SHORT,
  WeekAssignment,
  WeekRange,
} from './scheduleSolver5x2';
import { Absence, Holiday } from '../types';
import {
  DayUnitMap,
  EmployeeVacation,
  InternalHalfOffMap,
  isDateInVacation,
} from './companyRules';

export function printScheduleWeekHtml(params: {
  week: WeekRange;
  assignment: WeekAssignment;
  employees: ScheduleEmployeeConfig[];
  policy: MtePolicyConfig;
  solverOptions: SolverOptions;
  companyName: string;
  companyCnpj?: string;
  titlePrefix?: string;
  scheduleMode?: 'normal' | 'interna';
  internalHalfOffs?: InternalHalfOffMap;
  vacations?: EmployeeVacation[];
  dayUnits?: DayUnitMap;
  holidays?: Holiday[];
  absences?: Absence[];
  companyId?: string;
}) {
  const {
    week,
    assignment,
    employees,
    policy,
    solverOptions,
    companyName,
    companyCnpj,
    scheduleMode = 'normal',
    internalHalfOffs,
    vacations = [],
    dayUnits = {},
    holidays = [],
    absences = [],
    titlePrefix = scheduleMode === 'interna' ? 'Escala Interna 5x2' : 'Escala 5x2 Vigente',
  } = params;

  const win = window.open('', '_blank', 'width=1050,height=720');
  if (!win) {
    alert('Permita pop-ups no navegador para abrir a tela de impressão.');
    return;
  }

  const rowsHtml = employees
    .map((emp) => {
      const offDay = assignment.offDayByEmployee[emp.id];
      const s = resolveShiftForEmployeeInWeek(
        emp,
        assignment.legalMaxWeeklyHours,
        assignment.appliedShift,
        policy,
        offDay,
        solverOptions
      );
      const satOff =
        offDay === 6 ||
        emp.offMode === 'mon_fri' ||
        !s.saturdayStart ||
        !s.saturdayEnd ||
        s.saturdayStart === s.saturdayEnd;

      const afternoonLabel =
        s.breakEnd && s.breakEnd !== '-' ? `${s.breakEnd}–${s.workEnd}` : s.workEnd;
      const morningLabel =
        s.breakStart && s.breakStart !== '-' ? `${s.workStart}–${s.breakStart}` : s.workStart;

      const renderDayUnitHtml = (dow: number) => {
        const empDayMap = dayUnits[week.weekKey]?.[emp.id];
        const u = empDayMap && empDayMap[dow] !== undefined ? empDayMap[dow] : (emp.serviceUnit || '');
        if (!u) return '';
        const cls = u.toUpperCase() === 'COHAB' ? 'unit-cohab' : 'unit-maiobao';
        return `<div class="unit-tag ${cls}">${u}</div>`;
      };

      const findHoliday = (iso: string) => (iso ? holidays.find((h) => h.date === iso) : undefined);
      const findAbsence = (iso: string) =>
        iso
          ? absences.find(
              (a) => a.employee_id === emp.id && iso >= a.start_date && iso <= a.end_date
            )
          : undefined;

      const weekdayCells = ALL_WEEKDAYS.map((d) => {
        const dayIso = week.datesByDow[d] || '';
        const holiday = findHoliday(dayIso);
        if (holiday) {
          return `<td class="feriado"><div>FERIADO</div><div class="sub">${holiday.name}</div></td>`;
        }
        const isVacDay = vacations.some((v) => v.employeeId === emp.id && isDateInVacation(v, dayIso));
        if (isVacDay) {
          return `<td class="ferias">FÉRIAS</td>`;
        }
        const absence = findAbsence(dayIso);
        if (absence) {
          const shiftSuffix =
            absence.shift === 'manha' ? ' (MANHÃ)' : absence.shift === 'tarde' ? ' (TARDE)' : '';
          return `<td class="abono"><div>ABONO${shiftSuffix}</div><div class="sub">${absence.reason || 'Justificado'}</div></td>`;
        }
        const internalOv =
          scheduleMode === 'interna'
            ? internalHalfOffs?.[week.weekKey]?.[emp.id]?.[d]
            : undefined;
        if (internalOv === 'morning') {
          return `<td class="half-morning"><div>½ FOLGA MANHÃ</div><div class="sub">Trab: ${afternoonLabel}</div>${renderDayUnitHtml(d)}</td>`;
        }
        if (internalOv === 'afternoon') {
          return `<td class="half-afternoon"><div>½ FOLGA TARDE</div><div class="sub">Trab: ${morningLabel}</div>${renderDayUnitHtml(d)}</td>`;
        }
        const isOff = internalOv === 'full' ? true : internalOv === 'work' ? false : offDay === d;
        if (isOff) {
          return `<td class="folga">FOLGA</td>`;
        }
        const tag = !internalOv ? getDayCoverageTag(emp, d, assignment, employees) : null;
        if (tag) {
          return `<td class="cohab"><div>${s.workStart}–${s.workEnd}</div><div class="cohab-tag">${tag.label}</div></td>`;
        }
        return `<td><div>${s.workStart}–${s.workEnd}</div><div class="sub">Int. ${s.breakStart}–${s.breakEnd}</div>${renderDayUnitHtml(d)}</td>`;
      }).join('');

      const satDayIso = week.datesByDow[6] || '';
      const satHoliday = findHoliday(satDayIso);
      const satAbsence = findAbsence(satDayIso);
      const isSatVac = vacations.some((v) => v.employeeId === emp.id && isDateInVacation(v, satDayIso));
      const satInternal =
        scheduleMode === 'interna'
          ? internalHalfOffs?.[week.weekKey]?.[emp.id]?.[6]
          : undefined;
      const effectiveSatOff =
        satInternal === 'full'
          ? true
          : satInternal === 'work' || satInternal === 'morning' || satInternal === 'afternoon'
          ? false
          : satOff;
      const satTag = !effectiveSatOff && !satInternal ? getDayCoverageTag(emp, 6, assignment, employees) : null;
      const satCell = satHoliday
        ? `<td class="feriado"><div>FERIADO</div><div class="sub">${satHoliday.name}</div></td>`
        : isSatVac
        ? `<td class="ferias">FÉRIAS</td>`
        : satAbsence
        ? `<td class="abono"><div>ABONO</div><div class="sub">${satAbsence.reason || 'Justificado'}</div></td>`
        : satInternal === 'morning'
          ? `<td class="half-morning"><div>½ FOLGA MANHÃ</div><div class="sub">Trab: Tarde</div>${renderDayUnitHtml(6)}</td>`
          : satInternal === 'afternoon'
          ? `<td class="half-afternoon"><div>½ FOLGA TARDE</div><div class="sub">Trab: ${s.saturdayStart}–${s.saturdayEnd}</div>${renderDayUnitHtml(6)}</td>`
          : effectiveSatOff
          ? `<td class="folga">FOLGA</td>`
          : satTag
          ? `<td class="cohab"><div>${s.saturdayStart}–${s.saturdayEnd}</div><div class="cohab-tag">${satTag.label}</div></td>`
          : `<td><div>${s.saturdayStart}–${s.saturdayEnd}</div>${
              s.saturdayBreakStart && s.saturdayBreakEnd
                ? `<div class="sub">Int. ${s.saturdayBreakStart}–${s.saturdayBreakEnd}</div>`
                : ''
            }${renderDayUnitHtml(6)}</td>`;

      const unitBadge = emp.serviceUnit
        ? `<div class="unit-tag ${emp.serviceUnit.toUpperCase() === 'COHAB' ? 'unit-cohab' : 'unit-maiobao'}">${emp.serviceUnit}</div>`
        : '';

      return `
        <tr>
          <td class="name"><div>${emp.name}</div>${unitBadge}</td>
          <td class="center">${emp.group}</td>
          ${weekdayCells}
          ${satCell}
          <td class="dsr">DSR</td>
        </tr>
      `;
    })
    .join('');

  const headersHtml = ALL_WEEKDAYS.map((d) => {
    const iso = week.datesByDow[d] || '';
    return `<th>${WEEKDAY_SHORT[d]}<br/><span class="sub">${iso.slice(8, 10)}/${iso.slice(5, 7)}</span></th>`;
  }).join('');

  const satIso = week.datesByDow[6] || '';
  const sunIso = week.datesByDow[0] || '';

  const html = `<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <title>${titlePrefix} — ${week.label}</title>
  <style>
    @page { size: landscape; margin: 10mm; }
    * {
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
      color-adjust: exact !important;
      box-sizing: border-box;
    }
    html, body {
      font-family: Arial, Helvetica, sans-serif;
      color: #1e293b;
      margin: 0;
      padding: 16px;
      background: #ffffff !important;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    .header {
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
      border-bottom: 3px solid #0f766e !important;
      padding-bottom: 10px;
      margin-bottom: 14px;
    }
    h1 { font-size: 18px; margin: 0 0 4px 0; color: #0f172a; }
    .meta { font-size: 12px; color: #475569; }
    table { width: 100%; border-collapse: collapse; font-size: 12px; }
    th, td { border: 1px solid #cbd5e1 !important; padding: 8px 6px; text-align: center; }
    th { background-color: #1e3a5f !important; color: #ffffff !important; font-weight: bold; }
    tbody tr:nth-child(even) td:not(.folga):not(.half-morning):not(.half-afternoon):not(.dsr):not(.cohab):not(.ferias):not(.feriado):not(.abono) { background-color: #f8fafc !important; }
    td.name { text-align: left; font-weight: bold; color: #0f172a; }
    tbody tr td.folga { background-color: #d1fae5 !important; color: #065f46 !important; font-weight: bold; }
    tbody tr td.ferias { background-color: #ffedd5 !important; color: #9a3412 !important; font-weight: bold; }
    tbody tr td.feriado { background-color: #fef08a !important; color: #854d0e !important; font-weight: bold; }
    tbody tr td.abono { background-color: #cffafe !important; color: #155e75 !important; font-weight: bold; }
    tbody tr td.half-morning { background-color: #e0f2fe !important; color: #075985 !important; font-weight: bold; }
    tbody tr td.half-afternoon { background-color: #f3e8ff !important; color: #6b21a8 !important; font-weight: bold; }
    tbody tr td.dsr { background-color: #fef3c7 !important; color: #92400e !important; font-weight: bold; }
    tbody tr td.cohab { background-color: #fee2e2 !important; color: #b91c1c !important; font-weight: bold; }
    .cohab-tag { font-size: 10px; font-weight: 900; color: #991b1b !important; letter-spacing: 0.5px; margin-top: 2px; }
    .unit-tag { display: inline-block; margin-top: 3px; font-size: 9px; font-weight: 800; padding: 1px 6px; border-radius: 4px; letter-spacing: 0.4px; }
    .unit-cohab { background-color: #dbeafe !important; color: #1e40af !important; border: 1px solid #93c5fd !important; }
    .unit-maiobao { background-color: #ccfbf1 !important; color: #115e59 !important; border: 1px solid #5eead4 !important; }
    .sub { font-size: 10px; opacity: 0.85; }
    .footer { margin-top: 12px; font-size: 11px; color: #64748b; display: flex; justify-content: space-between; }
    @media print {
      .no-print { display: none !important; }
      html, body { padding: 0; margin: 0; }
      th { background-color: #1e3a5f !important; color: #ffffff !important; }
      tbody tr td.folga { background-color: #d1fae5 !important; color: #065f46 !important; }
      tbody tr td.ferias { background-color: #ffedd5 !important; color: #9a3412 !important; }
      tbody tr td.feriado { background-color: #fef08a !important; color: #854d0e !important; }
      tbody tr td.abono { background-color: #cffafe !important; color: #155e75 !important; }
      tbody tr td.half-morning { background-color: #e0f2fe !important; color: #075985 !important; }
      tbody tr td.half-afternoon { background-color: #f3e8ff !important; color: #6b21a8 !important; }
      tbody tr td.dsr { background-color: #fef3c7 !important; color: #92400e !important; }
      tbody tr td.cohab { background-color: #fee2e2 !important; color: #b91c1c !important; }
      .unit-cohab { background-color: #dbeafe !important; color: #1e40af !important; border: 1px solid #93c5fd !important; }
      .unit-maiobao { background-color: #ccfbf1 !important; color: #115e59 !important; border: 1px solid #5eead4 !important; }
    }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <h1>${titlePrefix} — ${week.label}</h1>
      <div class="meta">
        <strong>Empresa:</strong> ${companyName}${companyCnpj ? ` • CNPJ: ${companyCnpj}` : ''} •
        <strong>Limite Semanal:</strong> ${assignment.legalMaxWeeklyHours}h/sem
      </div>
    </div>
    <button class="no-print" onclick="window.print()" style="padding:8px 14px;background:#0f766e;color:#fff;border:none;border-radius:6px;font-weight:bold;cursor:pointer;">
      Imprimir Agora
    </button>
  </div>
  <table>
    <thead>
      <tr>
        <th style="text-align:left;">Colaborador</th>
        <th>Grupo</th>
        ${headersHtml}
        <th>Sáb<br/><span class="sub">${satIso.slice(8, 10)}/${satIso.slice(5, 7)}</span></th>
        <th>Dom<br/><span class="sub">${sunIso.slice(8, 10)}/${sunIso.slice(5, 7)}</span></th>
      </tr>
    </thead>
    <tbody>
      ${rowsHtml}
    </tbody>
  </table>
  <div class="footer">
    <span>Emitido em ${new Date().toLocaleString('pt-BR')}</span>
    <span>Sistema Ponto Eletrônico Digital — Escala 5x2</span>
  </div>
  <script>window.onload = function() { setTimeout(function() { window.print(); }, 250); };</script>
</body>
</html>`;

  win.document.open();
  win.document.write(html);
  win.document.close();
}
