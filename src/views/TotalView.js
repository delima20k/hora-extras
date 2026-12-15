import { button, element } from '../utils/dom.js';
import { formatCurrency, formatMonthYear } from '../utils/formatters.js';

const duration = (minutes = 0) => `${Math.floor(minutes / 60)}h${String(minutes % 60).padStart(2, '0')}`;

export class TotalView {
  constructor(container) { this.container = container; }
  renderLoading(container = this.container) { container.replaceChildren(element('section', { className: 'screen' }, [element('p', { text: 'Carregando relatório...' })])); }
  render(container = this.container, state, report = {}, handlers = {}) {
    this.container = container;
    const months = report.months || [];
    const content = [
      element('p', { className: 'eyebrow', text: 'Relatório financeiro' }),
      element('h2', { text: 'Horas e valores' }),
      element('p', { className: 'screen-note', text: report.message || 'Acompanhe todas as horas feitas, valores já recebidos e valores ainda a receber.' }),
      button('Adicionar hora extra', { className: 'primary-button', onClick: handlers.onAdd }),
      this.createOverallCards(report),
      this.createClosedPayrolls(report.closures || []),
      element('h3', { className: 'report-section-title', text: 'Relatório por mês' }),
      months.length ? element('div', { className: 'monthly-report-list' }, months.map((month) => this.createMonth(month, handlers))) : element('section', { className: 'empty-state' }, [element('h3', { text: 'Nenhuma hora extra cadastrada.' }), element('p', { text: 'Os lançamentos salvos aparecerão aqui, separados por mês.' })])
    ];
    container.replaceChildren(element('section', { className: 'screen report-screen' }, content));
  }
  createOverallCards(report) {
    return element('div', { className: 'report-overview' }, [
      this.createCard('A receber', report.pending, 'pending'),
      this.createCard('Já recebido', report.received, 'received'),
      this.createCard('Total registrado', report.total, 'total')
    ]);
  }
  createCard(title, summary = {}, variant) {
    const night = summary.nightMinutes ? ` · ${duration(summary.nightMinutes)} noturno (+${formatCurrency(summary.nightPay)})` : '';
    return element('article', { className: `report-card ${variant}` }, [element('span', { text: title }), element('strong', { text: formatCurrency(summary.totalPay) }), element('small', { text: `${duration(summary.minutes65)} em dias normais · ${duration(summary.minutes100)} em descanso/feriado${night}` })]);
  }
  createClosedPayrolls(closures) {
    if (!closures.length) return null;
    return element('section', { className: 'closed-payrolls' }, [
      element('h3', { className: 'report-section-title', text: 'Folhas fechadas' }),
      element('div', { className: 'closed-payroll-list' }, closures.map((closure) => element('article', { className: 'closed-payroll-card' }, [
        element('span', { text: `${closure.startDate.split('-').reverse().join('/')} a ${closure.endDate.split('-').reverse().join('/')}${closure.status === 'reopened' ? ' · Reaberta (valores do fechamento anterior)' : ''}` }),
        element('strong', { text: formatCurrency(closure.totalPay) }),
        element('small', { text: `Dias normais: ${duration(closure.minutes65)} (${formatCurrency(closure.value65)}) · Descanso/feriado: ${duration(closure.minutes100)} (${formatCurrency(closure.value100)})` })
      ])))
    ]);
  }
  createMonth(month, handlers) {
    const [year, value] = month.key.split('-').map(Number);
    const bodyId = `month-sheet-${month.key}`;
    const isOpen = Boolean(month.isCurrent);
    const periodText = month.period ? `${month.period.startDate.split('-').reverse().join('/')} a ${month.period.endDate.split('-').reverse().join('/')}` : '';
    const toggle = button(`${formatMonthYear(value, year)} - ${formatCurrency(month.total.totalPay)}`, { className: `month-toggle${isOpen ? ' is-open' : ''}`, 'aria-expanded': String(isOpen), 'aria-controls': bodyId });
    const body = element('div', { id: bodyId, className: 'month-sheet-panel', hidden: isOpen ? undefined : '' }, [
      periodText ? element('p', { className: 'period-note', text: `Folha: ${periodText}` }) : null,
      this.createBreakdown('A receber', month.pending, 'pending'),
      this.createBreakdown('Já recebido', month.received, 'received'),
      this.createSpreadsheet(month, handlers)
    ]);
    toggle.addEventListener('click', () => {
      const isOpen = body.hidden;
      body.hidden = !isOpen;
      toggle.setAttribute('aria-expanded', String(isOpen));
      toggle.classList.toggle('is-open', isOpen);
    });
    return element('article', { className: 'monthly-report' }, [
      toggle,
      body
    ]);
  }
  createBreakdown(label, summary, variant) {
    const children = [element('strong', { text: label }), element('span', { text: `Dias normais: ${duration(summary.minutes65)} (${formatCurrency(summary.value65)})` }), element('span', { text: `Descanso/feriado: ${duration(summary.minutes100)} (${formatCurrency(summary.value100)})` })];
    if (summary.nightMinutes) children.push(element('span', { text: `Noturno e hora reduzida: ${duration(summary.nightMinutes)} (${formatCurrency(summary.nightPay)})` }));
    children.push(element('b', { text: formatCurrency(summary.totalPay) }));
    return element('div', { className: `payment-breakdown ${variant}` }, children);
  }
  createSpreadsheet(month, handlers) {
    return element('div', { className: 'sheet-wrap' }, [
      element('table', { className: 'monthly-sheet' }, [
        element('thead', {}, [element('tr', {}, [
          element('th', { text: 'Dia' }),
          element('th', { text: 'Entrada' }),
          element('th', { text: 'Saída' }),
          element('th', { text: 'Total de horas' }),
          element('th', { text: 'Adicional' }),
          element('th', { text: 'Valor' }),
          element('th', { text: 'Ações' })
        ])]),
        element('tbody', {}, (month.rows || []).map((row) => this.createSheetRow(row, handlers))),
        element('tfoot', {}, [
          element('tr', {}, [element('td', { text: 'Horas em dias normais', colspan: '6' }), element('td', { text: duration(month.total.minutes65) })]),
          element('tr', {}, [element('td', { text: 'Horas em descanso/feriado', colspan: '6' }), element('td', { text: duration(month.total.minutes100) })]),
          element('tr', {}, [element('td', { text: 'Valor em dias normais', colspan: '6' }), element('td', { text: formatCurrency(month.total.value65) })]),
          element('tr', {}, [element('td', { text: 'Valor em descanso/feriado', colspan: '6' }), element('td', { text: formatCurrency(month.total.value100) })]),
          element('tr', {}, [element('td', { text: 'Valor total a receber', colspan: '6' }), element('td', { text: formatCurrency(month.pending.totalPay) })])
        ])
      ])
    ]);
  }
  createSheetRow(row, handlers) {
    const hasEntries = row.entries.length > 0;
    const [year, month, day] = row.date.split('-').map(Number);
    const weekday = new Intl.DateTimeFormat('pt-BR', { weekday: 'long' }).format(new Date(year, month - 1, day));
    const entry = row.entries[0];
    return element('tr', { className: hasEntries ? 'has-entry' : '' }, [
      element('td', { text: `${weekday} · ${row.date.split('-').reverse().join('/')}` }),
      element('td', { text: row.startTime || '-' }),
      element('td', { text: row.endTime || '-' }),
      element('td', { text: hasEntries ? duration(row.totalMinutes) : '-' }),
      element('td', { text: row.rateLabel || '-' }),
      element('td', { text: hasEntries ? formatCurrency(row.pay) : '-' }),
      element('td', {}, [entry?.isClosed ? element('small', { className: 'closed-entry-note', text: 'Fechada' }) : button('Excluir', { className: 'danger-button compact-button', 'aria-label': `Excluir lançamento de ${row.date.split('-').reverse().join('/')} às ${row.startTime}`, onClick: () => handlers.onDelete?.(entry) })])
    ]);
  }
  createEntryAction(entry, handlers) {
    const isReceived = entry.paymentStatus === 'received';
    if (entry.isClosed) return element('small', { className: 'closed-entry-note', text: 'Fechada' });
    return button(isReceived ? 'Pendente' : 'Recebido', { className: isReceived ? 'secondary-button compact-button' : 'primary-button compact-button', onClick: () => handlers.onPaymentChange?.(entry, isReceived ? 'pending' : 'received') });
  }
  renderMessage(message) { const note = this.container.querySelector('.screen-note'); if (note) note.textContent = message; }
}
