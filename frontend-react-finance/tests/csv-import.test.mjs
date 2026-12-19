import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildImportedSubmissions, MAX_IMPORT_ROWS } from '../src/utils/csvImport.ts';

const header = 'Date,Income,Checking,Emergency,Health,Retirement,Credit cards,Mortgage,Car payments,Utilities';
const row = '2026-12-01,5000,1000,2000,300,4000,100,1200,250,80';

test('imports an exported snapshot and attaches the authenticated user', () => {
  const [snapshot] = buildImportedSubmissions(header + '\n' + row, 'user-1');
  assert.deepEqual(snapshot, {
    user_id: 'user-1', created_at: '2026-12-01T00:00:00.000Z',
    income: 5000, checking: 1000, emergency: 2000, health: 300,
    retirement: 4000, creditCards: 100, mortgage: 1200, carPayments: 250, utilities: 80,
  });
});

test('supports reordered headers, quoted amounts, CRLF and extra columns', () => {
  const csv = 'Notes,Utilities,Car payments,Mortgage,Credit cards,Retirement,Health,Emergency,Checking,Income,Date\r\n'
    + '"note, with ""quotes""",80,250,1200,100,4000,300,2000,1000,"$5,000",2026-12-01';
  const [snapshot] = buildImportedSubmissions(csv, 'user-1');
  assert.equal(snapshot.income, 5000);
  assert.equal(snapshot.utilities, 80);
  assert.equal(snapshot.created_at, '2026-12-01T00:00:00.000Z');
});

test('rejects duplicate recognized headers after normalization', () => {
  assert.throws(() => buildImportedSubmissions(header + ', INCOME \n' + row + ',10', 'u'), /duplicate required headers/);
});

test('rejects rows with missing or extra columns before returning any records', () => {
  for (const invalid of [row.split(',').slice(0, -1).join(','), row + ',99']) {
    assert.throws(() => buildImportedSubmissions(header + '\n' + row + '\n\n' + invalid, 'u'),
      /Row 4: Expected 10 columns, received (9|11)/);
  }
});

test('rejects malformed quoting with the physical line number', () => {
  for (const invalid of ['2026-12-01,"5000', '2026-12-01,50"00', '2026-12-01,"5000"x']) {
    assert.throws(() => buildImportedSubmissions(header + '\n\n' + invalid, 'u'),
      /Row 3: (Unclosed CSV quote|Invalid CSV quoting)/);
  }
});

test('ignores unknown headers including inherited object properties', () => {
  const [snapshot] = buildImportedSubmissions(header + ',constructor\n' + row + ',ignored', 'u');
  assert.equal(snapshot.income, 5000);
  assert.equal(Object.hasOwn(snapshot, 'constructor'), false);
});

test('retains numeric, date, required header and row limit validation', () => {
  assert.throws(() => buildImportedSubmissions('', 'u'), /empty/);
  assert.throws(() => buildImportedSubmissions('Date,Income\n2026-12-01,2', 'u'), /missing required headers/);
  assert.throws(() => buildImportedSubmissions(header + '\n' + row.replace('5000', 'abc'), 'u'), /income must be a valid number/);
  assert.throws(() => buildImportedSubmissions(header + '\n' + row.replace('5000', '1000000000001'), 'u'), /outside the supported range/);
  assert.throws(() => buildImportedSubmissions(header + '\n' + row.replace('2026-12-01', 'invalid'), 'u'), /Date must be a valid date/);
  assert.throws(() => buildImportedSubmissions(header + '\n' + Array(MAX_IMPORT_ROWS + 1).fill(row).join('\n'), 'u'), /at most/);
});

test('keeps explicit empty numeric cells as zero', () => {
  const [snapshot] = buildImportedSubmissions(header + '\n' + row.replace(',80', ','), 'u');
  assert.equal(snapshot.utilities, 0);
});
