import { Injectable, inject } from '@angular/core';
import { PharmacyProfile, SettingsStore } from './settings';

export type DocumentAlign = 'left' | 'right';

export interface DocumentField {
  label: string;
  value: string;
}

export interface DocumentTable {
  columns: string[];
  rows: string[][];
  align?: DocumentAlign[];
  total?: string[];
  note?: string;
}

export interface DocumentSection {
  heading: string;
  fields?: DocumentField[];
  table?: DocumentTable;
  note?: string;
}

export interface DocumentModel {
  kind: string;
  title: string;
  subtitle?: string;
  fields?: DocumentField[];
  sections: DocumentSection[];
  signatures?: string[];
  footer?: string;
}

const ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;'
};

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ESCAPES[character] ?? character);
}

function renderFields(fields: DocumentField[]): string {
  if (fields.length === 0) return '';
  const items = fields
    .map(
      (field) =>
        `<div class="field"><dt>${escapeHtml(field.label)}</dt><dd>${escapeHtml(
          field.value
        )}</dd></div>`
    )
    .join('');
  return `<dl class="fields">${items}</dl>`;
}

function renderTable(table: DocumentTable): string {
  const align = table.align ?? [];
  const head = table.columns
    .map(
      (column, index) =>
        `<th class="${align[index] === 'right' ? 'num' : ''}">${escapeHtml(column)}</th>`
    )
    .join('');
  const body = table.rows
    .map(
      (row) =>
        `<tr>${row
          .map(
            (cell, index) =>
              `<td class="${align[index] === 'right' ? 'num' : ''}">${escapeHtml(cell)}</td>`
          )
          .join('')}</tr>`
    )
    .join('');
  const total = table.total
    ? `<tr class="total">${table.total
        .map(
          (cell, index) =>
            `<td class="${align[index] === 'right' ? 'num' : ''}">${escapeHtml(cell)}</td>`
        )
        .join('')}</tr>`
    : '';
  const note = table.note ? `<p class="note">${escapeHtml(table.note)}</p>` : '';
  return `<table><thead><tr>${head}</tr></thead><tbody>${body}${total}</tbody></table>${note}`;
}

function renderSection(section: DocumentSection): string {
  const fields = section.fields ? renderFields(section.fields) : '';
  const table = section.table ? renderTable(section.table) : '';
  const note = section.note ? `<p class="note">${escapeHtml(section.note)}</p>` : '';
  return `<section><h2>${escapeHtml(section.heading)}</h2>${fields}${table}${note}</section>`;
}

export function renderDocument(
  model: DocumentModel,
  pharmacy: PharmacyProfile,
  now = new Date()
): string {
  const fields = model.fields ? renderFields(model.fields) : '';
  const sections = model.sections.map(renderSection).join('');
  const signatures = model.signatures?.length
    ? `<div class="signatures">${model.signatures
        .map((label) => `<div class="signature">${escapeHtml(label)}</div>`)
        .join('')}</div>`
    : '';
  const footer = model.footer ? `<span>${escapeHtml(model.footer)}</span>` : '<span></span>';
  const generated = new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  }).format(now);

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${escapeHtml(model.kind)} ${escapeHtml(model.title)}</title>
<style>
  * { box-sizing: border-box; }
  @page { size: A4; margin: 16mm 14mm; }
  body { margin: 0; color: #1f2937; font: 12px/1.5 "Segoe UI", Arial, sans-serif; }
  .doc-head { display: flex; justify-content: space-between; gap: 24px; border-bottom: 2px solid #0f766e; padding-bottom: 12px; }
  .org strong { display: block; font-size: 16px; color: #0f172a; }
  .org span { display: block; color: #4b5563; font-size: 10.5px; }
  .doc-kind { text-align: right; min-width: 34%; }
  .doc-kind span { display: inline-block; text-transform: uppercase; letter-spacing: .08em; font-size: 9.5px; color: #0f766e; border: 1px solid #99f6e4; background: #f0fdfa; padding: 2px 8px; border-radius: 999px; }
  .doc-kind strong { display: block; font-size: 18px; margin-top: 6px; color: #0f172a; }
  .doc-kind small { color: #6b7280; }
  .fields { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 4px 24px; margin: 16px 0 0; }
  .field { display: flex; justify-content: space-between; gap: 12px; border-bottom: 1px dotted #e5e7eb; padding: 3px 0; }
  .field dt { color: #6b7280; }
  .field dd { margin: 0; font-weight: 600; text-align: right; }
  section { margin-top: 16px; }
  h2 { font-size: 11px; text-transform: uppercase; letter-spacing: .06em; color: #0f766e; margin: 0 0 6px; }
  table { width: 100%; border-collapse: collapse; }
  th { text-align: left; color: #6b7280; font-size: 9.5px; text-transform: uppercase; letter-spacing: .05em; border-bottom: 1px solid #d1d5db; padding: 4px 6px; }
  td { border-bottom: 1px solid #e5e7eb; padding: 5px 6px; vertical-align: top; }
  .num { text-align: right; font-variant-numeric: tabular-nums; }
  tr.total td { font-weight: 700; border-top: 1px solid #0f766e; }
  .note { color: #4b5563; margin: 6px 0 0; }
  .signatures { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 32px; margin-top: 36px; }
  .signature { border-top: 1px solid #9ca3af; padding-top: 4px; color: #6b7280; font-size: 9.5px; text-transform: uppercase; letter-spacing: .05em; }
  footer { margin-top: 24px; border-top: 1px solid #e5e7eb; padding-top: 8px; color: #6b7280; font-size: 9.5px; display: flex; justify-content: space-between; gap: 16px; }
  @media print {
    body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    thead { display: table-header-group; }
    tr, .signature { break-inside: avoid; }
  }
</style>
</head>
<body>
  <header class="doc-head">
    <div class="org">
      <strong>${escapeHtml(pharmacy.legalName)}</strong>
      <span>${escapeHtml(pharmacy.tradingName)} · ${escapeHtml(pharmacy.address)}</span>
      <span>${escapeHtml(pharmacy.phone)} · ${escapeHtml(pharmacy.email)}</span>
      <span>TIN ${escapeHtml(pharmacy.tin)} · Licence ${escapeHtml(pharmacy.licenseNumber)}</span>
    </div>
    <div class="doc-kind">
      <span>${escapeHtml(model.kind)}</span>
      <strong>${escapeHtml(model.title)}</strong>
      ${model.subtitle ? `<small>${escapeHtml(model.subtitle)}</small>` : ''}
    </div>
  </header>
  ${fields}
  ${sections}
  ${signatures}
  <footer>
    ${footer}
    <span>Generated ${escapeHtml(generated)}</span>
  </footer>
</body>
</html>`;
}

@Injectable({ providedIn: 'root' })
export class DocumentService {
  private readonly settings = inject(SettingsStore);

  get receiptFooter(): string {
    return this.settings.finance().receiptFooter;
  }

  print(model: DocumentModel): void {
    if (typeof document === 'undefined') return;

    const html = renderDocument(model, this.settings.pharmacy());
    const frame = document.createElement('iframe');
    frame.setAttribute('aria-hidden', 'true');
    frame.setAttribute('title', `${model.kind} ${model.title}`);
    frame.style.cssText =
      'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden;';
    frame.addEventListener(
      'load',
      () => {
        const view = frame.contentWindow;
        if (!view) {
          frame.remove();
          return;
        }
        try {
          view.focus();
          view.print();
        } finally {
          window.setTimeout(() => frame.remove(), 1000);
        }
      },
      { once: true }
    );
    frame.srcdoc = html;
    document.body.appendChild(frame);
  }
}
