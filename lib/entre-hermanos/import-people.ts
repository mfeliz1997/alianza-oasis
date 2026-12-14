// Convierte las filas de un Excel o CSV en fichas de hermanos. No depende del navegador.

export type ImportRow = {
  name: string; phone: string; email: string; address: string; birthday: string; profession: string;
  ministries: string[]; languages: string[]; family: string; status: 'member' | 'visitor' | 'inactive'; notes: string;
  parking_spot: string; car_type: string; car_make: string; car_model: string; car_plate: string;
};
export type Problem = { text: string; values?: Record<string, string | number> };
export type ImportResult = { rows: ImportRow[]; problems: Problem[] };
export const MAX_IMPORT = 1000;

const template = {
  es: [['Nombre', 'Teléfono', 'Correo', 'Dirección', 'Cumpleaños', 'Profesión', 'Ministerios', 'Familia', 'Estado', 'Notas', 'Parqueo', 'Tipo de auto', 'Marca', 'Modelo', 'Placa', 'Idiomas'], ['Juan Pérez', '914-555-0123', 'juan@ejemplo.com', 'Bronx, NY', '03/25/1985', 'Electricista', 'Ujier; Alabanza', 'Familia Pérez', 'Activo', '', '12', 'SUV', 'Toyota', 'RAV4', 'ABC1234', 'Español; Inglés']],
  en: [['Name', 'Phone', 'Email', 'Address', 'Birthday', 'Profession', 'Ministries', 'Family', 'Status', 'Notes', 'Parking', 'Car type', 'Make', 'Model', 'Plate', 'Languages'], ['John Smith', '914-555-0123', 'john@example.com', 'Bronx, NY', '03/25/1985', 'Electrician', 'Usher; Worship', 'Smith family', 'Active', '', '12', 'SUV', 'Toyota', 'RAV4', 'ABC1234', 'Spanish; English']],
};
export const templateCsv = (locale: 'es' | 'en' = 'es') => '﻿' + template[locale].map(r => r.map(v => `"${v}"`).join(',')).join('\r\n');

const plain = (v: unknown) => String(v ?? '').trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

// Títulos aceptados (español, inglés y los que exportan otros sistemas).
type Key = keyof ImportRow | 'first' | 'last';
const aliases: Record<Key, string[]> = {
  name: ['nombre', 'nombre completo', 'name', 'full name'],
  first: ['first name', 'primer nombre', 'nombres'],
  last: ['apellido', 'apellidos', 'last name'],
  phone: ['telefono', 'celular', 'phone', 'mobile', 'whatsapp', 'numero'],
  email: ['correo', 'email', 'e-mail', 'correo electronico'],
  address: ['direccion', 'address', 'street address'],
  birthday: ['cumpleanos', 'fecha de nacimiento', 'birthdate', 'birthday', 'date of birth'],
  profession: ['profesion', 'oficio', 'ocupacion', 'occupation', 'profession'],
  ministries: ['ministerios', 'ministerio', 'que hace en la iglesia', 'ministries', 'tags'],
  family: ['familia', 'family'],
  status: ['estado', 'status'],
  notes: ['notas', 'notes'],
  languages: ['idiomas', 'idioma', 'idioma que habla', 'languages', 'language'],
  parking_spot: ['parqueo', 'numero de parqueo', 'parking', 'parking spot'],
  car_type: ['tipo de auto', 'tipo de carro', 'car type', 'vehicle type'],
  car_make: ['marca', 'make'],
  car_model: ['modelo', 'model'],
  car_plate: ['placa', 'numero de placa', 'plate', 'license plate'],
};

const pad = (n: number) => String(n).padStart(2, '0');
/** Devuelve YYYY-MM-DD, '' si está vacío o null si no se entiende. Las fechas ambiguas son mes/día/año. */
export function parseDate(value: unknown): string | null {
  if (value instanceof Date) return isNaN(value.getTime()) ? null : value.toISOString().slice(0, 10);
  const text = String(value ?? '').trim();
  if (!text) return '';
  let y: number, m: number, d: number;
  const iso = text.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  const slash = text.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
  if (iso) [y, m, d] = [Number(iso[1]), Number(iso[2]), Number(iso[3])];
  else if (slash) { [m, d, y] = [Number(slash[1]), Number(slash[2]), Number(slash[3])]; if (m > 12) [m, d] = [d, m]; }
  else return null;
  const date = new Date(Date.UTC(y, m - 1, d));
  return y >= 1900 && date.getUTCMonth() === m - 1 && date.getUTCDate() === d ? `${y}-${pad(m)}-${pad(d)}` : null;
}

export function parsePhone(value: unknown): string | null {
  const text = String(value ?? '').trim();
  if (!text) return '';
  const digits = text.replace(/\D/g, '');
  const full = !text.startsWith('+') && digits.length === 10 ? `1${digits}` : digits;
  // Sin "+" es un número de EE. UU. y debe estar completo.
  return /^[1-9]\d{7,14}$/.test(full) && (text.startsWith('+') || /^1\d{10}$/.test(full)) ? `+${full}` : null;
}

export function parseCsv(text: string): string[][] {
  const clean = text.replace(/^﻿/, '');
  const head = clean.split(/\r?\n/, 1)[0];
  // Excel en español suele guardar con punto y coma.
  const sep = [';', '\t', ','].reduce((best, s) => head.split(s).length > head.split(best).length ? s : best, ',');
  const rows: string[][] = []; let row: string[] = [], cell = '', quoted = false;
  for (let i = 0; i < clean.length; i++) {
    const c = clean[i];
    if (quoted) { if (c === '"') { if (clean[i + 1] === '"') { cell += '"'; i++; } else quoted = false; } else cell += c; }
    else if (c === '"' && !cell) quoted = true;
    else if (c === sep) { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && clean[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

// "english", "ingles" y "Inglés" quedan iguales; otros idiomas se guardan como se escribieron.
const language = (v: string) => (/^(espanol|spanish)$/.test(plain(v)) ? 'Español' : /^(ingles|english)$/.test(plain(v)) ? 'Inglés' : v.trim().slice(0, 30));

export function toPeople(table: unknown[][]): ImportResult {
  const header = (table[0] || []).map(plain);
  const at = Object.fromEntries((Object.keys(aliases) as Key[]).map(k => [k, header.findIndex(h => aliases[k].includes(h))])) as Record<Key, number>;
  if (at.name < 0 && at.first < 0) return { rows: [], problems: [{ text: 'No encontré una columna "Nombre". La primera fila debe tener los títulos; usa la plantilla.' }] };
  if (at.phone < 0) return { rows: [], problems: [{ text: 'No encontré una columna "Teléfono". El nombre y el teléfono son obligatorios.' }] };
  const body = table.slice(1).map((cells, i) => ({ cells, line: i + 2 })).filter(r => r.cells.some(v => String(v ?? '').trim()));
  if (body.length > MAX_IMPORT) return { rows: [], problems: [{ text: 'El archivo tiene {n} filas. El máximo es {max}; divídelo en partes.', values: { n: body.length, max: MAX_IMPORT } }] };
  const rows: ImportRow[] = [], problems: Problem[] = [];
  for (const { cells, line } of body) {
    const raw = (k: Key) => (at[k] >= 0 ? cells[at[k]] : '');
    const text = (k: Key, max: number) => String(raw(k) ?? '').trim().slice(0, max);
    const name = [at.name >= 0 ? text('name', 80) : text('first', 80), text('last', 80)].filter(Boolean).join(' ').slice(0, 80);
    if (name.length < 2) { problems.push({ text: 'Fila {line}: falta el nombre; no se importa.', values: { line } }); continue; }
    const phone = parsePhone(raw('phone'));
    if (!phone) { problems.push({ text: 'Fila {line} ({name}): falta un teléfono válido; no se importa.', values: { line, name } }); continue; }
    const birthday = parseDate(raw('birthday'));
    if (birthday === null) problems.push({ text: 'Fila {line} ({name}): fecha no válida; se importa sin ella.', values: { line, name } });
    let email = text('email', 254).toLowerCase();
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { problems.push({ text: 'Fila {line} ({name}): correo no válido; se importa sin él.', values: { line, name } }); email = ''; }
    const state = plain(raw('status'));
    rows.push({
      name, phone, email, birthday: birthday || '',
      address: text('address', 200), profession: text('profession', 80), family: text('family', 60), notes: text('notes', 1000),
      parking_spot: text('parking_spot', 10).toUpperCase(), car_type: text('car_type', 30), car_make: text('car_make', 40), car_model: text('car_model', 40), car_plate: text('car_plate', 15).toUpperCase(),
      ministries: [...new Set(String(raw('ministries') ?? '').split(/[,;/]/).map(m => m.trim().slice(0, 40)).filter(Boolean))].slice(0, 12),
      languages: [...new Set(String(raw('languages') ?? '').split(/[,;/]/).map(language).filter(Boolean))].slice(0, 6),
      status: /^(visit|guest)/.test(state) ? 'visitor' : /^inac/.test(state) ? 'inactive' : 'member',
    });
  }
  return { rows, problems };
}
