import { csvCell, toCsv } from './csv';

describe('csv export', () => {
  it('quotes cells and doubles embedded quotes', () => {
    expect(csvCell('Amoxicillin, 500 mg')).toBe('"Amoxicillin, 500 mg"');
    expect(csvCell('Panadol "extra"')).toBe('"Panadol ""extra"""');
  });

  it('renders empty cells for null and undefined', () => {
    expect(csvCell(null)).toBe('""');
    expect(csvCell(undefined)).toBe('""');
  });

  it('neutralises formula injection in text values', () => {
    expect(csvCell('=HYPERLINK("http://evil")')).toBe(`"'=HYPERLINK(""http://evil"")"`);
    expect(csvCell('+251 911')).toBe(`"'+251 911"`);
    expect(csvCell('-40')).toBe(`"'-40"`);
    expect(csvCell('@SUM(A1)')).toBe(`"'@SUM(A1)"`);
  });

  it('leaves numeric values unchanged', () => {
    expect(csvCell(-40)).toBe('"-40"');
    expect(csvCell(12.5)).toBe('"12.5"');
  });

  it('joins a header and rows with CRLF', () => {
    expect(toCsv(['Name', 'Qty'], [['Panadol', 2], ['Brufen', 0]])).toBe(
      '"Name","Qty"\r\n"Panadol","2"\r\n"Brufen","0"'
    );
  });
});
