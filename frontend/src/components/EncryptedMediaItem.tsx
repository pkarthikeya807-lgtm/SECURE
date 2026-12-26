import React, { useEffect, useState } from 'react';
import { Download, Loader2, Lock, Maximize2, ShieldAlert, X } from 'lucide-react';
import { useMatrix } from '../context/MatrixContext';
import { downloadAndDecryptMedia } from '../lib/encryptedMedia';
import { formatFileSize } from '../lib/mediaValidation';
import type { ChatMessage } from '../types/chat';

interface EncryptedMediaItemProps {
  message: ChatMessage;
}

export const EncryptedMediaItem: React.FC<EncryptedMediaItemProps> = ({ message }) => {
  const { client } = useMatrix();
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [lightboxOpen, setLightboxOpen] = useState(false);

  const media = message.media;

  useEffect(() => {
    if (!client || !media) return;
    let active = true;
    let createdUrl: string | null = null;

    setLoading(true);
    setError(null);

    downloadAndDecryptMedia(client, media.encryptedFile, media.mimeType)
      .then((res) => {
        if (!active) {
          URL.revokeObjectURL(res.objectUrl);
          return;
        }
        createdUrl = res.objectUrl;
        setObjectUrl(res.objectUrl);
        setLoading(false);
      })
      .catch(() => {
        if (!active) return;
        setError('Could not decrypt or verify media integrity.');
        setLoading(false);
      });

    return () => {
      active = false;
      if (createdUrl) {
        URL.revokeObjectURL(createdUrl);
      }
    };
  }, [client, media]);

  if (!media) return null;

  if (loading) {
    return (
      <div className="flex h-44 w-60 flex-col items-center justify-center gap-2 rounded-2xl bg-black/20 px-4 text-xs text-white/80">
        <Loader2 className="h-5 w-5 animate-spin" />
        <span>Decrypting attachment…</span>
      </div>
    );
  }

  if (error || !objectUrl) {
    return (
      <div className="flex w-60 items-center gap-2 rounded-2xl border border-danger/30 bg-danger/10 p-3 text-xs text-danger">
        <ShieldAlert className="h-4 w-4 shrink-0" />
        <span>{error ?? 'Media unavailable'}</span>
      </div>
    );
  }

  const isVideo = message.kind === 'video';

  return (
    <>
      <div className="group relative overflow-hidden rounded-2xl bg-black/25">
        {isVideo ? (
          <video
            src={objectUrl}
            controls
            playsInline
            preload="metadata"
            className="max-h-72 max-w-[280px] rounded-2xl sm:max-w-[340px]"
          />
        ) : (
          <button
            type="button"
            onClick={() => setLightboxOpen(true)}
            className="block w-full overflow-hidden rounded-2xl focus:outline-none"
            aria-label={`View photo ${media.filename}`}
          >
            <img
              src={objectUrl}
              alt={media.filename}
              className="max-h-72 w-full max-w-[280px] object-cover transition duration-300 group-hover:scale-[1.02] sm:max-w-[340px]"
            />
            <span className="absolute right-2 top-2 rounded-full bg-black/50 p-1.5 text-white opacity-0 backdrop-blur-sm transition group-hover:opacity-100">
              <Maximize2 className="h-3.5 w-3.5" />
            </span>
          </button>
        )}

        <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 text-[10px] opacity-80">
          <span className="flex items-center gap-1 truncate">
            <Lock className="h-2.5 w-2.5 shrink-0" />
            <span className="truncate">{media.filename}</span>
          </span>
          <div className="flex shrink-0 items-center gap-2">
            {media.size && <span>{formatFileSize(media.size)}</span>}
            <a
              href={objectUrl}
              download={media.filename}
              className="rounded p-0.5 transition hover:bg-white/15"
              aria-label={`Download ${media.filename}`}
              onClick={(e) => e.stopPropagation()}
            >
              <Download className="h-3 w-3" />
            </a>
          </div>
        </div>
      </div>

      {lightboxOpen && !isVideo && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4 backdrop-blur-md"
          onClick={() => setLightboxOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Encrypted image preview"
        >
          <button
            type="button"
            onClick={() => setLightboxOpen(false)}
            className="absolute right-4 top-4 rounded-full bg-white/10 p-2.5 text-white transition hover:bg-white/20"
            aria-label="Close preview"
          >
            <X className="h-5 w-5" />
          </button>
          <a
            href={objectUrl}
            download={media.filename}
            onClick={(e) => e.stopPropagation()}
            className="absolute left-4 top-4 flex items-center gap-1.5 rounded-full bg-white/10 px-3.5 py-2 text-xs text-white transition hover:bg-white/20"
          >
            <Download className="h-3.5 w-3.5" />
            Save decrypted copy
          </a>
          <img
            src={objectUrl}
            alt={media.filename}
            className="max-h-[88vh] max-w-[92vw] rounded-2xl object-contain shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}
    </>
  );
};
