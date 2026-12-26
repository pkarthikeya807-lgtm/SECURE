import React from 'react';
import { CheckCircle2, Loader2, ShieldCheck, ShieldX, X } from 'lucide-react';
import { useMatrix } from '../context/MatrixContext';

export const VerificationModal: React.FC = () => {
  const {
    verification,
    acceptVerification,
    confirmSasMatch,
    rejectSasMismatch,
    cancelVerification,
  } = useMatrix();

  if (!verification) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-label="Encryption identity verification"
    >
      <div className="animate-ops-fade-up w-full max-w-md rounded-3xl border border-border bg-surface p-6 shadow-2xl">
        <div className="mb-4 flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-accent-soft text-accent">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-ink">Verify Encryption Identity</h2>
              <p className="text-xs text-ink-muted">{verification.otherUserId}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={cancelVerification}
            className="rounded-full p-1.5 text-ink-subtle transition hover:bg-surface-elevated hover:text-ink"
            aria-label="Close verification"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {verification.phase === 'requested' && !verification.initiatedByMe && (
          <div className="space-y-4">
            <p className="text-sm text-ink-muted">
              A verification request was received to confirm that both devices belong to the
              authorised users and no one is intercepting your keys.
            </p>
            <div className="flex gap-2.5">
              <button
                type="button"
                onClick={cancelVerification}
                className="flex-1 rounded-xl border border-border bg-surface-elevated py-2.5 text-sm font-medium text-ink transition hover:brightness-110"
              >
                Decline
              </button>
              <button
                type="button"
                onClick={() => void acceptVerification()}
                className="flex-1 rounded-xl bg-gradient-to-r from-accent to-violet py-2.5 text-sm font-medium text-white transition hover:brightness-110"
              >
                Accept & Compare
              </button>
            </div>
          </div>
        )}

        {((verification.phase === 'requested' && verification.initiatedByMe) ||
          verification.phase === 'ready' ||
          verification.phase === 'confirming') && (
          <div className="flex flex-col items-center gap-3 py-6 text-center">
            <Loader2 className="h-7 w-7 animate-spin text-accent" />
            <p className="text-sm text-ink-muted">
              {verification.phase === 'confirming'
                ? 'Confirming cryptographic signatures…'
                : 'Waiting for the other device to accept verification…'}
            </p>
          </div>
        )}

        {verification.phase === 'sas' && (
          <div className="space-y-4">
            <p className="text-xs text-ink-muted">
              Compare these 7 emojis (or numbers) in person or on a trusted call. They must appear
              in the exact same order on both devices.
            </p>

            {verification.emojis && (
              <div className="grid grid-cols-4 gap-2 rounded-2xl border border-border bg-surface-elevated p-3.5 text-center sm:grid-cols-7">
                {verification.emojis.map((item, idx) => (
                  <div key={`${item.description}-${idx}`} className="flex flex-col items-center gap-1">
                    <span className="text-2xl">{item.symbol}</span>
                    <span className="text-[9px] text-ink-subtle">{item.description}</span>
                  </div>
                ))}
              </div>
            )}

            {!verification.emojis && verification.decimals && (
              <div className="rounded-2xl border border-border bg-surface-elevated p-4 text-center font-mono text-xl tracking-widest text-ink">
                {verification.decimals.join('  •  ')}
              </div>
            )}

            <div className="flex gap-2.5">
              <button
                type="button"
                onClick={rejectSasMismatch}
                className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-danger/35 bg-danger/10 py-2.5 text-sm font-medium text-danger transition hover:bg-danger/20"
              >
                <ShieldX className="h-4 w-4" />
                They don’t match
              </button>
              <button
                type="button"
                onClick={() => void confirmSasMatch()}
                className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-success py-2.5 text-sm font-medium text-white transition hover:brightness-110"
              >
                <CheckCircle2 className="h-4 w-4" />
                They match
              </button>
            </div>
          </div>
        )}

        {verification.phase === 'done' && (
          <div className="flex flex-col items-center gap-3 py-4 text-center">
            <CheckCircle2 className="h-10 w-10 text-success" />
            <p className="text-sm font-medium text-ink">Device verified successfully!</p>
            <p className="text-xs text-ink-muted">
              This device’s encryption keys are now cross-signed and trusted.
            </p>
            <button
              type="button"
              onClick={cancelVerification}
              className="mt-2 rounded-xl bg-surface-elevated px-6 py-2 text-sm font-medium text-ink transition hover:brightness-110"
            >
              Done
            </button>
          </div>
        )}

        {verification.phase === 'cancelled' && (
          <div className="flex flex-col items-center gap-3 py-4 text-center">
            <ShieldX className="h-10 w-10 text-danger" />
            <p className="text-sm font-medium text-ink">Verification cancelled</p>
            <p className="text-xs text-ink-muted">{verification.cancelReason}</p>
            <button
              type="button"
              onClick={cancelVerification}
              className="mt-2 rounded-xl bg-surface-elevated px-6 py-2 text-sm font-medium text-ink transition hover:brightness-110"
            >
              Close
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
