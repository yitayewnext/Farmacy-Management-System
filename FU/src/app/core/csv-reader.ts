export function readCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  let closed = false;

  const endField = () => {
    row.push(field.trim());
    field = '';
    closed = false;
  };
  const endRow = () => {
    endField();
    if (row.some(Boolean)) rows.push(row);
    row = [];
  };

  const input = text.replace(/^\uFEFF/, '');
  for (let index = 0; index < input.length; index++) {
    const character = input[index];
    if (quoted) {
      if (character === '"' && input[index + 1] === '"') {
        field += '"';
        index++;
      } else if (character === '"') {
        quoted = false;
        closed = true;
      } else {
        field += character;
      }
    } else if (character === ',') {
      endField();
    } else if (character === '\n' || character === '\r') {
      if (character === '\r' && input[index + 1] === '\n') index++;
      endRow();
    } else if (closed) {
      if (character !== ' ') throw new Error('Unexpected text after a quoted field.');
    } else if (character === '"') {
      if (field.trim()) throw new Error('A quoted field must start with a quote.');
      field = '';
      quoted = true;
    } else {
      field += character;
    }
  }

  if (quoted) throw new Error('A quoted field is missing its closing quote.');
  endRow();
  return rows;
}
