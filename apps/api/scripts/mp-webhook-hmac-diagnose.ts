import { readFileSync } from 'fs';
import {
  diagnoseMercadoPagoWebhookHmac,
  documentedManifest,
  formatMercadoPagoHmacDiagnosis,
} from '../src/credits/providers/mercado-pago-webhook-diagnose';

/**
 * Isolated check for one captured webhook. It does not call the production
 * verifier and does not print the secret, the request id, or v1.
 *
 * The 10:10:43 delivery was not stored, so this exits without a comparison
 * unless a local JSON file is passed. That file must stay out of git.
 */
const payloadPath = process.argv[2];
if (!payloadPath) {
  console.log(
    JSON.stringify({
      available: false,
      reason:
        'A entrega de 10:10:43 não conservou data.id, x-request-id, ts nem v1.',
    }),
  );
  process.exit(0);
}

const secret = process.env.MERCADO_PAGO_WEBHOOK_SECRET?.trim() ?? '';
const payload = JSON.parse(readFileSync(payloadPath, 'utf8')) as {
  dataId?: unknown;
  xRequestId?: unknown;
  xSignature?: unknown;
};
const diagnosis = diagnoseMercadoPagoWebhookHmac({
  secret,
  dataId: payload.dataId,
  xRequestId: payload.xRequestId,
  xSignature: payload.xSignature,
});
console.log(
  JSON.stringify({
    available: true,
    secretPresent: Boolean(secret),
    manifestShape: 'id:{data.id};request-id:{x-request-id};ts:{ts};',
    sampleManifestOmitsEmpty: documentedManifest('', '', '1') === 'ts:1;',
    diagnosis: formatMercadoPagoHmacDiagnosis(diagnosis),
  }),
);
