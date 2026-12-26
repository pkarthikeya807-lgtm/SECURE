/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />

interface ImportMetaEnv {
  readonly VITE_MATRIX_HOMESERVER_URL?: string;
  readonly VITE_MATRIX_SERVER_NAME?: string;
  readonly VITE_ALLOWED_USER_IDS?: string;
  readonly VITE_APP_NAME?: string;
  readonly VITE_MAX_IMAGE_SIZE_MB?: string;
  readonly VITE_MAX_VIDEO_SIZE_MB?: string;
  readonly VITE_ELEMENT_CALL_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
