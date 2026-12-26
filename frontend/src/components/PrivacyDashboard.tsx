import React, { useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Copy,
  Download,
  KeyRound,
  Laptop,
  Lock,
  LogOut,
  Moon,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sun,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import { useMatrix } from '../context/MatrixContext';
import { Avatar } from './BrandMark';

interface PrivacyDashboardProps {
  open: boolean;
  onClose: () => void;
}

export const PrivacyDashboard: React.FC<PrivacyDashboardProps> = ({ open, onClose }) => {
  const {
    config,
    currentUserId,
    partnerUserId,
    myProfile,
    partnerProfile,
    ownDevices,
    partnerDevices,
    security,
    theme,
    setTheme,
    logout,
    refreshDevicesAndSecurity,
    revokeDevice,
    updateProfile,
    startPartnerVerification,
    startOwnDeviceVerification,
    setupKeyBackup,
    restoreKeyBackup,
    exportRoomKeysJson,
  } = useMatrix();

  const [displayName, setDisplayName] = useState(myProfile?.displayName ?? '');
  const [profileNotice, setProfileNotice] = useState<string | null>(null);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [revokePassword, setRevokePassword] = useState('');
  const [statusMessage, setStatusMessage] = useState<{ kind: 'ok' | 'err'; text: string } | null>(
    null
  );
  const [backupPassphrase, setBackupPassphrase] = useState('');
  const [generatedRecoveryKey, setGeneratedRecoveryKey] = useState<string | null>(null);
  const [restoreInput, setRestoreInput] = useState('');
  const [busy, setBusy] = useState(false);
  const avatarInputRef = useRef<HTMLInputElement | null>(null);

  if (!open) return null;

  const showToast = (kind: 'ok' | 'err', text: string) => {
    setStatusMessage({ kind, text });
    setTimeout(() => setStatusMessage(null), 6000);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await updateProfile(displayName || myProfile?.displayName || '');
      setProfileNotice('Profile updated');
      setTimeout(() => setProfileNotice(null), 3000);
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Failed to update profile.');
    } finally {
      setBusy(false);
    }
  };

  const handleAvatarChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      showToast('err', 'Profile picture must be an image.');
      return;
    }
    setBusy(true);
    try {
      await updateProfile(myProfile?.displayName ?? '', file);
      showToast('ok', 'Profile picture updated.');
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Failed to upload avatar.');
    } finally {
      setBusy(false);
      e.target.value = '';
    }
  };

  const handleRevoke = async (deviceId: string) => {
    if (!revokePassword) {
      showToast('err', 'Enter your account password to confirm device revocation.');
      return;
    }
    setBusy(true);
    try {
      await revokeDevice(deviceId, revokePassword);
      setRevokingId(null);
      setRevokePassword('');
      showToast('ok', `Device ${deviceId} revoked and signed out.`);
    } catch {
      showToast('err', 'Could not revoke device. Verify your password and try again.');
    } finally {
      setBusy(false);
    }
  };

  const handleSetupBackup = async () => {
    setBusy(true);
    try {
      const { recoveryKey } = await setupKeyBackup(backupPassphrase.trim() || undefined);
      setGeneratedRecoveryKey(recoveryKey);
      setBackupPassphrase('');
      showToast('ok', 'Key backup enabled. Save your recovery key offline immediately!');
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Failed to set up key backup.');
    } finally {
      setBusy(false);
    }
  };

  const handleRestoreBackup = async () => {
    if (!restoreInput.trim()) return;
    setBusy(true);
    try {
      const res = await restoreKeyBackup(restoreInput.trim());
      setRestoreInput('');
      showToast('ok', `Restored ${res.imported} of ${res.total} encrypted room keys.`);
    } catch {
      showToast('err', 'Key restore failed. Double-check your recovery passphrase.');
    } finally {
      setBusy(false);
    }
  };

  const handleExportKeys = async () => {
    try {
      const json = await exportRoomKeysJson();
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `our-private-space-room-keys-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      showToast(
        'ok',
        'Room keys exported. WARNING: This file is unencrypted JSON — store it in an encrypted vault only!'
      );
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Could not export room keys.');
    }
  };

  const handleVerifyPartner = async () => {
    try {
      await startPartnerVerification();
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Could not start verification.');
    }
  };

  const handleVerifyDevice = async (deviceId?: string) => {
    try {
      await startOwnDeviceVerification(deviceId);
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Could not start device verification.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-40 flex justify-end bg-black/60 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Privacy and Security Dashboard"
      onClick={onClose}
    >
      <div
        className="flex h-full w-full max-w-lg flex-col border-l border-border bg-surface shadow-2xl safe-top safe-bottom"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-border px-5 py-4">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="h-5 w-5 text-accent" />
            <h2 className="text-base font-semibold text-ink">Privacy & Security</h2>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => void refreshDevicesAndSecurity()}
              className="rounded-full p-2 text-ink-muted transition hover:bg-surface-elevated hover:text-ink"
              aria-label="Refresh security status"
            >
              <RefreshCw className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-full p-2 text-ink-muted transition hover:bg-surface-elevated hover:text-ink"
              aria-label="Close privacy dashboard"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Scrollable body */}
        <div className="ops-scroll flex-1 space-y-6 overflow-y-auto px-5 py-5">
          {statusMessage && (
            <div
              role="status"
              className={`rounded-2xl border px-3.5 py-2.5 text-xs ${
                statusMessage.kind === 'ok'
                  ? 'border-success/35 bg-success/10 text-success'
                  : 'border-danger/35 bg-danger/10 text-danger'
              }`}
            >
              {statusMessage.text}
            </div>
          )}

          {/* Encryption Overview */}
          <section className="rounded-2xl border border-border bg-surface-elevated/60 p-4">
            <h3 className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-ink-subtle">
              <Lock className="h-3.5 w-3.5 text-accent" />
              Encryption Status
            </h3>
            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <StatusPill label="Rust Crypto E2EE" ok={security.rustCryptoActive} />
              <StatusPill label="This Device Trusted" ok={security.currentDeviceVerified} />
              <StatusPill label="Cross-Signing" ok={security.crossSigningReady} />
              <StatusPill label="Key Backup" ok={security.keyBackupEnabled} />
            </div>
          </section>

          {/* Authorised Two-User Allowlist */}
          <section className="space-y-3 rounded-2xl border border-border bg-surface-elevated/60 p-4">
            <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-ink-subtle">
              <UserCheck className="h-3.5 w-3.5 text-accent" />
              Authorised Identities (2 / 2)
            </h3>
            <div className="space-y-2 text-xs">
              <div className="flex items-center justify-between rounded-xl border border-border bg-surface px-3 py-2.5">
                <div className="flex items-center gap-2.5">
                  <Avatar name={myProfile?.displayName ?? 'You'} src={myProfile?.avatarUrl} size="sm" />
                  <div>
                    <p className="font-medium text-ink">{myProfile?.displayName} (You)</p>
                    <p className="text-[11px] text-ink-subtle">{currentUserId}</p>
                  </div>
                </div>
                <span className="rounded-full bg-accent-soft px-2 py-0.5 text-[10px] font-medium text-accent">
                  Allowed
                </span>
              </div>

              <div className="flex items-center justify-between rounded-xl border border-border bg-surface px-3 py-2.5">
                <div className="flex items-center gap-2.5">
                  <Avatar
                    name={partnerProfile?.displayName ?? 'Partner'}
                    src={partnerProfile?.avatarUrl}
                    size="sm"
                  />
                  <div>
                    <p className="font-medium text-ink">{partnerProfile?.displayName ?? 'Partner'}</p>
                    <p className="text-[11px] text-ink-subtle">{partnerUserId}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void handleVerifyPartner()}
                  className={`rounded-full px-2.5 py-1 text-[10px] font-medium transition ${
                    security.partnerVerified
                      ? 'bg-success/15 text-success'
                      : 'bg-warning/15 text-warning hover:bg-warning/25'
                  }`}
                >
                  {security.partnerVerified ? 'Verified' : 'Verify'}
                </button>
              </div>
            </div>
            <p className="text-[11px] text-ink-subtle">
              Enforced server-side by Synapse (<code className="text-ink-muted">two_user_guard.py</code>)
              with public registration and federation disabled.
            </p>
          </section>

          {/* Profile & Theme */}
          <section className="space-y-3 rounded-2xl border border-border bg-surface-elevated/60 p-4">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-subtle">
              Profile & Appearance
            </h3>
            <div className="flex items-center gap-3">
              <div className="relative">
                <Avatar name={myProfile?.displayName ?? 'You'} src={myProfile?.avatarUrl} size="lg" />
                <button
                  type="button"
                  onClick={() => avatarInputRef.current?.click()}
                  className="absolute -bottom-1 -right-1 rounded-full border border-border bg-surface p-1.5 text-ink shadow transition hover:text-accent"
                  aria-label="Change profile picture"
                >
                  <Camera className="h-3.5 w-3.5" />
                </button>
                <input
                  ref={avatarInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handleAvatarChange}
                  className="hidden"
                />
              </div>
              <form onSubmit={handleSaveProfile} className="flex flex-1 gap-2">
                <input
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Display name"
                  className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm text-ink outline-none focus:border-accent/60"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="shrink-0 rounded-xl bg-accent px-3.5 py-2 text-xs font-medium text-white transition hover:brightness-110 disabled:opacity-50"
                >
                  Save
                </button>
              </form>
            </div>
            {profileNotice && <p className="text-[11px] text-success">{profileNotice}</p>}

            <div className="flex items-center justify-between border-t border-border pt-3">
              <span className="text-xs text-ink-muted">Interface theme</span>
              <div className="flex gap-1 rounded-full border border-border bg-surface p-1">
                <button
                  type="button"
                  onClick={() => setTheme('dark')}
                  className={`flex items-center gap-1.5 rounded-full px-3 py-1 text-xs transition ${
                    theme === 'dark' ? 'bg-accent text-white' : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  <Moon className="h-3 w-3" /> Dark
                </button>
                <button
                  type="button"
                  onClick={() => setTheme('light')}
                  className={`flex items-center gap-1.5 rounded-full px-3 py-1 text-xs transition ${
                    theme === 'light' ? 'bg-accent text-white' : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  <Sun className="h-3 w-3" /> Light
                </button>
              </div>
            </div>
          </section>

          {/* Own Active Sessions & Devices */}
          <section className="space-y-3 rounded-2xl border border-border bg-surface-elevated/60 p-4">
            <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-ink-subtle">
              <Laptop className="h-3.5 w-3.5 text-accent" />
              Your Devices & Sessions ({ownDevices.length})
            </h3>
            <div className="space-y-2">
              {ownDevices.map((d) => (
                <div
                  key={d.deviceId}
                  className="rounded-xl border border-border bg-surface p-3 text-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <p className="truncate font-medium text-ink">{d.displayName}</p>
                        {d.isCurrent && (
                          <span className="rounded bg-accent-soft px-1.5 py-0.5 text-[10px] text-accent">
                            This device
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 font-mono text-[10px] text-ink-subtle">{d.deviceId}</p>
                      {d.lastSeenTs && (
                        <p className="mt-0.5 text-[10px] text-ink-subtle">
                          Last active: {new Date(d.lastSeenTs).toLocaleString()}
                        </p>
                      )}
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      {d.verified ? (
                        <span className="flex items-center gap-1 text-[10px] text-success">
                          <CheckCircle2 className="h-3 w-3" /> Trusted
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => void handleVerifyDevice(d.isCurrent ? undefined : d.deviceId)}
                          className="rounded-lg bg-warning/15 px-2 py-1 text-[10px] text-warning hover:bg-warning/25"
                        >
                          Verify
                        </button>
                      )}
                      {!d.isCurrent && (
                        <button
                          type="button"
                          onClick={() => setRevokingId(revokingId === d.deviceId ? null : d.deviceId)}
                          className="rounded-lg p-1.5 text-ink-subtle transition hover:bg-danger/15 hover:text-danger"
                          aria-label={`Revoke device ${d.deviceId}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {revokingId === d.deviceId && (
                    <div className="mt-2.5 flex gap-2 border-t border-border pt-2.5">
                      <input
                        type="password"
                        value={revokePassword}
                        onChange={(e) => setRevokePassword(e.target.value)}
                        placeholder="Confirm password to revoke"
                        className="flex-1 rounded-lg border border-border bg-surface-elevated px-2.5 py-1.5 text-xs text-ink outline-none focus:border-danger/60"
                      />
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleRevoke(d.deviceId)}
                        className="rounded-lg bg-danger px-3 py-1.5 text-xs font-medium text-white hover:brightness-110 disabled:opacity-50"
                      >
                        Revoke
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </section>

          {/* Partner Devices */}
          {partnerDevices.length > 0 && (
            <section className="space-y-2.5 rounded-2xl border border-border bg-surface-elevated/60 p-4">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-subtle">
                Partner’s Devices ({partnerDevices.length})
              </h3>
              {partnerDevices.map((d) => (
                <div
                  key={d.deviceId}
                  className="flex items-center justify-between rounded-xl border border-border bg-surface px-3 py-2 text-xs"
                >
                  <div>
                    <p className="font-medium text-ink">{d.displayName}</p>
                    <p className="font-mono text-[10px] text-ink-subtle">{d.deviceId}</p>
                  </div>
                  <span className={d.verified ? 'text-[10px] text-success' : 'text-[10px] text-warning'}>
                    {d.verified ? 'Trusted' : 'Unverified'}
                  </span>
                </div>
              ))}
            </section>
          )}

          {/* Key Backup & Recovery */}
          <section className="space-y-3 rounded-2xl border border-border bg-surface-elevated/60 p-4">
            <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-ink-subtle">
              <KeyRound className="h-3.5 w-3.5 text-accent" />
              Encryption Key Backup & Recovery
            </h3>
            <p className="text-xs text-ink-muted">
              Protect your message history in case a phone is lost or browser storage is cleared.
            </p>

            <div className="space-y-2">
              <input
                type="password"
                value={backupPassphrase}
                onChange={(e) => setBackupPassphrase(e.target.value)}
                placeholder="Optional recovery passphrase (leave blank to auto-generate)"
                className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-xs text-ink outline-none focus:border-accent/60"
              />
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleSetupBackup()}
                className="w-full rounded-xl bg-surface px-3 py-2 text-xs font-medium text-ink ring-1 ring-border transition hover:bg-surface-elevated disabled:opacity-50"
              >
                {security.keyBackupEnabled ? 'Rotate Key Backup & Recovery Key' : 'Enable Secure Key Backup'}
              </button>
            </div>

            {generatedRecoveryKey && (
              <div className="space-y-2 rounded-xl border border-warning/40 bg-warning/10 p-3 text-xs">
                <p className="font-medium text-warning">
                  Save this recovery key offline — it will NOT be shown again:
                </p>
                <div className="flex items-center gap-2">
                  <code className="flex-1 break-all rounded-lg bg-black/25 p-2 font-mono text-[11px] text-ink">
                    {generatedRecoveryKey}
                  </code>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(generatedRecoveryKey);
                      showToast('ok', 'Recovery key copied — paste it into your password manager.');
                    }}
                    className="rounded-lg bg-surface p-2 text-ink hover:text-accent"
                    aria-label="Copy recovery key"
                  >
                    <Copy className="h-4 w-4" />
                  </button>
                </div>
              </div>
            )}

            <div className="flex gap-2 border-t border-border pt-3">
              <input
                type="password"
                value={restoreInput}
                onChange={(e) => setRestoreInput(e.target.value)}
                placeholder="Restore with recovery passphrase"
                className="flex-1 rounded-xl border border-border bg-surface px-3 py-2 text-xs text-ink outline-none focus:border-accent/60"
              />
              <button
                type="button"
                disabled={busy || !restoreInput.trim()}
                onClick={() => void handleRestoreBackup()}
                className="rounded-xl bg-accent px-3 py-2 text-xs font-medium text-white transition hover:brightness-110 disabled:opacity-50"
              >
                Restore
              </button>
            </div>

            <button
              type="button"
              onClick={() => void handleExportKeys()}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-border bg-surface py-2 text-xs text-ink-muted transition hover:text-ink"
            >
              <Download className="h-3.5 w-3.5" />
              Export raw room keys (store encrypted!)
            </button>
          </section>

          {/* Honest Security Limitations */}
          <section className="rounded-2xl border border-border bg-surface-elevated/40 p-4 text-[11px] text-ink-muted">
            <div className="mb-1.5 flex items-center gap-1.5 font-medium text-ink">
              <ShieldAlert className="h-3.5 w-3.5 text-warning" />
              Known Security Limitations
            </div>
            <ul className="list-disc space-y-1 pl-4 leading-relaxed">
              <li>No app can prevent screenshots, screen recording, or a second camera.</li>
              <li>A compromised phone/browser or malicious extension can read decrypted messages.</li>
              <li>Server metadata (who is online, timestamps, encrypted blob sizes) is visible to your homeserver.</li>
              <li>
                Direct 1:1 WebRTC calls use DTLS-SRTP transport encryption; for verified MatrixRTC
                E2EE calls, configure self-hosted Element Call (
                <code className="text-ink">VITE_ELEMENT_CALL_URL</code>
                {config.elementCallUrl ? ' — enabled' : ' — not configured'}).
              </li>
              <li>Always protect exported key files and backups with strong offline encryption.</li>
            </ul>
          </section>
        </div>

        {/* Footer secure logout */}
        <div className="border-t border-border p-4">
          <button
            type="button"
            onClick={() => void logout()}
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-danger/35 bg-danger/10 py-3 text-sm font-medium text-danger transition hover:bg-danger/20"
          >
            <LogOut className="h-4 w-4" />
            Sign Out & Wipe Local Keys
          </button>
        </div>
      </div>
    </div>
  );
};

const StatusPill: React.FC<{ label: string; ok: boolean }> = ({ label, ok }) => (
  <div
    className={`flex items-center justify-between rounded-xl border px-3 py-2 ${
      ok ? 'border-success/30 bg-success/10 text-success' : 'border-warning/30 bg-warning/10 text-warning'
    }`}
  >
    <span className="truncate font-medium">{label}</span>
    {ok ? <CheckCircle2 className="h-3.5 w-3.5 shrink-0" /> : <ShieldAlert className="h-3.5 w-3.5 shrink-0" />}
  </div>
);
