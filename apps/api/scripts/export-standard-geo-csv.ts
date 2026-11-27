/**
 * Gera CSV a partir do JSON do dry-run (ETAPA D).
 * Uso: npx ts-node --transpile-only scripts/export-standard-geo-csv.ts [caminho.json]
 */
import { readFileSync, writeFileSync } from 'fs';
import { resolve } from 'path';

type Row = {
  venueId: string;
  name: string;
  city: string;
  state: string;
  address: string;
  status: string;
  precision?: string;
  proposedLat?: number | null;
  proposedLng?: number | null;
  detail?: string | null;
};

function esc(value: string): string {
  if (value.includes(',') || value.includes('"') || value.includes('\n')) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

function mapUrl(lat: number, lng: number): string {
  return `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}#map=18/${lat}/${lng}`;
}

function main() {
  const input =
    process.argv[2] ??
    resolve(process.cwd(), 'standard-geo-dry-run-2026-11-27.json');
  const raw = readFileSync(input, 'utf8');
  const data = JSON.parse(raw) as { report: Row[] };
  const header = [
    'venue_id',
    'nome',
    'cidade',
    'uf',
    'endereco',
    'status_geocode',
    'precisao',
    'lat_proposta',
    'lng_proposta',
    'link_mapa_conferencia',
    'detalhe',
    'confirmar_manual',
  ].join(',');

  const lines = [header];
  for (const row of data.report) {
    const lat = row.proposedLat ?? '';
    const lng = row.proposedLng ?? '';
    const link =
      typeof row.proposedLat === 'number' && typeof row.proposedLng === 'number'
        ? mapUrl(row.proposedLat, row.proposedLng)
        : '';
    const bucket =
      row.status === 'approved'
        ? row.precision === 'house'
          ? 'house'
          : 'street'
        : row.status;
    lines.push(
      [
        esc(row.venueId),
        esc(row.name),
        esc(row.city),
        esc(row.state),
        esc(row.address ?? ''),
        esc(bucket),
        esc(row.precision ?? ''),
        String(lat),
        String(lng),
        esc(link),
        esc(row.detail ?? ''),
        row.status === 'approved' ? 'sim' : 'obrigatorio',
      ].join(','),
    );
  }

  const out = resolve(process.cwd(), 'standard-geo-dry-run-2026-11-27.csv');
  writeFileSync(out, `\uFEFF${lines.join('\n')}\n`, 'utf8');
  console.log(JSON.stringify({ written: out, rows: data.report.length }));
}

main();