import { labelTable } from './responsive-tables';

function buildTable(html: string): HTMLTableElement {
  const host = document.createElement('div');
  host.innerHTML = html;
  return host.querySelector('table') as HTMLTableElement;
}

describe('labelTable', () => {
  it('mirrors header text onto body cells', () => {
    const table = buildTable(`
      <table class="inv-table">
        <thead>
          <tr><th>Medicine</th><th>Status</th><th aria-label="Actions"></th></tr>
        </thead>
        <tbody>
          <tr><td>Panadol</td><td>In stock</td><td><button>View</button></td></tr>
        </tbody>
      </table>
    `);

    expect(labelTable(table)).toBe(true);
    const cells = Array.from(table.querySelectorAll('tbody td'));
    expect(cells.map((cell) => cell.getAttribute('data-label'))).toEqual([
      'Medicine',
      'Status',
      'Actions'
    ]);
  });

  it('leaves colspan cells unlabelled', () => {
    const table = buildTable(`
      <table class="inv-table">
        <thead><tr><th>Name</th><th>Qty</th></tr></thead>
        <tbody><tr><td colspan="2">No records</td></tr></tbody>
      </table>
    `);

    labelTable(table);
    expect(table.querySelector('td')?.hasAttribute('data-label')).toBe(false);
  });

  it('skips matrices with row headers inside the body', () => {
    const table = buildTable(`
      <table class="inv-table">
        <thead><tr><th>Role</th><th>Scope</th></tr></thead>
        <tbody><tr><th scope="row">Pharmacist</th><td>Full</td></tr></tbody>
      </table>
    `);

    expect(labelTable(table)).toBe(false);
  });

  it('skips tables without headers', () => {
    const table = buildTable(`
      <table class="inv-table"><tbody><tr><td>Loose cell</td></tr></tbody></table>
    `);

    expect(labelTable(table)).toBe(false);
  });
});
