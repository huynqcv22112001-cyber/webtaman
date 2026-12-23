import { useEffect, useState, type ChangeEvent, type RefObject } from 'react';
import { adminApi, adminQueryKeys, ApiError, invalidateQueryKey } from '@/shared/api';
import {
  Alert,
  ArrowDownIcon,
  ArrowUpIcon,
  Badge,
  Button,
  UploadIcon,
} from '@/shared/components';
import type { AdminProductImageDto } from '@/shared/types';
import { PRESET_COMBO_IMAGES } from '../utils/comboHelpers';
import styles from '../pages/CombosAdminPage.module.css';

export interface ComboMediaSectionProps {
  selectedId: string | '__new__';
  isCreateMode: boolean;
  comboName: string;
  images: AdminProductImageDto[];
  onImagesChange: (nextImages: AdminProductImageDto[]) => void;
  onSyncPrimaryImage: (productId: string, nextImages: AdminProductImageDto[]) => void;
  fileInputRef: RefObject<HTMLInputElement | null>;
  pendingFile: File | null;
  onPendingFileChange: (file: File | null) => void;
  pendingImageUrl: string;
  onPendingImageUrlChange: (url: string) => void;
  uploadAltText: string;
  onUploadAltTextChange: (value: string) => void;
  uploadAsPrimary: boolean;
  onUploadAsPrimaryChange: (checked: boolean) => void;
  onResetUploadInputs: () => void;
  isSaving: boolean;
  isMediaBusy: boolean;
  onMediaBusyChange: (busy: boolean) => void;
}

export function ComboMediaSection({
  selectedId,
  isCreateMode,
  comboName,
  images,
  onImagesChange,
  onSyncPrimaryImage,
  fileInputRef,
  pendingFile,
  onPendingFileChange,
  pendingImageUrl,
  onPendingImageUrlChange,
  uploadAltText,
  onUploadAltTextChange,
  uploadAsPrimary,
  onUploadAsPrimaryChange,
  onResetUploadInputs,
  isSaving,
  isMediaBusy,
  onMediaBusyChange,
}: ComboMediaSectionProps) {
  const [altDrafts, setAltDrafts] = useState<Record<string, string>>({});
  const [brokenImageIds, setBrokenImageIds] = useState<Record<string, boolean>>({});
  const [mediaFeedback, setMediaFeedback] = useState<{
    tone: 'success' | 'warning' | 'danger';
    title: string;
    detail: string;
  } | null>(null);

  useEffect(() => {
    setAltDrafts({});
    setBrokenImageIds({});
    setMediaFeedback(null);
  }, [selectedId]);

  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    setMediaFeedback(null);
    onPendingFileChange(event.target.files?.[0] ?? null);
  }

  async function handleUploadImageNow() {
    if (isCreateMode || !pendingFile) return;
    setMediaFeedback(null);
    onMediaBusyChange(true);
    try {
      const uploaded = await adminApi.uploadProductImage(selectedId, pendingFile, {
        altText: uploadAltText.trim() || comboName.trim() || undefined,
        isPrimary: uploadAsPrimary,
      });
      const nextImages = uploadAsPrimary
        ? [...images.map((img) => ({ ...img, isPrimary: false })), uploaded]
        : [...images, uploaded];
      onImagesChange(nextImages);
      onSyncPrimaryImage(selectedId, nextImages);
      invalidateQueryKey(adminQueryKeys.productDetail(selectedId));
      onResetUploadInputs();
      setMediaFeedback({
        tone: 'success',
        title: 'Đã tải ảnh lên thành công',
        detail: uploadAsPrimary
          ? 'Ảnh mới đã đặt làm ảnh chính hiển thị trên thẻ trang chủ.'
          : 'Ảnh đã thêm vào thư viện chi tiết Combo.',
      });
    } catch (error: unknown) {
      setMediaFeedback({
        tone: 'danger',
        title: 'Không thể tải ảnh lên',
        detail: error instanceof ApiError ? error.message : 'Lỗi tải ảnh lên hệ thống.',
      });
    } finally {
      onMediaBusyChange(false);
    }
  }

  async function handleAttachUrlNow(urlOverride?: string) {
    const targetUrl = (urlOverride ?? pendingImageUrl).trim();
    if (!targetUrl) return;

    if (isCreateMode) {
      onPendingFileChange(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      onPendingImageUrlChange(targetUrl);
      return;
    }

    setMediaFeedback(null);
    onMediaBusyChange(true);
    try {
      const added = await adminApi.addProductImageByUrl(selectedId, {
        imageUrl: targetUrl,
        altText: uploadAltText.trim() || comboName.trim() || undefined,
        isPrimary: uploadAsPrimary,
      });
      const nextImages = uploadAsPrimary
        ? [...images.map((img) => ({ ...img, isPrimary: false })), added]
        : [...images, added];
      onImagesChange(nextImages);
      onSyncPrimaryImage(selectedId, nextImages);
      invalidateQueryKey(adminQueryKeys.productDetail(selectedId));
      onPendingImageUrlChange('');
      onUploadAltTextChange('');
      setMediaFeedback({
        tone: 'success',
        title: 'Đã gắn ảnh theo đường dẫn',
        detail: 'Ảnh đã lưu vào thư viện Gói Combo.',
      });
    } catch (error: unknown) {
      setMediaFeedback({
        tone: 'danger',
        title: 'Không thể gắn đường dẫn ảnh',
        detail: error instanceof ApiError ? error.message : 'Đường dẫn ảnh không hợp lệ.',
      });
    } finally {
      onMediaBusyChange(false);
    }
  }

  async function handleSetPrimaryImage(imageId: string) {
    if (isCreateMode) return;
    setMediaFeedback(null);
    onMediaBusyChange(true);
    try {
      const updated = await adminApi.setPrimaryProductImage(selectedId, imageId);
      onImagesChange(updated);
      onSyncPrimaryImage(selectedId, updated);
      invalidateQueryKey(adminQueryKeys.productDetail(selectedId));
    } catch (error: unknown) {
      setMediaFeedback({
        tone: 'danger',
        title: 'Không thể đặt ảnh chính',
        detail: error instanceof ApiError ? error.message : 'Lỗi cập nhật ảnh chính.',
      });
    } finally {
      onMediaBusyChange(false);
    }
  }

  async function handleSaveImageMeta(imageId: string, nextSortOrder?: number) {
    if (isCreateMode) return;
    const current = images.find((img) => img.id === imageId);
    if (!current) return;
    setMediaFeedback(null);
    onMediaBusyChange(true);
    try {
      const updated = await adminApi.updateProductImage(selectedId, imageId, {
        altText: altDrafts[imageId] ?? current.altText,
        sortOrder: nextSortOrder ?? current.sortOrder,
      });
      onImagesChange(updated);
      onSyncPrimaryImage(selectedId, updated);
      invalidateQueryKey(adminQueryKeys.productDetail(selectedId));
    } catch (error: unknown) {
      setMediaFeedback({
        tone: 'danger',
        title: 'Không thể cập nhật ảnh',
        detail: error instanceof ApiError ? error.message : 'Lỗi cập nhật thông tin ảnh.',
      });
    } finally {
      onMediaBusyChange(false);
    }
  }

  async function handleDeleteImage(imageId: string) {
    if (isCreateMode) return;
    setMediaFeedback(null);
    onMediaBusyChange(true);
    try {
      await adminApi.deleteProductImage(selectedId, imageId);
      const remaining = images.filter((img) => img.id !== imageId);
      if (remaining.length > 0 && !remaining.some((img) => img.isPrimary)) {
        remaining[0] = { ...remaining[0], isPrimary: true };
      }
      onImagesChange(remaining);
      onSyncPrimaryImage(selectedId, remaining);
      invalidateQueryKey(adminQueryKeys.productDetail(selectedId));
    } catch (error: unknown) {
      setMediaFeedback({
        tone: 'danger',
        title: 'Không thể xóa ảnh',
        detail: error instanceof ApiError ? error.message : 'Lỗi xóa ảnh Combo.',
      });
    } finally {
      onMediaBusyChange(false);
    }
  }

  return (
    <>
      {mediaFeedback && (
        <Alert
          tone={mediaFeedback.tone}
          title={mediaFeedback.title}
          description={mediaFeedback.detail}
        />
      )}

      {!isCreateMode && images.length > 0 && (
        <div className={styles.mediaGrid}>
          {images.map((img) => {
            const isBroken = Boolean(brokenImageIds[img.id]);
            return (
              <div key={img.id} className={styles.mediaCard}>
                <div className={styles.mediaThumbWrap}>
                  {!isBroken ? (
                    <img
                      src={img.imageUrl}
                      alt={img.altText}
                      className={styles.mediaThumb}
                      onError={() =>
                        setBrokenImageIds((prev) => ({ ...prev, [img.id]: true }))
                      }
                    />
                  ) : (
                    <span>Không tải được ảnh</span>
                  )}
                </div>
                <span className={`mono ${styles.mediaUrl}`} title={img.imageUrl}>
                  #{img.sortOrder} · {img.imageUrl}
                </span>
                <div className={styles.mediaAltRow}>
                  <input
                    type="text"
                    className="admin-input"
                    placeholder="Mô tả ảnh (tùy chọn)"
                    value={altDrafts[img.id] ?? img.altText}
                    onChange={(e) =>
                      setAltDrafts((prev) => ({ ...prev, [img.id]: e.target.value }))
                    }
                    disabled={isMediaBusy}
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={isMediaBusy}
                    onClick={() => void handleSaveImageMeta(img.id)}
                  >
                    Lưu
                  </Button>
                </div>
                <div className={styles.mediaCardActions}>
                  {img.isPrimary ? (
                    <Badge tone="success">Ảnh chính</Badge>
                  ) : (
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      disabled={isMediaBusy}
                      onClick={() => void handleSetPrimaryImage(img.id)}
                    >
                      Đặt ảnh chính
                    </Button>
                  )}
                  <div style={{ display: 'flex', gap: 4 }}>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      aria-label="Giảm thứ tự ảnh"
                      disabled={isMediaBusy || img.sortOrder <= 1}
                      onClick={() =>
                        void handleSaveImageMeta(img.id, Math.max(1, img.sortOrder - 1))
                      }
                    >
                      <ArrowUpIcon size={13} />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      aria-label="Tăng thứ tự ảnh"
                      disabled={isMediaBusy}
                      onClick={() => void handleSaveImageMeta(img.id, img.sortOrder + 1)}
                    >
                      <ArrowDownIcon size={13} />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={isMediaBusy}
                      onClick={() => void handleDeleteImage(img.id)}
                    >
                      Xóa
                    </Button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <div className={styles.uploadBox}>
        <div className={styles.uploadControls}>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/gif,image/avif"
            onChange={handleFileChange}
            disabled={isSaving || isMediaBusy}
          />
          {pendingFile && (
            <Button type="button" variant="ghost" size="sm" onClick={onResetUploadInputs}>
              Bỏ chọn tệp
            </Button>
          )}
        </div>

        <input
          type="text"
          className="admin-input"
          placeholder="Mô tả ảnh (tùy chọn)"
          value={uploadAltText}
          onChange={(e) => onUploadAltTextChange(e.target.value)}
          disabled={isSaving || isMediaBusy}
        />

        <div className={styles.uploadControls}>
          <label className={styles.uploadPrimaryCheck}>
            <input
              type="checkbox"
              checked={isCreateMode ? true : uploadAsPrimary}
              onChange={(e) => onUploadAsPrimaryChange(e.target.checked)}
              disabled={isCreateMode || isSaving || isMediaBusy}
            />
            <span>Đặt làm ảnh đại diện chính</span>
          </label>

          {!isCreateMode ? (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              leftIcon={<UploadIcon size={14} />}
              disabled={!pendingFile || isMediaBusy}
              isLoading={isMediaBusy}
              onClick={() => void handleUploadImageNow()}
            >
              Tải ảnh lên ngay
            </Button>
          ) : (
            <span style={{ fontSize: 'var(--admin-text-xs)', color: 'var(--admin-ink-muted)' }}>
              {pendingFile
                ? `Ảnh “${pendingFile.name}” sẽ tự tải lên khi bấm Tạo Gói Combo.`
                : 'Chọn tệp hoặc chọn ảnh mẫu bên dưới.'}
            </span>
          )}
        </div>

        <div className={styles.urlAddRow}>
          <input
            type="text"
            className="admin-input mono"
            placeholder="Hoặc dán URL ảnh (/images/products/..., https://...)"
            value={pendingImageUrl}
            onChange={(e) => onPendingImageUrlChange(e.target.value)}
            disabled={isSaving || isMediaBusy}
          />
          {!isCreateMode && (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={!pendingImageUrl.trim() || isMediaBusy}
              onClick={() => void handleAttachUrlNow()}
            >
              Gắn URL
            </Button>
          )}
        </div>

        <div className={styles.presetImageRow}>
          <span style={{ fontSize: '0.72rem', color: 'var(--admin-ink-muted)' }}>
            Ảnh mẫu có sẵn:
          </span>
          {PRESET_COMBO_IMAGES.map((preset) => (
            <button
              key={preset.url}
              type="button"
              title={`Dùng ảnh ${preset.label}`}
              className={`${styles.presetThumbBtn} ${
                pendingImageUrl === preset.url ? styles.presetThumbBtnActive : ''
              }`}
              disabled={isSaving || isMediaBusy}
              onClick={() => {
                if (isCreateMode) {
                  void handleAttachUrlNow(preset.url);
                } else {
                  onPendingImageUrlChange(preset.url);
                }
              }}
            >
              <img src={preset.url} alt={preset.label} />
            </button>
          ))}
        </div>
      </div>
    </>
  );
}
