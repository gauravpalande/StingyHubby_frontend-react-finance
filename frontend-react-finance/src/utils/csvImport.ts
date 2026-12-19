type ImportNumericField =
  | 'income'
  | 'checking'
  | 'emergency'
  | 'health'
  | 'retirement'
  | 'creditCards'
  | 'mortgage'
  | 'carPayments'
  | 'utilities';

type ImportedSubmission = Record<ImportNumericField, number> & {
  user_id: string;
  created_at: string;
};

const IMPORT_HEADER_TO_FIELD: Record<string, ImportNumericField | 'created_at'> = {
  date: 'created_at',
  income: 'income',
  checking: 'checking',
  emergency: 'emergency',
  health: 'health',
  retirement: 'retirement',
  'credit cards': 'creditCards',
  mortgage: 'mortgage',
  'car payments': 'carPayments',
  utilities: 'utilities',
};

const REQUIRED_IMPORT_HEADERS = Object.keys(IMPORT_HEADER_TO_FIELD);
export const MAX_IMPORT_FILE_BYTES = 1_000_000;
export const MAX_IMPORT_ROWS = 250;
const MAX_FINANCIAL_AMOUNT = 1_000_000_000_000;

function parseCsvLine(line: string, rowNumber: number) {
  const values: string[] = [];
  let current = '';
  let inQuotes = false;
  let quoteClosed = false;

  for (let index = 0; index < line.length; index += 1) {
    const char = line[index];

    if (inQuotes) {
      if (char === '"' && line[index + 1] === '"') {
        current += '"';
        index += 1;
      } else if (char === '"') {
        inQuotes = false;
        quoteClosed = true;
      } else {
        current += char;
      }
    } else if (char === ',') {
      values.push(current.trim());
      current = '';
      quoteClosed = false;
    } else if (quoteClosed) {
      if (!/\s/.test(char)) throw new Error(`Row ${rowNumber}: Invalid CSV quoting.`);
    } else if (char === '"') {
      if (current.trim()) throw new Error(`Row ${rowNumber}: Invalid CSV quoting.`);
      current = '';
      inQuotes = true;
    } else {
      current += char;
    }
  }

  if (inQuotes) throw new Error(`Row ${rowNumber}: Unclosed CSV quote.`);
  values.push(current.trim());
  return values;
}

function normalizeCsvHeader(value: string) {
  return value.trim().toLowerCase().replace(/\s+/g, ' ');
}

function parseImportAmount(value: string, rowNumber: number, field: string) {
  const normalized = value.replace(/[$,]/g, '').trim();
  const amount = Number(normalized || 0);

  if (!Number.isFinite(amount)) {
    throw new Error(`Row ${rowNumber}: ${field} must be a valid number.`);
  }

  if (Math.abs(amount) > MAX_FINANCIAL_AMOUNT) {
    throw new Error(`Row ${rowNumber}: ${field} is outside the supported range.`);
  }

  return amount;
}

function parseImportDate(value: string, rowNumber: number) {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    throw new Error(`Row ${rowNumber}: Date must be a valid date.`);
  }

  return date.toISOString();
}

export function buildImportedSubmissions(csv: string, userId: string) {
  const lines = csv.split(/\r?\n/)
    .map((line, index) => ({ line, rowNumber: index + 1 }))
    .filter(({ line }) => line.trim());
  const headerLine = lines[0];

  if (!headerLine) {
    throw new Error('CSV file is empty.');
  }

  if (lines.length - 1 > MAX_IMPORT_ROWS) {
    throw new Error(`CSV files can contain at most ${MAX_IMPORT_ROWS} data rows.`);
  }

  const fieldsByIndex = parseCsvLine(headerLine.line, headerLine.rowNumber).map(
    (header) => {
      const normalized = normalizeCsvHeader(header);
      return Object.prototype.hasOwnProperty.call(IMPORT_HEADER_TO_FIELD, normalized)
        ? IMPORT_HEADER_TO_FIELD[normalized]
        : undefined;
    }
  );

  const recognizedFields = fieldsByIndex.filter((field) => field !== undefined);
  if (new Set(recognizedFields).size !== recognizedFields.length) {
    throw new Error('CSV contains duplicate required headers.');
  }

  const missingHeaders = REQUIRED_IMPORT_HEADERS.filter(
    (header) => !fieldsByIndex.includes(IMPORT_HEADER_TO_FIELD[header])
  );

  if (missingHeaders.length) {
    throw new Error(`CSV is missing required headers: ${missingHeaders.join(', ')}.`);
  }

  return lines.slice(1).map(({ line, rowNumber }) => {
    const values = parseCsvLine(line, rowNumber);
    if (values.length !== fieldsByIndex.length) {
      throw new Error(`Row ${rowNumber}: Expected ${fieldsByIndex.length} columns, received ${values.length}.`);
    }
    const submission: ImportedSubmission = {
      user_id: userId,
      created_at: '',
      income: 0,
      checking: 0,
      emergency: 0,
      health: 0,
      retirement: 0,
      creditCards: 0,
      mortgage: 0,
      carPayments: 0,
      utilities: 0,
    };

    fieldsByIndex.forEach((field, columnIndex) => {
      if (!field) return;

      const rawValue = values[columnIndex] ?? '';
      if (field === 'created_at') {
        submission.created_at = parseImportDate(rawValue, rowNumber);
      } else {
        submission[field] = parseImportAmount(rawValue, rowNumber, field);
      }
    });

    if (!submission.created_at) {
      throw new Error(`Row ${rowNumber}: Date is required.`);
    }

    return submission;
  });
}
