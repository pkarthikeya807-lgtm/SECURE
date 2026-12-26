declare module 'matrix-encrypt-attachment' {
  export interface IEncryptedFileJWK extends JsonWebKey {
    kty: string;
    key_ops: string[];
    alg: string;
    k: string;
    ext: boolean;
  }

  export interface IEncryptedFile {
    key: IEncryptedFileJWK;
    iv: string;
    v?: string;
    hashes?: {
      sha256?: string;
    };
  }

  export function encryptAttachment(plaintextBuffer: ArrayBuffer): Promise<{
    data: ArrayBuffer;
    info: IEncryptedFile;
  }>;

  export function decryptAttachment(
    ciphertextBuffer: ArrayBuffer,
    info: IEncryptedFile
  ): Promise<ArrayBuffer>;

  export function encodeBase64(uint8Array: Uint8Array): string;
  export function decodeBase64(base64: string): Uint8Array;
}
