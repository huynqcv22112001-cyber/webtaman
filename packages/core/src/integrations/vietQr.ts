import type { VietQrConfig } from '../contracts/env.ts';
import type { VietQrInstructionDto } from '../contracts/storefrontDtos.ts';

export const DEFAULT_VIETQR_IMAGE_BASE_URL = 'https://img.vietqr.io/image';
export const DEFAULT_VIETQR_TEMPLATE = 'compact2';

export function isVietQrConfigured(config: VietQrConfig): boolean {
  return (
    config.bankBin.trim().length > 0 &&
    config.accountNumber.trim().length > 0 &&
    config.accountName.trim().length > 0
  );
}

/**
 * Build static VietQR transfer instructions and QR image URL.
 * Mirrors `VietQrService.cs` (`{imageBaseUrl}/{bankBin}-{accountNumber}-{template}.png?amount=...&addInfo=...&accountName=...`).
 */
export function buildVietQrInstruction(
  config: VietQrConfig,
  publicOrderCode: string,
  amountVnd: number,
): VietQrInstructionDto {
  const configured = isVietQrConfigured(config);

  let qrImageUrl: string | null = null;
  if (configured) {
    const encodedInfo = encodeURIComponent(publicOrderCode);
    const encodedName = encodeURIComponent(config.accountName);
    const baseUrl = (config.imageBaseUrl?.trim() || DEFAULT_VIETQR_IMAGE_BASE_URL).replace(
      /\/+$/,
      '',
    );
    const template = config.template?.trim() || DEFAULT_VIETQR_TEMPLATE;
    qrImageUrl = `${baseUrl}/${config.bankBin}-${config.accountNumber}-${template}.png?amount=${amountVnd}&addInfo=${encodedInfo}&accountName=${encodedName}`;
  }

  return {
    bankBin: config.bankBin,
    bankName: config.bankName,
    accountNumber: config.accountNumber,
    accountName: config.accountName,
    amountVnd,
    transferContent: publicOrderCode,
    qrImageUrl,
    isConfigured: configured,
  };
}
